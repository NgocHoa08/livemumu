import express from "express";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { LiveMiraScanner } from "./scanner.mjs";
import { TelegramNotifier } from "./telegram.mjs";

process.on("uncaughtException", (err) => {
  console.error("[LiveMira UncaughtException]", err?.message || err);
});
process.on("unhandledRejection", (err) => {
  console.error("[LiveMira UnhandledRejection]", err?.message || err);
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const PORT = Number(process.env.PORT || 3000);

process.on("uncaughtException", (err) => {
  console.error("[LiveMira UncaughtException]", err?.stack || err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[LiveMira UnhandledRejection]", reason);
});

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: true }));

// Start real-time TikTok LIVE scanner
const scanner = new LiveMiraScanner();
scanner.start();

function detectLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const ni of list || []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      const ip = ni.address;
      const isVirtual = /vethernet|wsl|hyper-v|vmware|vbox|docker/i.test(name);
      const prio =
        !isVirtual && /^192\.168\./.test(ip)
          ? 1
          : !isVirtual && /^10\./.test(ip)
            ? 2
            : !isVirtual
              ? 3
              : 4;
      candidates.push({ ip, prio });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio);
  return candidates[0]?.ip || "127.0.0.1";
}

function getLanBaseUrl() {
  if (process.env.PUBLIC_BASE_URL) {
    return String(process.env.PUBLIC_BASE_URL).replace(/\/+$/, "");
  }
  return `http://${detectLanIp()}:${PORT}`;
}

const telegram = new TelegramNotifier(scanner, getLanBaseUrl);
telegram.start();

// In-memory store for activation keys & demo payment orders
const keysStore = new Map([
  [
    "LM-PRO-VIP-2026",
    {
      code: "LM-PRO-VIP-2026",
      tier: "pro",
      remainingSec: 30 * 86400,
      activatedAt: Date.now(),
      multiUse: true,
    },
  ],
  [
    "LM-PLUS-VIP-2026",
    {
      code: "LM-PLUS-VIP-2026",
      tier: "plus",
      remainingSec: 30 * 86400,
      activatedAt: Date.now(),
      multiUse: true,
    },
  ],
]);

const ordersStore = new Map();

function makeKeyCode(tier) {
  const seg = () => crypto.randomBytes(2).toString("hex").toUpperCase();
  return `LM-${tier.toUpperCase()}-${seg()}-${seg()}-${seg()}`;
}

function calcPaySeconds(tier, amount) {
  const prices = {
    plus: { day: 20000, month: 500000 },
    pro: { day: 25000, month: 700000 },
  };
  const p = prices[tier];
  if (!p || !Number.isFinite(amount) || amount < 5000) return 0;
  let base = 0;
  let pct = 0;
  if (amount < p.day) {
    base = Math.floor((amount * 86400) / p.day);
    pct = -20;
  } else if (amount >= p.month) {
    const rest = amount % p.month;
    base =
      Math.floor(amount / p.month) * 2592000 +
      Math.floor(rest / p.day) * 86400 +
      Math.floor(((rest % p.day) * 86400) / p.day);
    pct = 5;
  } else {
    base =
      Math.floor(amount / p.day) * 86400 +
      Math.floor(((amount % p.day) * 86400) / p.day);
    pct = 0;
  }
  const seconds = Math.floor(Math.floor((base * (100 + pct)) / 100) / 60) * 60;
  return seconds >= 3600 ? seconds : 0;
}

const EVENT_TABS = [
  {
    id: "ev_livefest",
    kind: "chest",
    tier: "free",
    labels: { vi: "🔥 LIVE FEST", en: "🔥 LIVE FEST" },
    btypes: [14, 21, 23, 24],
    minCoins: 20,
    hung: false,
  },
];

// --- API ROUTES ---

app.get("/live/api/status", (_req, res) => {
  res.json({ ok: true, ...scanner.getStatus() });
});

app.get("/live/api/feed", (_req, res) => {
  const rows = scanner.getEventsSnapshot();
  res.json({
    ok: true,
    t: Date.now(),
    total: rows.length,
    rows,
    tabs: EVENT_TABS,
    stats: scanner.getStatus(),
  });
});

app.post("/live/api/open", (req, res) => {
  const eventId = String(req.body?.event_id || "").trim();
  if (!eventId) {
    return res.status(400).json({ ok: false, error: "missing_event" });
  }
  const { event, room } = scanner.getRoomByEventOrId(eventId);
  const targetRoomId = event?.room_id || room?.room_id;
  const targetCreator = event?.creator || room?.creator;

  if (!targetRoomId || !targetCreator) {
    return res.status(200).json({ ok: false, error: "gone" });
  }

  return res.json({
    ok: true,
    room_id: String(targetRoomId),
    user: String(targetCreator),
    link: `https://www.tiktok.com/@${encodeURIComponent(targetCreator)}/live`,
    deep_asia: `snssdk1180://live?room_id=${targetRoomId}`,
    deep_intl: `snssdk1233://live?room_id=${targetRoomId}`,
  });
});

app.post("/live/api/share", async (req, res) => {
  const raw = String(req.body?.u || "").trim();
  if (!raw) {
    return res.status(400).json({ ok: false, error: "empty" });
  }
  const result = await scanner.submitCreator(raw);
  res.json(result);
});

// --- TELEGRAM BOT & PHONE BRIDGE ROUTES ---

function countPhoneReceivers() {
  let n = 0;
  for (const c of wss.clients) {
    if (c.readyState === 1 && c.isPhoneReceiver) n++;
  }
  return n;
}

app.get("/live/api/bridge", (_req, res) => {
  const base = getLanBaseUrl();
  res.json({
    ok: true,
    lanIp: detectLanIp(),
    lanLiveUrl: `${base}/live/`,
    phoneReceiverUrl: `${base}/live/phone.html`,
    phoneClientsCount: countPhoneReceivers(),
    telegram: telegram.getPublicConfig(),
    readCookie: scanner.getReadCookieStatus(),
  });
});

app.get("/live/api/read-cookie", (_req, res) => {
  res.json({ ok: true, ...scanner.getReadCookieStatus() });
});

app.post("/live/api/read-cookie", (req, res) => {
  const status = scanner.setReadCookie(String(req.body?.cookie ?? ""));
  scheduleBroadcast();
  res.json({ ok: true, ...status });
});

app.post("/live/api/telegram/config", async (req, res) => {
  try {
    const cfg = await telegram.updateConfig(req.body || {});
    scheduleBroadcast();
    res.json({ ok: true, telegram: cfg });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/live/api/telegram/detect-chat", async (req, res) => {
  const out = await telegram.detectChatId(String(req.body?.botToken || ""));
  if (out.ok) scheduleBroadcast();
  res.json(out);
});

app.post("/live/api/telegram/test", async (_req, res) => {
  const out = await telegram.sendTestMessage();
  res.json(out);
});

app.post("/live/api/push-phone", async (req, res) => {
  const eventId = String(req.body?.event_id || "").trim();
  const { event, room } = scanner.getRoomByEventOrId(eventId);
  const targetRoomId = event?.room_id || room?.room_id || String(req.body?.room_id || "").trim();
  const targetCreator = event?.creator || room?.creator || String(req.body?.creator || "").trim();

  if (!targetRoomId || !targetCreator) {
    return res.status(404).json({ ok: false, error: "Phòng này đã kết thúc hoặc rương đã đóng." });
  }

  const evPayload = event || {
    reward_event_id: eventId || `manual_${targetRoomId}`,
    room_id: String(targetRoomId),
    creator: String(targetCreator),
    country_code: room?.country_code || "VN",
    rank_label: room?.rank_label || "",
    event_kind: "chest",
    chest_type: "normal",
    total_coins: 20,
    winner_count: 16,
    viewer_count: room?.viewer_count || 1,
    expires_at_ms: Date.now() + 120_000,
  };

  // 1) Instant WebSocket push to any paired Phone Receiver screens (/live/phone.html)
  let phoneSent = 0;
  const wsMsg = JSON.stringify({
    type: "remote_open",
    t: Date.now(),
    event: evPayload,
    deep_asia: `snssdk1180://live?room_id=${targetRoomId}`,
    deep_intl: `snssdk1233://live?room_id=${targetRoomId}`,
    web_link: `https://www.tiktok.com/@${encodeURIComponent(targetCreator)}/live`,
    go_link: `/live/go/${encodeURIComponent(targetRoomId)}?u=${encodeURIComponent(targetCreator)}`,
  });
  for (const c of wss.clients) {
    if (c.readyState === 1 && c.isPhoneReceiver) {
      try {
        c.send(wsMsg);
        phoneSent++;
      } catch {}
    }
  }

  // 2) Also push to Telegram Bot if configured!
  let tgOk = false;
  let tgErr = "";
  const tgCfg = telegram.getPublicConfig();
  if (tgCfg.configured) {
    try {
      await telegram.sendEventToTelegram(evPayload, true);
      tgOk = true;
    } catch (err) {
      tgErr = err.message;
    }
  }

  res.json({
    ok: phoneSent > 0 || tgOk,
    phoneSent,
    telegramSent: tgOk,
    telegramConfigured: tgCfg.configured,
    telegramError: tgErr,
    goUrl: `${getLanBaseUrl()}/live/go/${encodeURIComponent(targetRoomId)}?u=${encodeURIComponent(targetCreator)}`,
  });
});

// Smart Mobile App Deep-Link Launcher (/live/go/:roomId?u=creator)
app.get("/live/go/:roomId", (req, res) => {
  const rid = String(req.params.roomId || "").replace(/[^0-9]/g, "");
  const creator = String(req.query.u || "").replace(/[^a-zA-Z0-9._]/g, "");
  const webUrl = creator
    ? `https://www.tiktok.com/@${encodeURIComponent(creator)}/live`
    : "https://www.tiktok.com/live";
  const deepAsia = `snssdk1180://live?room_id=${rid}`;
  const deepIntl = `snssdk1233://live?room_id=${rid}`;
  const intentTrill = `intent://live?room_id=${rid}#Intent;scheme=snssdk1180;package=com.ss.android.ugc.trill;S.browser_fallback_url=${encodeURIComponent(webUrl)};end`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Mở LIVE @${creator || rid} trong App TikTok</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f172a;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:20px;box-sizing:border-box;text-align:center}
    .card{max-width:380px;width:100%;background:#1e293b;border:1px solid #334155;border-radius:18px;padding:24px 20px;box-shadow:0 20px 40px rgba(0,0,0,.4)}
    h1{font-size:19px;margin:0 0 8px}
    p{font-size:13.5px;color:#94a3b8;margin:0 0 18px;line-height:1.5}
    .btn{display:block;width:100%;box-sizing:border-box;padding:14px 16px;border-radius:12px;font-weight:700;font-size:15px;text-decoration:none;margin-bottom:10px}
    .primary{background:#fe2c55;color:#fff}
    .alt{background:#2563eb;color:#fff}
    .ghost{background:#0f172a;color:#cbd5e1;border:1px solid #334155;font-size:13px}
  </style>
</head>
<body>
  <div class="card">
    <h1>🎁 Đang mở LIVE ${creator ? "@" + creator : ""}</h1>
    <p>Chuyển thẳng sang ứng dụng TikTok trên điện thoại để thấy và bấm nhặt rương xu…</p>
    <a class="btn primary" id="btn-asia" href="${deepAsia}">🚀 Mở App TikTok (VN / Châu Á)</a>
    <a class="btn alt" href="${deepIntl}">🌍 Mở App TikTok (Bản Quốc tế)</a>
    <a class="btn ghost" href="${webUrl}">Mở bằng trình duyệt TikTok</a>
  </div>
  <script>
    (function(){
      var ua = navigator.userAgent || "";
      var isAndroid = /Android/i.test(ua);
      var isIOS = /iPhone|iPad|iPod/i.test(ua);
      if (isAndroid) {
        location.href = ${JSON.stringify(intentTrill)};
      } else if (isIOS) {
        location.href = ${JSON.stringify(deepAsia)};
        setTimeout(function(){ location.href = ${JSON.stringify(deepIntl)}; }, 900);
      } else {
        location.href = ${JSON.stringify(deepAsia)};
      }
    })();
  </script>
</body>
</html>`);
});

app.get("/live/api/counter", (req, res) => {
  const ref = String(req.query.ref || req.query.room || "").trim();
  const { event, room } = scanner.getRoomByEventOrId(ref);
  if (!event && !room) {
    return res.status(404).json({ ok: false, error: "not_found" });
  }
  res.json({
    ok: true,
    t: Date.now(),
    event,
    room,
  });
});

app.post("/live/api/key", (req, res) => {
  const action = String(req.body?.action || "");
  if (action === "generate_free") {
    const tier = req.body?.tier === "plus" ? "plus" : "pro";
    const code = makeKeyCode(tier);
    const entry = {
      code,
      tier,
      remainingSec: 7 * 86400,
      activatedAt: Date.now(),
      multiUse: false,
    };
    keysStore.set(code, entry);
    return res.json({
      ok: true,
      code,
      tier,
      expiresAt: Date.now() + entry.remainingSec * 1000,
      remainingSec: entry.remainingSec,
    });
  }

  if (action === "activate") {
    const rawKey = String(req.body?.key || "")
      .trim()
      .toUpperCase();
    if (!rawKey) {
      return res.status(400).json({ ok: false, error: "invalid_code" });
    }
    let entry = keysStore.get(rawKey);
    // Accept properly formatted LM-PLUS-XXXX-XXXX-XXXX or LM-PRO-XXXX-XXXX-XXXX keys
    if (!entry && /^LM-(PLUS|PRO)-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(rawKey)) {
      const tier = rawKey.startsWith("LM-PRO-") ? "pro" : "plus";
      entry = {
        code: rawKey,
        tier,
        remainingSec: 30 * 86400,
        activatedAt: Date.now(),
      };
      keysStore.set(rawKey, entry);
    }
    if (!entry) {
      return res.status(400).json({ ok: false, error: "not_found" });
    }
    entry.activatedAt = Date.now();
    return res.json({
      ok: true,
      code: entry.code,
      tier: entry.tier,
      expiresAt: Date.now() + entry.remainingSec * 1000,
      remainingSec: entry.remainingSec,
    });
  }

  if (action === "deactivate") {
    const rawKey = String(req.body?.key || "")
      .trim()
      .toUpperCase();
    const entry = keysStore.get(rawKey);
    if (entry && !entry.multiUse) {
      entry.remainingSec = Math.max(0, entry.remainingSec - 300); // Deduct 5 minutes like original
    }
    return res.json({ ok: true });
  }

  res.status(400).json({ ok: false, error: "unknown_action" });
});

app.post("/live/api/pay", (req, res) => {
  const action = String(req.body?.action || "");
  if (action === "create") {
    const tier = req.body?.tier === "pro" ? "pro" : "plus";
    const amount = Math.max(5000, Math.min(100_000_000, Math.round(Number(req.body?.amount || 20000))));
    const oddDiscount = 11 + (crypto.randomBytes(1)[0] % 170); // Odd VND matching like original MBPay
    const sendAmount = Math.max(5000, amount - oddDiscount);
    const durationSec = calcPaySeconds(tier, amount);
    const orderCode = "LM" + Date.now().toString(36).toUpperCase().slice(-6);
    const order = {
      code: orderCode,
      tier,
      amount,
      send: sendAmount,
      durationSec,
      status: "pending",
      key: null,
      createdAt: Date.now(),
      exp: Date.now() + 15 * 60_000,
      bank: {
        bin: "970422",
        name: "MB Bank",
        account_number: "97110256789",
        account_name: "LIVEMIRA AUTO SYSTEM",
      },
    };
    ordersStore.set(orderCode, order);
    return res.json({ ok: true, order });
  }

  if (action === "check" || action === "approve_demo") {
    const code = String(req.body?.code || "").trim();
    const order = ordersStore.get(code);
    if (!order) {
      return res.status(404).json({ ok: false, error: "not_found" });
    }
    if (action === "approve_demo" && order.status !== "paid") {
      const keyCode = makeKeyCode(order.tier);
      keysStore.set(keyCode, {
        code: keyCode,
        tier: order.tier,
        remainingSec: order.durationSec || 86400,
        activatedAt: Date.now(),
      });
      order.status = "paid";
      order.key = keyCode;
    }
    return res.json({ ok: true, order });
  }

  if (action === "history") {
    const paid = [...ordersStore.values()]
      .filter((o) => o.status === "paid")
      .slice(-10)
      .reverse();
    return res.json({ ok: true, items: paid });
  }

  res.json({ ok: true });
});

// Redirect root to /live/
app.get("/", (_req, res) => {
  res.redirect("/live/");
});

// Serve static frontend files with fresh revalidation so code/filter updates take effect immediately
app.use(
  express.static(PUBLIC_DIR, {
    extensions: ["html"],
    setHeaders: (res, filePath) => {
      if (/\.(html|mjs|js|css)$/i.test(filePath)) {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  })
);

// Fallback for /live or /tai-khoan routes
app.get("/live", (_req, res) => res.redirect("/live/"));

const server = http.createServer(app);

// WebSocket server for real-time push (/live/ws)
const wss = new WebSocketServer({ server, path: "/live/ws" });

function sendSnapshotToClient(ws) {
  if (ws.readyState !== 1) return;
  const rows = scanner.getEventsSnapshot();
  const base = getLanBaseUrl();
  const payload = JSON.stringify({
    type: "snapshot",
    t: Date.now(),
    total: rows.length,
    rows,
    tabs: EVENT_TABS,
    stats: {
      ...scanner.getStatus(),
      phoneClientsCount: countPhoneReceivers(),
      telegramConfigured: telegram.getPublicConfig().configured,
      telegramSent: telegram.stats.totalSent,
      lanLiveUrl: `${base}/live/`,
      phoneReceiverUrl: `${base}/live/phone.html`,
    },
  });
  try {
    ws.send(payload);
  } catch {}
}

wss.on("connection", (ws, req) => {
  const url = new URL(req?.url || "/live/ws", "http://localhost");
  ws.isPhoneReceiver = url.searchParams.get("role") === "phone";
  ws.wmc = String(100000 + (crypto.randomBytes(3).readUIntBE(0, 3) % 900000));

  ws.send(
    JSON.stringify({
      type: "hello",
      t: Date.now(),
      wmc: ws.wmc,
    })
  );
  sendSnapshotToClient(ws);
  if (ws.isPhoneReceiver) scheduleBroadcast();

  ws.on("close", () => {
    if (ws.isPhoneReceiver) scheduleBroadcast();
  });

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg?.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", t: Date.now() }));
      }
    } catch {}
  });
});

let broadcastTimer = null;
function scheduleBroadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    for (const ws of wss.clients) {
      sendSnapshotToClient(ws);
    }
  }, 650);
}

scanner.on("updated", scheduleBroadcast);
setInterval(scheduleBroadcast, 3500);

process.on("uncaughtException", (err) => {
  console.error("[LiveMira] Uncaught exception:", err?.message || err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[LiveMira] Unhandled rejection:", reason?.message || reason);
});

server.listen(PORT, () => {
  console.log(`[LiveMira] Server listening on http://localhost:${PORT}/live/`);
});
