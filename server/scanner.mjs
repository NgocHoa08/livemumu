import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BinaryReader } from "@bufbuild/protobuf/wire";
import puppeteer from "puppeteer-core";
import { WebSocket } from "ws";
import * as ttlc from "tiktok-live-connector";
import { RANKING_REGIONS, BOARD_TYPES } from "./seed-creators.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EVENTS_CACHE_FILE = path.join(__dirname, ".active-events-cache.json");
const READ_COOKIE_FILE = path.join(__dirname, ".read-cookie.txt");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const textEncoder = new TextEncoder();

// Mapping TikTok Webcast ClassType enum -> Creator League Badge (matching LiveMira UI)
const CLASS_TYPE_TO_LEAGUE = {
  2100: "👑 S",
  2000: "👑 A1",
  1900: "👑 A2",
  1800: "👑 A3",
  1700: "👑 A4",
  1600: "👑 A5",
  1500: "🏆 B1",
  1400: "🏆 B2",
  1300: "🏆 B3",
  1200: "🏆 B4",
  1100: "🏆 B5",
  1000: "🥈 C1",
  900: "🥈 C2",
  800: "🥈 C3",
  700: "🥈 C4",
  600: "🥈 C5",
  500: "🥉 D1",
  400: "🥉 D2",
  300: "🥉 D3",
  200: "🥉 D4",
  100: "🥉 D5",
};

export function formatLeagueBadge(rawCode) {
  const clean = String(rawCode || "").trim().toUpperCase();
  if (!/^[SABCD][1-5]?$/.test(clean)) return rawCode || "";
  if (clean.startsWith("S") || clean.startsWith("A")) return `👑 ${clean}`;
  if (clean.startsWith("B")) return `🏆 ${clean}`;
  if (clean.startsWith("C")) return `🥈 ${clean}`;
  return `🥉 ${clean}`;
}

function extractFlagEmojiCountry(text) {
  if (!text) return "";
  const cps = [...String(text)];
  for (let i = 0; i < cps.length - 1; i++) {
    const a = cps[i].codePointAt(0);
    const b = cps[i + 1].codePointAt(0);
    if (a >= 0x1f1e6 && a <= 0x1f1ff && b >= 0x1f1e6 && b <= 0x1f1ff) {
      const cc = String.fromCharCode(65 + (a - 0x1f1e6), 65 + (b - 0x1f1e6));
      if (cc !== "EU" && cc !== "UN") return cc;
    }
  }
  return "";
}

function detectCountryFromMetadata(text, streamLang = "", fallback = "VN") {
  const flagCc = extractFlagEmojiCountry(text);
  if (flagCc) return flagCc;

  const lang = String(streamLang || "").toLowerCase();
  const langMap = {
    ar: "SA",
    kk: "KZ",
    uz: "UZ",
    ky: "KG",
    az: "AZ",
    tr: "TR",
    id: "ID",
    ms: "MY",
    th: "TH",
    tl: "PH",
    fil: "PH",
    vi: "VN",
    ko: "KR",
    ja: "JP",
    pt: "BR",
    ru: "KZ",
    uk: "UA",
    ro: "RO",
    pl: "PL",
    de: "DE",
    fr: "FR",
    it: "IT",
  };
  if (langMap[lang]) {
    if (lang === "ar" && ["SA", "JO", "AE", "KW", "QA", "EG", "IQ", "MA", "DZ"].includes(fallback)) {
      return fallback;
    }
    return langMap[lang];
  }

  const s = String(text || "");
  if (/[әіңғүұқөһ]/i.test(s)) return "KZ";
  if (/[\u0600-\u06FF]/.test(s)) {
    return ["SA", "JO", "AE", "KW", "QA", "EG", "IQ", "MA", "DZ"].includes(fallback)
      ? fallback
      : "SA";
  }
  if (/[ğış]/i.test(s)) return "TR";
  if (/[\u0E00-\u0E7F]/.test(s)) return "TH";
  if (/[\uAC00-\uD7AF]/.test(s)) return "KR";
  if (/[\u3040-\u30FF]/.test(s)) return "JP";
  if (/[іїєґ]/i.test(s)) return "UA";
  if (/[а-яё]/i.test(s)) return ["KZ", "UZ", "KG", "BY", "UA", "RU"].includes(fallback) ? fallback : "KZ";
  if (/[ăâđêôơưảấầẩẫậắằẳẵặẻẽếềểễệỉịỏốồổỗộớờởỡợủứừửữựỳỷỹỵ]/i.test(s)) return "VN";
  if (/\b(kak|makasih|bantu|mabar|koplak|gabung)\b/i.test(s)) return "ID";
  if (/\b(salamat|kuya|naman|kabayan|pinoy)\b/i.test(s)) return "PH";

  return fallback || "VN";
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA
      ? `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`
      : "",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isPrintableUtf8(bytes) {
  if (!bytes || bytes.length === 0 || bytes.length > 4096) return false;
  const s = Buffer.from(bytes).toString("utf8");
  if (!s || s.includes("\ufffd")) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c >= 0 && c < 9) || c === 11 || c === 12 || (c >= 14 && c < 32)) {
      return false;
    }
  }
  return true;
}

function looksLikeProtoSubmessage(bytes) {
  if (!bytes || bytes.length < 2 || bytes.length > 16384) return false;
  try {
    const r = new BinaryReader(bytes);
    let count = 0;
    while (r.pos < r.len) {
      const tag = r.uint32();
      const fieldNo = tag >>> 3;
      const wire = tag & 7;
      if (fieldNo < 1 || fieldNo > 250) return false;
      if (wire === 0) r.int64();
      else if (wire === 1) r.fixed64();
      else if (wire === 2) r.bytes();
      else if (wire === 5) r.fixed32();
      else return false;
      count++;
    }
    return count > 0 && r.pos === r.len;
  } catch {
    return false;
  }
}

function decodeProtoTree(
  bytes,
  maxDepth = 4,
  prefix = "",
  out = { strings: [], varints: [] },
  depth = 0
) {
  try {
    const reader = new BinaryReader(bytes);
    while (reader.pos < reader.len) {
      const tag = reader.uint32();
      const fieldNo = tag >>> 3;
      const wire = tag & 7;
      const pathStr = prefix ? `${prefix}.${fieldNo}` : String(fieldNo);
      if (wire === 0) {
        const raw = reader.int64();
        const strVal = raw.toString();
        out.varints.push({ fieldNo, path: pathStr, val: Number(raw), strVal });
      } else if (wire === 2) {
        const b = reader.bytes();
        if (isPrintableUtf8(b)) {
          out.strings.push({ fieldNo, path: pathStr, str: Buffer.from(b).toString("utf8") });
        }
        if (depth < maxDepth && looksLikeProtoSubmessage(b)) {
          decodeProtoTree(b, maxDepth, pathStr, out, depth + 1);
        }
      } else {
        reader.skip(wire);
      }
    }
  } catch {}
  return out;
}

function buildImEnterRoomFrame(roomId) {
  const enterUniqueId = ttlc.generateDeviceId().slice(0, 16);
  const imMsg = ttlc.WebcastImEnterRoomMessage.encode({
    roomId: String(roomId),
    roomTag: "",
    liveRegion: "",
    liveId: "12",
    identity: "audience",
    cursor: "",
    accountType: "0",
    enterUniqueId,
    filterWelcomeMsg: "0",
    isAnchorContinueKeepMsg: false,
  }).finish();
  const pf = ttlc.createBaseWebcastPushFrame({
    payloadEncoding: "pb",
    payloadType: "im_enter_room",
    payload: Buffer.from(imMsg),
  }).finish();
  return Buffer.from(pf);
}

function buildHeartbeatFrame(roomId, seqId) {
  const hb = ttlc.HeartBeatMessage.encode({
    roomId: String(roomId),
    sendPacketSeqId: String(seqId),
  }).finish();
  const pf = ttlc.createBaseWebcastPushFrame({
    payloadEncoding: "pb",
    payloadType: "hb",
    payload: Buffer.from(hb),
  }).finish();
  return Buffer.from(pf);
}

export class LiveMiraScanner extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, { country: string, label: string, priority: number }>} */
    this.knownHandles = new Map();
    /** @type {Array<{ handle: string, country: string, label: string }>} */
    this.interleavedGlobalQueue = [];
    this.globalProbeCursor = 0;

    /** @type {Map<string, any>} roomId -> verified live room info */
    this.liveRooms = new Map();
    /** @type {Map<string, any>} reward_event_id -> STRICTLY REAL chest/bag events only */
    this.events = new Map();
    this._loadCachedEvents();

    this.reuseWsUrl = "";
    this.cookieStr = "";
    this.minting = false;
    this._rebalancing = false;
    this._probingGlobal = false;
    this._probeBrowser = null;
    this._probeContext = null;
    this._probePage = null;
    this._probeContextUses = 0;

    // 260 parallel WebSockets: 205 Anchor sockets + 55 Fast Scout sockets across 43 countries!
    this.MAX_ANCHOR_SOCKETS = 205;
    this.MAX_SCOUT_SOCKETS = 55;
    /** @type {Array<{ id: number, role: 'anchor' | 'scout', ws: WebSocket | null, roomId: string | null, seq: number, hbTimer: any }>} */
    this.pool = [];
    for (let i = 0; i < this.MAX_ANCHOR_SOCKETS + this.MAX_SCOUT_SOCKETS; i++) {
      this.pool.push({
        id: i + 1,
        role: i < this.MAX_ANCHOR_SOCKETS ? "anchor" : "scout",
        ws: null,
        roomId: null,
        seq: 1,
        hbTimer: null,
      });
    }

    this.priorityRoomQueue = [];
    this.scoutCursor = 0;
    this._timers = [];
    this._pendingInfoLookups = new Set();
    this._bannerProbedAt = new Map();
    this.readCookie = this._loadReadCookie();

    this.stats = {
      startedAt: Date.now(),
      totalCandidates: 0,
      liveRoomsCount: 0,
      countriesCount: 0,
      activeCountries: [],
      wsConnectedCount: 0,
      wsMessagesDecoded: 0,
      directWsRewards: 0,
      bannerCookieRewards: 0,
      pkRoomsCount: 0,
      totalChestsCaught: 0,
      totalBagsCaught: 0,
      lastHarvestAt: 0,
    };
    this._running = false;
  }

  _loadReadCookie() {
    if (process.env.TIKTOK_READ_COOKIE) {
      return String(process.env.TIKTOK_READ_COOKIE).trim();
    }
    try {
      if (fs.existsSync(READ_COOKIE_FILE)) {
        return fs.readFileSync(READ_COOKIE_FILE, "utf8").trim();
      }
    } catch {}
    return "";
  }

  setReadCookie(rawCookie = "") {
    const clean = String(rawCookie || "")
      .replace(/^cookie:\s*/i, "")
      .replace(/[\r\n]+/g, " ")
      .trim();
    if (clean.includes("••••")) return this.getReadCookieStatus();
    this.readCookie = clean;
    try {
      if (clean) fs.writeFileSync(READ_COOKIE_FILE, clean, "utf8");
      else if (fs.existsSync(READ_COOKIE_FILE)) fs.unlinkSync(READ_COOKIE_FILE);
    } catch {}
    return this.getReadCookieStatus();
  }

  getReadCookieStatus() {
    const c = this.readCookie || "";
    const masked =
      c.length > 16 ? `${c.slice(0, 10)}••••••••${c.slice(-6)}` : c ? "••••••••" : "";
    const caught = this.stats.bannerCookieRewards || 0;
    return {
      configured: Boolean(c),
      hasReadCookie: Boolean(c),
      masked,
      maskedReadCookie: masked,
      midCountdownCaught: caught,
      bannerCookieRewards: caught,
    };
  }

  _loadCachedEvents() {
    try {
      if (!fs.existsSync(EVENTS_CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(EVENTS_CACHE_FILE, "utf8"));
      const now = Date.now();
      if (Array.isArray(raw)) {
        for (const ev of raw) {
          if (ev?.reward_event_id && ev.expires_at_ms > now + 2000) {
            this.events.set(ev.reward_event_id, ev);
          }
        }
      }
    } catch {}
  }

  _saveCachedEvents() {
    try {
      const now = Date.now();
      const valid = [...this.events.values()]
        .filter((ev) => ev.expires_at_ms > now)
        .sort((a, b) => this._compareByCountdown(a, b, now));
      fs.writeFileSync(EVENTS_CACHE_FILE, JSON.stringify(valid), "utf8");
    } catch {}
  }

  _compareByCountdown(a, b, now = Date.now()) {
    const hungA = a?.event_kind === "chest" && a?.chest_status === "hung" ? 1 : 0;
    const hungB = b?.event_kind === "chest" && b?.chest_status === "hung" ? 1 : 0;
    if (hungA !== hungB) return hungA - hungB;
    if (hungA === 1) {
      return (b.opens_at_ms ?? b.expires_at_ms) - (a.opens_at_ms ?? a.expires_at_ms);
    }
    const remA = (a.expires_at_ms ?? a.opens_at_ms ?? 0) - now;
    const remB = (b.expires_at_ms ?? b.opens_at_ms ?? 0) - now;
    if (remA !== remB) return remA - remB;
    if ((b.total_coins || 0) !== (a.total_coins || 0)) {
      return (b.total_coins || 0) - (a.total_coins || 0);
    }
    return String(a.reward_event_id || "").localeCompare(String(b.reward_event_id || ""));
  }

  start() {
    if (this._running) return;
    this._running = true;

    this._boot();
    this._timers.push(setInterval(() => this._maintenanceLoop(), 1_000));
    this._timers.push(setInterval(() => this._checkAliveLoop(), 28_000));
    this._timers.push(setInterval(() => this._scoutHopLoop(), 1_800));
    this._timers.push(setInterval(() => this._rebalanceSockets(), 9_000));
    this._timers.push(setInterval(() => this._watchdogLoop(), 12_000));
    // Faster global League room prober: 22 international creators every 14s across 43 countries
    this._timers.push(setInterval(() => this._probeGlobalLeagueBatch(22), 14_000));
    // Refresh multi-category feed & WS token every 3 minutes
    this._timers.push(setInterval(() => this.harvestAndMintSession(false), 180_000));
    // Refresh global League rankings every 25 minutes (non-destructive merge)
    this._timers.push(setInterval(() => this._harvestGlobalLeagueRankings(), 1_500_000));
  }

  async stop() {
    this._running = false;
    for (const t of this._timers) clearInterval(t);
    this._timers = [];
    for (const slot of this.pool) {
      clearInterval(slot.hbTimer);
      try {
        slot.ws?.terminate();
      } catch {}
      slot.ws = null;
    }
    if (this._probeBrowser) {
      await this._probeBrowser.close().catch(() => {});
      this._probeBrowser = null;
    }
  }

  async _boot() {
    // Run initial WS mint + multi-category feed harvest AND global 43-country League harvest in parallel!
    await Promise.all([
      this.harvestAndMintSession(true),
      this._harvestGlobalLeagueRankings(),
    ]);
    await this._rebalanceSockets();

    // Immediately seed 3 international batches (60 creators across 43 countries) so global rooms stream right away!
    await this._probeGlobalLeagueBatch(20, true);
    await this._probeGlobalLeagueBatch(20, true);
    await this._probeGlobalLeagueBatch(20, true);
    await this._rebalanceSockets();
  }

  _watchdogLoop() {
    if (this.minting) return;
    const ageMs = Date.now() - (this.stats.lastHarvestAt || 0);
    if ((!this.reuseWsUrl || this.stats.wsConnectedCount < 10) && ageMs > 10_000) {
      console.log("[LiveMira Scanner] Watchdog triggering fast WS re-mint...");
      this.harvestAndMintSession(false);
    }
  }

  addCandidate(handle, country = "VN", label = "", priority = 2) {
    const clean = String(handle || "")
      .trim()
      .replace(/^@+/, "")
      .toLowerCase();
    if (!/^[a-z0-9._]{2,32}$/.test(clean)) return false;
    const prev = this.knownHandles.get(clean);
    const hasLeague = /[👑🏆🥈🥉]/.test(label);
    const prevHasLeague = /[👑🏆🥈🥉]/.test(prev?.label || "");
    if (!prev || priority < prev.priority || (hasLeague && !prevHasLeague)) {
      this.knownHandles.set(clean, {
        country: country || prev?.country || "VN",
        label: hasLeague ? label : prevHasLeague ? prev.label : label || prev?.label || "",
        priority: Math.min(priority, prev?.priority ?? priority),
      });
      this.stats.totalCandidates = this.knownHandles.size;
      return true;
    }
    return false;
  }

  /**
   * Harvests Creator League (A1..D5) & Popular LIVE creators across 33 countries from toktikhq.com
   * and builds an interleaved multi-country round-robin queue (SA, KZ, UZ, TR, ID, TH, PH, VN, BR, US...).
   */
  async _harvestGlobalLeagueRankings() {
    /** @type {Map<string, Array<{ handle: string, country: string, label: string }>>} */
    const byRegion = new Map();
    for (const reg of RANKING_REGIONS) byRegion.set(reg.code, []);

    const taskFns = [];
    for (const reg of RANKING_REGIONS) {
      for (const board of BOARD_TYPES.slice(0, reg.priority === 1 ? 2 : 1)) {
        taskFns.push(async () => {
          try {
            const r = await fetch(
              `https://toktikhq.com/rankings/${reg.slug}${board.path}`,
              {
                headers: { "User-Agent": UA },
                signal: AbortSignal.timeout(8500),
              }
            );
            if (!r.ok) return;
            const html = await r.text();
            const bucket = byRegion.get(reg.code);

            if (board.path === "/league") {
              const parts = html.split(/id="league-([a-d][1-5])"/i);
              for (let i = 1; i < parts.length; i += 2) {
                const badge = formatLeagueBadge(parts[i]);
                const section = parts[i + 1] || "";
                for (const m of section.matchAll(/>@([a-zA-Z0-9._]{2,32})</g)) {
                  const h = m[1].toLowerCase();
                  this.addCandidate(h, reg.code, badge, reg.priority);
                  bucket?.push({ handle: h, country: reg.code, label: badge });
                }
              }
            } else {
              for (const m of html.matchAll(/>@([a-zA-Z0-9._]{2,32})</g)) {
                const h = m[1].toLowerCase();
                const lbl = `${reg.code} ${board.label}`;
                this.addCandidate(h, reg.code, lbl, reg.priority);
                bucket?.push({ handle: h, country: reg.code, label: lbl });
              }
            }
          } catch {}
        });
      }
    }

    for (let i = 0; i < taskFns.length; i += 4) {
      await Promise.all(taskFns.slice(i, i + 4).map((fn) => fn()));
      await sleep(320);
    }

    // Rebuild interleaved global queue from CUMULATIVE knownHandles so temporary 429s NEVER shrink country coverage!
    const cumulativeByRegion = new Map();
    for (const reg of RANKING_REGIONS) {
      if (reg.code !== "VN") cumulativeByRegion.set(reg.code, []);
    }
    for (const [handle, meta] of this.knownHandles.entries()) {
      const cc = meta.country || "SA";
      if (cc === "VN") continue;
      if (!cumulativeByRegion.has(cc)) cumulativeByRegion.set(cc, []);
      cumulativeByRegion.get(cc).push({
        handle,
        country: cc,
        label: meta.label || "",
        hasLeague: /[👑🏆🥈🥉]/.test(meta.label || ""),
      });
    }

    const regionQueues = [];
    for (const [, list] of cumulativeByRegion.entries()) {
      if (!list.length) continue;
      // Put League A1..D5 creators first inside each country bucket
      list.sort((a, b) => Number(b.hasLeague) - Number(a.hasLeague));
      regionQueues.push(list);
    }

    const interleaved = [];
    const globalSeen = new Set();
    let maxLen = Math.max(0, ...regionQueues.map((q) => q.length));
    for (let depth = 0; depth < maxLen; depth++) {
      for (const q of regionQueues) {
        if (depth < q.length && !globalSeen.has(q[depth].handle)) {
          globalSeen.add(q[depth].handle);
          interleaved.push(q[depth]);
        }
      }
    }
    if (interleaved.length > 0) {
      this.interleavedGlobalQueue = interleaved;
    }
    this.stats.totalCandidates = this.knownHandles.size;
    console.log(
      `[LiveMira Global] Loaded ${this.knownHandles.size} League/Ranked creators across ${regionQueues.length} international countries`
    );
  }

  _attachFeedInterceptor(page) {
    page.on("response", async (res) => {
      const u = res.url();
      if (u.includes("/webcast/feed/?") || u.includes("/webcast/game_feed/")) {
        try {
          const j = await res.json();
          const list = Array.isArray(j?.data)
            ? j.data
            : Array.isArray(j?.data?.rooms)
              ? j.data.rooms
              : [];
          for (const item of list) {
            const d = item?.data || item;
            if (d?.id_str && d?.owner?.display_id) {
              const handleLow = String(d.owner.display_id).toLowerCase();
              const known = this.knownHandles.get(handleLow);
              const metaText = `${d.owner.nickname || ""} ${d.owner.bio_description || ""} ${d.title || ""}`;
              const cc =
                known?.country ||
                detectCountryFromMetadata(metaText, d.stream_language, "VN");
              this._upsertLiveRoom({
                room_id: String(d.id_str),
                creator: d.owner.display_id,
                nickname: d.owner.nickname || d.owner.display_id,
                avatar: d.owner?.avatar_thumb?.url_list?.[0] || "",
                title: d.title || "",
                country_code: cc,
                rank_label: known?.label || "",
                viewer_count: Number(d.user_count || 0),
                has_commerce_goods: Boolean(d.has_commerce_goods),
                lottery_finish_time: Number(d.lottery_finish_time || 0),
              });
            }
          }
        } catch {}
      }
    });
  }

  /**
   * Gently probes a small batch (15–16) of global League creators in an isolated incognito BrowserContext
   * so exact ISO country (`user.region`: SA, JO, KZ, UZ, TR, ID, TH, PH, BR, US...) + live `roomId`
   * are discovered continuously with ZERO impact on the main WebSocket session!
   */
  async _probeGlobalLeagueBatch(count = 15, forceFreshContext = false) {
    if (!this._running || this._probingGlobal || !this.interleavedGlobalQueue.length) return;
    this._probingGlobal = true;

    try {
      if (!this._probeBrowser) {
        this._probeBrowser = await puppeteer.launch({
          executablePath: findBrowserExecutable(),
          headless: "new",
          args: [
            "--no-sandbox",
            "--disable-blink-features=AutomationControlled",
            "--mute-audio",
          ],
        });
      }

      if (forceFreshContext || !this._probePage || this._probeContextUses >= 2) {
        if (this._probeContext) {
          await this._probeContext.close().catch(() => {});
        }
        this._probeContext = await this._probeBrowser.createBrowserContext();
        this._probePage = await this._probeContext.newPage();
        await this._probePage.setUserAgent(UA);
        // Also harvest 30–50 FREE live rooms from /webcast/feed/ every time probePage warms up!
        this._attachFeedInterceptor(this._probePage);
        await this._probePage
          .goto("https://www.tiktok.com/live", {
            waitUntil: "domcontentloaded",
            timeout: 16000,
          })
          .catch(() => {});
        await sleep(2200);
        this._probeContextUses = 0;
      }
      this._probeContextUses++;

      const batch = [];
      const qLen = this.interleavedGlobalQueue.length;
      for (let i = 0; i < count; i++) {
        const cand = this.interleavedGlobalQueue[this.globalProbeCursor % qLen];
        this.globalProbeCursor = (this.globalProbeCursor + 1) % qLen;
        if (cand) batch.push(cand);
      }

      let newlyLive = 0;
      for (let i = 0; i < batch.length; i += 5) {
        const sub = batch.slice(i, i + 5);
        const found = await this._probePage
          .evaluate(async (items) => {
            const out = [];
            await Promise.all(
              items.map(async (it) => {
                try {
                  const r = await window.fetch(
                    `/api-live/user/room/?aid=1988&app_language=en&app_name=tiktok_web&browser_language=en-US&browser_name=Mozilla&browser_online=true&browser_platform=Win32&channel=tiktok_web&cookie_enabled=true&device_platform=web_pc&from_page=user&os=windows&region=${it.country}&sourceType=54&uniqueId=${encodeURIComponent(it.handle)}&webcast_language=en`,
                    { credentials: "include" }
                  );
                  const txt = await r.text();
                  if (!txt) return;
                  const j = JSON.parse(txt);
                  const uObj = j?.data?.user;
                  const lr = j?.data?.liveRoom;
                  const st = lr?.status ?? uObj?.status;
                  const rid = uObj?.roomId ? String(uObj.roomId) : "";
                  if (st === 2 && rid && rid !== "0") {
                    out.push({
                      room_id: rid,
                      creator: uObj?.uniqueId || it.handle,
                      nickname: uObj?.nickname || it.handle,
                      avatar: uObj?.avatarThumb || "",
                      title: lr?.title || "",
                      country_code:
                        typeof uObj?.region === "string" && /^[A-Z]{2}$/.test(uObj.region.toUpperCase())
                          ? uObj.region.toUpperCase()
                          : it.country,
                      rank_label: it.label,
                      viewer_count: Number(lr?.liveRoomStats?.userCount || 0),
                      is_global_seed: true,
                    });
                  }
                } catch {}
              })
            );
            return out;
          }, sub)
          .catch(() => []);

        for (const rm of found) {
          const upserted = this._upsertLiveRoom(rm);
          if (upserted) {
            newlyLive++;
            if (!this.priorityRoomQueue.includes(upserted.room_id)) {
              this.priorityRoomQueue.unshift(upserted.room_id);
            }
          }
        }
        await sleep(200);
      }

      if (newlyLive > 0) {
        console.log(
          `[LiveMira Global] Seeded +${newlyLive} international LIVE rooms (active countries: ${this.stats.activeCountries.join(",")})`
        );
        this._rebalanceSockets();
        this.emit("updated");
      }
    } catch {
      if (this._probeBrowser) {
        await this._probeBrowser.close().catch(() => {});
        this._probeBrowser = null;
        this._probeContext = null;
        this._probePage = null;
      }
    } finally {
      this._probingGlobal = false;
    }
  }

  /**
   * Launches an isolated headless Chrome briefly to:
   * 1) Capture 100–150+ active LIVE rooms from /webcast/feed/ (flagging e-commerce vs entertainment)
   * 2) Deterministically mint a fresh ws_reuse_supplement WebSocket URL + cookies across up to 5 candidate rooms
   * 3) Close the minting browser completely so 0 MB stays resident
   */
  async harvestAndMintSession(isInitial = false) {
    if (this.minting) return;
    this.minting = true;
    const exe = findBrowserExecutable();
    let browser = null;

    try {
      browser = await puppeteer.launch({
        executablePath: exe,
        headless: "new",
        args: [
          "--no-sandbox",
          "--disable-blink-features=AutomationControlled",
          "--lang=vi-VN",
          "--mute-audio",
        ],
      });

      const page = await browser.newPage();
      await page.setUserAgent(UA);

      const cdp = await page.createCDPSession();
      await cdp.send("Network.enable");

      let newWsUrl = "";
      cdp.on("Network.webSocketCreated", ({ url }) => {
        if (url.includes("webcast-ws") || url.includes("ws_reuse")) {
          newWsUrl = url;
        }
      });

      this._attachFeedInterceptor(page);

      // Step 1: Load /live once on a completely fresh browser session
      await page
        .goto("https://www.tiktok.com/live", { waitUntil: "domcontentloaded", timeout: 20000 })
        .catch(() => {});
      await sleep(2800);

      // Step 2: IMMEDIATELY mint ws_reuse_supplement BEFORE doing extra reloads so the session is 100% clean!
      const seedCandidates = [...this.liveRooms.values()]
        .filter((r) => !r.has_commerce_goods && r.country_code === "VN")
        .sort((a, b) => b.viewer_count - a.viewer_count)
        .slice(0, 5);
      if (!seedCandidates.length) {
        seedCandidates.push(
          ...[...this.liveRooms.values()].sort((a, b) => b.viewer_count - a.viewer_count).slice(0, 4)
        );
      }
      if (!seedCandidates.length) {
        seedCandidates.push({ creator: "tribunnews" });
      }

      for (const cand of seedCandidates) {
        if (newWsUrl) break;
        await page
          .goto(`https://www.tiktok.com/@${encodeURIComponent(cand.creator)}/live`, {
            waitUntil: "domcontentloaded",
            timeout: 15000,
          })
          .catch(() => {});
        for (let w = 0; w < 15; w++) {
          await sleep(500);
          if (newWsUrl) break;
        }
      }

      const cookies = await page.cookies("https://www.tiktok.com", "https://webcast.tiktok.com");
      if (newWsUrl) {
        this.reuseWsUrl = newWsUrl;
        this.cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
        // Immediately connect WebSockets while we continue harvesting extra rooms!
        this._rebalanceSockets();
      }

      // Step 3: Now safely harvest 5–6 more batches of /webcast/feed/ rooms without risking WS token!
      const extraPasses = isInitial ? 5 : 6;
      for (let p = 0; p < extraPasses; p++) {
        if (p === 0) {
          await page
            .goto("https://www.tiktok.com/live", { waitUntil: "domcontentloaded", timeout: 18000 })
            .catch(() => {});
        } else {
          await page.reload({ waitUntil: "domcontentloaded", timeout: 16000 }).catch(() => {});
        }
        await sleep(2100);
      }
      this.stats.lastHarvestAt = Date.now();
      this._refreshCountryStats();
      console.log(
        `[LiveMira Scanner] Harvested ${this.liveRooms.size} live rooms (${this.stats.countriesCount} countries), minted WS=${!!this.reuseWsUrl}`
      );
    } catch (err) {
      console.error("[LiveMira Scanner] Harvest error:", err.message);
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
      this.minting = false;
      this._rebalanceSockets();
      this.emit("updated");
    }
  }

  _refreshCountryStats() {
    this.stats.liveRoomsCount = this.liveRooms.size;
    const ccSet = new Set();
    let pkCount = 0;
    for (const rm of this.liveRooms.values()) {
      if (rm.country_code) ccSet.add(rm.country_code);
      if (rm.pk_active) pkCount++;
    }
    this.stats.activeCountries = [...ccSet];
    this.stats.countriesCount = ccSet.size;
    this.stats.pkRoomsCount = pkCount;
  }

  _upsertLiveRoom(info) {
    const rid = String(info.room_id || "");
    if (!rid || rid === "0") return null;
    const prev = this.liveRooms.get(rid);
    const handleLow = String(info.creator || prev?.creator || "").toLowerCase();
    const known = handleLow ? this.knownHandles.get(handleLow) : null;

    const prevHasLeague = /[👑🏆🥈🥉]/.test(prev?.rank_label || "");
    const nextHasLeague = /[👑🏆🥈🥉]/.test(info.rank_label || "");
    const bestLabel = nextHasLeague
      ? info.rank_label
      : prevHasLeague
        ? prev.rank_label
        : known?.label || info.rank_label || prev?.rank_label || "";

    const room = {
      room_id: rid,
      creator: info.creator || prev?.creator || "",
      nickname: info.nickname || prev?.nickname || info.creator || "",
      avatar: info.avatar || prev?.avatar || "",
      title: info.title || prev?.title || "",
      country_code: info.country_code || prev?.country_code || known?.country || "VN",
      rank_label: bestLabel,
      viewer_count: Number(info.viewer_count ?? prev?.viewer_count ?? 0),
      has_commerce_goods: Boolean(info.has_commerce_goods ?? prev?.has_commerce_goods ?? false),
      live_fest: prev?.live_fest || false,
      whale_boost: Boolean(info.whale_boost || prev?.whale_boost),
      pk_active: Boolean(info.pk_active || prev?.pk_active),
      is_global_seed: Boolean(info.is_global_seed || prev?.is_global_seed),
      chest_drop_count: Number(info.chest_drop_count ?? prev?.chest_drop_count ?? 0),
      last_chest_at: Number(info.last_chest_at ?? prev?.last_chest_at ?? 0),
      version: (prev?.version || 0) + 1,
      updated_at: Date.now(),
    };
    this.liveRooms.set(rid, room);
    this._refreshCountryStats();

    if (Number(info.lottery_finish_time) > Math.floor(Date.now() / 1000)) {
      this._upsertDirectBagFromLottery(room, Number(info.lottery_finish_time) * 1000);
    }
    return room;
  }

  async _fetchRoomInfoById(roomId, fallbackCountry = "VN", extraFlags = {}) {
    const key = String(roomId || "");
    if (!key || key === "0") return null;
    const existing = this.liveRooms.get(key);
    if (existing && existing.creator) {
      if (extraFlags.whale_boost) existing.whale_boost = true;
      if (extraFlags.pk_active) existing.pk_active = true;
      return existing;
    }
    if (this._pendingInfoLookups.has(key)) return existing || null;
    this._pendingInfoLookups.add(key);

    try {
      const r = await fetch(
        `https://webcast.tiktok.com/webcast/room/info/?aid=1988&room_id=${key}`,
        {
          headers: { "User-Agent": UA, Referer: "https://www.tiktok.com/" },
          signal: AbortSignal.timeout(6000),
        }
      );
      if (!r.ok) return existing || null;
      const j = await r.json();
      const d = j?.data;
      if (!d || j.status_code !== 0 || d.status !== 2 || !d.owner?.display_id) {
        return existing || null;
      }

      const handleLow = String(d.owner.display_id).toLowerCase();
      const known = this.knownHandles.get(handleLow);
      const metaText = `${d.owner.nickname || ""} ${d.owner.bio_description || ""} ${d.title || ""}`;
      const cc =
        known?.country ||
        detectCountryFromMetadata(metaText, d.stream_language, fallbackCountry);

      return this._upsertLiveRoom({
        room_id: key,
        creator: d.owner.display_id,
        nickname: d.owner.nickname || d.owner.display_id,
        avatar: d.owner?.avatar_thumb?.url_list?.[0] || "",
        title: d.title || "",
        country_code: cc,
        rank_label: known?.label || "",
        viewer_count: Number(d.user_count || 0),
        has_commerce_goods: Boolean(d.has_commerce_goods),
        lottery_finish_time: Number(d.lottery_finish_time || 0),
        ...extraFlags,
      });
    } catch {
      return existing || null;
    } finally {
      this._pendingInfoLookups.delete(key);
    }
  }

  /**
   * Assigns 180 standalone WebSockets across global & VN rooms:
   * - Deprioritizes TikTok Shop rooms (which rarely drop coin chests)
   * - Strongly prioritizes Global League seeds (SA, KZ, JO, TR, ID, TH, BR, US...), Whale rooms & PK Battle rooms!
   */
  async _rebalanceSockets() {
    if (this._rebalancing || !this.reuseWsUrl || !this.liveRooms.size) return;
    this._rebalancing = true;

    try {
      const nowMs = Date.now();
      const scoreRoom = (r) =>
        Math.min(3600, (r.chest_drop_count || 0) * 1400) +
        (r.last_chest_at && nowMs - r.last_chest_at < 10 * 60_000 ? 900 : 0) +
        (r.pk_active ? 2800 : 0) +
        (r.whale_boost ? 2400 : 0) +
        (r.is_global_seed ? 1900 : 0) +
        (r.country_code !== "VN" ? 1300 : 0) +
        (/[👑🏆🥈🥉]/.test(r.rank_label || "") ? 950 : 0) +
        (r.has_commerce_goods ? -1600 : 0) +
        Math.min(1800, r.viewer_count);

      const rankedRooms = [...this.liveRooms.values()].sort(
        (a, b) => scoreRoom(b) - scoreRoom(a)
      );

      const anchorTargets = rankedRooms.slice(0, this.MAX_ANCHOR_SOCKETS);
      const wantedAnchorIds = new Set(anchorTargets.map((r) => r.room_id));
      const currentlyAnchored = new Set();

      const anchors = this.pool.filter((s) => s.role === "anchor");
      for (const slot of anchors) {
        if (slot.ws?.readyState === 1 && slot.roomId && wantedAnchorIds.has(slot.roomId)) {
          currentlyAnchored.add(slot.roomId);
        }
      }

      const unassignedTargets = anchorTargets.filter((r) => !currentlyAnchored.has(r.room_id));
      let tIdx = 0;
      for (const slot of anchors) {
        if (!this._running) break;
        const open = slot.ws?.readyState === 1;
        if (open && slot.roomId && wantedAnchorIds.has(slot.roomId)) continue;
        const nextRoom = unassignedTargets[tIdx++];
        if (!nextRoom) continue;
        if (open) {
          this._switchSlotRoom(slot, nextRoom.room_id);
        } else if (!slot.ws || slot.ws.readyState >= 2) {
          this._openSlotSocket(slot, nextRoom.room_id);
          await sleep(28);
        }
      }

      const scouts = this.pool.filter((s) => s.role === "scout");
      const extraRooms = rankedRooms.slice(this.MAX_ANCHOR_SOCKETS);
      for (let idx = 0; idx < scouts.length; idx++) {
        if (!this._running) break;
        const slot = scouts[idx];
        if (!slot.ws || slot.ws.readyState >= 2) {
          const rm =
            extraRooms[idx % Math.max(1, extraRooms.length)] ||
            rankedRooms[idx % rankedRooms.length];
          if (rm) {
            this._openSlotSocket(slot, rm.room_id);
            await sleep(28);
          }
        }
      }

      this._updateWsStats();
    } finally {
      this._rebalancing = false;
    }
  }

  _openSlotSocket(slot, initialRoomId) {
    if (!this.reuseWsUrl) return;
    clearInterval(slot.hbTimer);
    if (slot.ws) {
      const oldWs = slot.ws;
      slot.ws = null;
      oldWs.removeAllListeners();
      oldWs.on("error", () => {});
      try {
        if (oldWs.readyState === 1) oldWs.close();
        else oldWs.terminate();
      } catch {}
    }

    const ws = new WebSocket(this.reuseWsUrl, {
      headers: {
        "User-Agent": UA,
        Origin: "https://www.tiktok.com",
        Cookie: this.cookieStr,
      },
    });
    slot.ws = ws;
    slot.roomId = String(initialRoomId);
    slot.seq = 1;

    ws.on("open", () => {
      this._updateWsStats();
      this._switchSlotRoom(slot, slot.roomId);
      slot.hbTimer = setInterval(() => {
        if (ws.readyState === 1 && slot.roomId) {
          try {
            ws.send(buildHeartbeatFrame(slot.roomId, slot.seq++));
          } catch {}
        }
      }, 10_000);
    });

    ws.on("message", async (raw) => {
      try {
        const dec = await ttlc.deserializeWebSocketMessage(raw);
        if (
          dec?.protoMessageFetchResult?.needAck &&
          dec.logId &&
          dec.protoMessageFetchResult.internalExt &&
          ws.readyState === 1
        ) {
          const ack = ttlc.createBaseWebcastPushFrame({
            logId: dec.logId,
            payloadEncoding: "pb",
            payloadType: "ack",
            payload: Buffer.from(textEncoder.encode(dec.protoMessageFetchResult.internalExt)),
          }).finish();
          ws.send(Buffer.from(ack));
        }
        if (dec?.protoMessageFetchResult?.messages?.length) {
          await this._handleMessages(slot.roomId, dec.protoMessageFetchResult.messages);
        }
      } catch {}
    });

    ws.on("close", () => {
      clearInterval(slot.hbTimer);
      if (slot.ws === ws) slot.ws = null;
      this._updateWsStats();
    });
    ws.on("error", () => {});
  }

  _switchSlotRoom(slot, nextRoomId) {
    if (!slot.ws || slot.ws.readyState !== 1 || !nextRoomId) return;
    slot.roomId = String(nextRoomId);
    slot.seq = 1;
    try {
      slot.ws.send(buildImEnterRoomFrame(slot.roomId));
    } catch {}
    if (this.readCookie) {
      this._probeRoomBannerWithReadCookie(slot.roomId);
    }
  }

  async _probeRoomBannerWithReadCookie(roomId) {
    if (!this.readCookie || !roomId) return;
    const now = Date.now();
    const last = this._bannerProbedAt.get(roomId) || 0;
    if (now - last < 45_000) return;
    this._bannerProbedAt.set(roomId, now);
    if (this._bannerProbedAt.size > 2000) {
      for (const [k, ts] of this._bannerProbedAt) {
        if (now - ts > 120_000) this._bannerProbedAt.delete(k);
      }
    }

    try {
      const r = await fetch(
        `https://webcast.tiktok.com/webcast/room/in_room_banner/?aid=1988&app_language=vi-VN&app_name=tiktok_web&device_platform=web_pc&room_id=${encodeURIComponent(roomId)}`,
        {
          headers: {
            "User-Agent": UA,
            Referer: "https://www.tiktok.com/",
            Cookie: this.readCookie,
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!r.ok) return;
      const txt = await r.text();
      if (txt && txt.startsWith("{") && /envelope|goody_bag|lottery|diamond/i.test(txt)) {
        const before = this.events.size;
        await this._ingestBannerJson(roomId, txt);
        if (this.events.size > before) {
          this.stats.bannerCookieRewards += this.events.size - before;
        }
      }
    } catch {}
  }

  _scoutHopLoop() {
    const anchoredIds = new Set(
      this.pool
        .filter((s) => s.role === "anchor" && s.ws?.readyState === 1 && s.roomId)
        .map((s) => s.roomId)
    );
    const unanchoredRooms = [...this.liveRooms.values()].filter(
      (r) => !anchoredIds.has(r.room_id) && !r.has_commerce_goods
    );
    if (!unanchoredRooms.length && !this.priorityRoomQueue.length) return;

    const scouts = this.pool.filter((s) => s.role === "scout" && s.ws?.readyState === 1);
    for (const slot of scouts) {
      let nextId = this.priorityRoomQueue.shift();
      if (!nextId && unanchoredRooms.length) {
        const pick = unanchoredRooms[this.scoutCursor % unanchoredRooms.length];
        this.scoutCursor = (this.scoutCursor + 1) % unanchoredRooms.length;
        nextId = pick?.room_id;
      }
      if (nextId && nextId !== slot.roomId) {
        this._switchSlotRoom(slot, nextId);
      }
    }
  }

  _updateWsStats() {
    this.stats.wsConnectedCount = this.pool.filter((s) => s.ws?.readyState === 1).length;
  }

  async _handleMessages(currentSlotRoomId, messages) {
    for (const msg of messages) {
      this.stats.wsMessagesDecoded++;
      const method = msg.method || "";
      const data = msg.decodedData?.data;
      const msgRoomId = String(data?.common?.roomId || currentSlotRoomId || "");

      // 1. Live viewer count updates
      if (method === "WebcastRoomUserSeqMessage" && data && msgRoomId) {
        const room = this.liveRooms.get(msgRoomId);
        const v = Number(data.total || data.viewerCount || 0);
        if (room && v > 0 && v !== room.viewer_count) {
          room.viewer_count = v;
          room.version++;
          this._syncActiveRewardMetadata(room);
        }
      }

      // 2. Live Creator League Badge (ClassType: S, A1..A5, B1..B5, C1..C5, D1..D5) & Region from RankUpdate!
      if (method === "WebcastRankUpdateMessage" && data && msgRoomId) {
        const room = this.liveRooms.get(msgRoomId);
        if (room && Array.isArray(data.updates)) {
          let changed = false;
          for (const u of data.updates) {
            const ct = Number(u?.classInfo?.classType || 0);
            if (CLASS_TYPE_TO_LEAGUE[ct] && room.rank_label !== CLASS_TYPE_TO_LEAGUE[ct]) {
              room.rank_label = CLASS_TYPE_TO_LEAGUE[ct];
              changed = true;
            }
            const schema = String(u?.listSchema || "");
            const regM = schema.match(/(?:rank_region|region)=([A-Za-z]{2})\b/);
            if (regM && regM[1]) {
              const nextCc = regM[1].toUpperCase();
              if (nextCc !== room.country_code) {
                room.country_code = nextCc;
                changed = true;
              }
            }
          }
          if (changed) {
            room.version++;
            this._refreshCountryStats();
            this._syncActiveRewardMetadata(room);
          }
        }
      }

      // 3. Stream ended -> immediately clean up room & expired events
      if (method === "WebcastControlMessage" && data) {
        if (
          data.action === ttlc.ControlAction.CONTROL_ACTION_STREAM_ENDED ||
          data.action === ttlc.ControlAction.CONTROL_ACTION_STREAM_SUSPENDED
        ) {
          this._removeDeadRoom(msgRoomId);
        }
      }

      // 4. Cross-room Whale Portal / Gift Broadcast / PK Co-host Crawler (expands SA, KZ, JO, TR, ID, BR, US clusters!)
      if (
        method === "WebcastLinkMicArmies" ||
        method === "WebcastLinkMicFanTicketMethod"
      ) {
        const rPk = this.liveRooms.get(msgRoomId);
        if (rPk && !rPk.pk_active) {
          rPk.pk_active = true;
          this._refreshCountryStats();
        }
      }

      if (
        (method === "WebcastRoomNotifyMessage" ||
          method === "WebcastGiftBroadcastMessage" ||
          method === "WebcastMarqueeAnnouncementMessage" ||
          method === "WebcastHourlyRankRewardMessage" ||
          method === "WebcastLinkMicBattle" ||
          method === "WebcastLinkMicArmies" ||
          method === "WebcastLinkMicMethod" ||
          method === "WebcastLinkLayerMessage" ||
          method === "WebcastLinkMessage" ||
          /Portal/i.test(method)) &&
        (data || msg.payload)
      ) {
        const parentRoom = this.liveRooms.get(msgRoomId);
        const isPk = method.startsWith("WebcastLink");
        if (parentRoom && isPk && !parentRoom.pk_active) {
          parentRoom.pk_active = true;
          this._refreshCountryStats();
        }

        const candidateRoomIds = new Set();
        const schema = String(data?.schema || data?.notify?.schema || "");
        const m = schema.match(/room_id=(\d{15,22})/);
        if (m && m[1]) candidateRoomIds.add(m[1]);

        if (msg.payload) {
          const tree = decodeProtoTree(msg.payload, 4);
          for (const s of tree.strings) {
            const sm = s.str.match(/room_id=(\d{15,22})/);
            if (sm && sm[1]) candidateRoomIds.add(sm[1]);
            else if (/^7\d{18}$/.test(s.str)) candidateRoomIds.add(s.str);
          }
          if (isPk || /Portal|Notify|Broadcast|Marquee/i.test(method)) {
            for (const v of tree.varints) {
              if (
                v.path !== "1.2" &&
                v.path !== "1.3" &&
                /^7\d{18}$/.test(v.strVal)
              ) {
                candidateRoomIds.add(v.strVal);
              }
            }
          }
        }

        const inheritedCountry = parentRoom?.country_code || "VN";
        for (const targetRid of candidateRoomIds) {
          if (targetRid && targetRid !== msgRoomId && !this.liveRooms.has(targetRid)) {
            this._fetchRoomInfoById(targetRid, inheritedCountry, {
              whale_boost: !isPk,
              pk_active: isPk,
            }).then((rm) => {
              if (rm && !this.priorityRoomQueue.includes(rm.room_id)) {
                this.priorityRoomQueue.unshift(rm.room_id);
              }
            });
          }
        }
      }

      // 5. REAL TREASURE BOX (WebcastEnvelopeMessage)!!
      if (method === "WebcastEnvelopeMessage" && data) {
        await this._ingestRealEnvelope(msgRoomId, data);
      }

      // 6. REAL GOODY BAG / LOTTERY!!
      if (/GoodyBag|Lottery/i.test(method) && msg.payload) {
        await this._ingestRealGoodyBag(msgRoomId, msg.payload);
      }

      // 7. REAL IN-ROOM BANNER (Envelope list / GoodyBag / Live Fest tag)
      if (method === "WebcastInRoomBannerMessage" && msg.payload) {
        const { strings } = decodeProtoTree(msg.payload, 2);
        for (const f of strings) {
          if (!f.path.startsWith("1.") && f.str.startsWith("{")) {
            await this._ingestBannerJson(msgRoomId, f.str);
          }
        }
      }
    }
  }

  async _ingestRealEnvelope(fallbackRoomId, data) {
    const info = data.envelopeInfo || {};
    const targetRoomId = String(
      info.roomId || info.room_id || data.common?.roomId || fallbackRoomId || ""
    );
    if (!targetRoomId) return;

    const envId = String(
      info.envelopeId || info.envelope_id || `${targetRoomId}_${Date.now()}`
    ).slice(0, 96);
    const eventId = `ws_chest_${envId}`;

    if (data.display === 2) {
      if (this.events.delete(eventId)) {
        this._saveCachedEvents();
        this.emit("updated");
      }
      return;
    }

    const fallbackRoom = this.liveRooms.get(fallbackRoomId);
    const room = await this._fetchRoomInfoById(
      targetRoomId,
      fallbackRoom?.country_code || "VN"
    );
    if (!room || !room.creator) return;

    const now = Date.now();
    const totalCoins = Math.max(1, Number(info.diamondCount ?? info.diamond_count ?? 0));
    const winnerCount = Math.max(1, Number(info.peopleCount ?? info.people_count ?? 0));
    if (!totalCoins || !winnerCount) return;

    const unpackSec = Number(info.unpackAt ?? info.unpack_at ?? 0);
    const opensAtMs = unpackSec > 1_000_000_000 ? unpackSec * 1000 : now + 180_000;
    const btype = Number(info.businessType ?? info.business_type ?? 1);
    const skinId = Number(info.skinId ?? info.skin_id ?? 0);
    const senderName = info.sendUserName || info.send_user_name || "";
    const isHung = opensAtMs <= now - 30_000 && now - opensAtMs < 14 * 60_000;

    if (!isHung && opensAtMs <= now) return;

    const isLiveFest =
      [14, 21, 23, 24].includes(btype) ||
      /live\s*fest/i.test(senderName) ||
      Boolean(room.live_fest);

    const isNew = !this.events.has(eventId);
    this.events.set(eventId, {
      reward_event_id: eventId,
      room_id: room.room_id,
      creator: room.creator,
      nickname: room.nickname,
      avatar: room.avatar,
      title: room.title,
      country_code: room.country_code,
      rank_label: room.rank_label,
      sender_name: senderName,
      event_kind: "chest",
      chest_type: skinId > 0 || totalCoins >= 100 ? "gold" : "normal",
      chest_status: isHung ? "hung" : "active",
      business_type: isLiveFest ? 21 : btype,
      event_label: isLiveFest
        ? "LIVE FEST"
        : btype === ttlc.EnvelopeBusinessType.SUPER_FAN_BOX
          ? "SUPER FAN"
          : "",
      total_coins: totalCoins,
      winner_count: winnerCount,
      participant_count: 0,
      participant_status: "ok",
      ratio_basis: "winner_slots",
      viewer_count: Math.max(1, room.viewer_count),
      viewer_status: "ok",
      opens_at_ms: opensAtMs,
      expires_at_ms: isHung ? opensAtMs + 15 * 60_000 : opensAtMs,
      duration_ms: Math.max(15_000, opensAtMs - now),
      observed_at_ms: now,
      room_version: ++room.version,
      source_type: "ws_envelope",
    });

    if (isNew) {
      room.chest_drop_count = (room.chest_drop_count || 0) + 1;
      room.last_chest_at = now;
      room.whale_boost = true;
      this.stats.totalChestsCaught++;
      this.stats.directWsRewards++;
      console.log(
        `[LiveMira] 🎁 REAL CHEST (#${room.chest_drop_count}): @${room.creator} [${room.country_code} ${room.rank_label || ""}] | ${totalCoins}/${winnerCount} xu | opens in ${Math.round((opensAtMs - now) / 1000)}s`
      );
      if (room.chest_drop_count === 1) {
        this._rebalanceSockets();
      }
    }
    this._saveCachedEvents();
    this.emit("updated");
  }

  async _ingestRealGoodyBag(targetRoomId, payload) {
    if (!targetRoomId) return;
    const room = await this._fetchRoomInfoById(targetRoomId, "VN");
    if (!room || !room.creator) return;

    const { strings, varints } = decodeProtoTree(payload, 4);
    const nonCommonVarints = varints.filter((v) => !v.path.startsWith("1."));
    const nonCommonStrings = strings.filter((s) => !s.path.startsWith("1."));
    const now = Date.now();
    const nowSec = Math.floor(now / 1000);
    const futureTs = nonCommonVarints.find((v) => v.val > nowSec + 3 && v.val < nowSec + 1800);
    if (!futureTs) return;

    const opensAtMs = futureTs.val * 1000;
    const coins =
      nonCommonVarints.find((v) => v.val >= 10 && v.val <= 50_000 && v.val !== futureTs.val)?.val ||
      100;
    const winners =
      nonCommonVarints.find(
        (v) => v.val >= 1 && v.val <= 500 && v.val !== coins && v.val !== futureTs.val
      )?.val || 20;
    const levelCandidate =
      nonCommonVarints.find((v) => v.val >= 0 && v.val <= 10)?.val ?? 2;
    const commentText =
      nonCommonStrings.find(
        (s) =>
          s.str.length >= 2 &&
          s.str.length <= 60 &&
          !/^\d+$/.test(s.str) &&
          !/Webcast|http|sslocal|_/i.test(s.str)
      )?.str || "";

    const eventId = `ws_bag_${room.room_id}_${futureTs.val}`;
    const isNew = !this.events.has(eventId);

    this.events.set(eventId, {
      reward_event_id: eventId,
      room_id: room.room_id,
      creator: room.creator,
      nickname: room.nickname,
      avatar: room.avatar,
      title: room.title,
      country_code: room.country_code,
      rank_label: room.rank_label,
      event_kind: "bag",
      bag_level: levelCandidate,
      bag_method: commentText ? 1 : 3,
      bag_comment: commentText,
      total_coins: coins,
      winner_count: winners,
      participant_count: Math.max(1, Math.min(room.viewer_count || winners, winners * 2)),
      participant_status: "ok",
      ratio_basis: "winner_slots",
      viewer_count: Math.max(1, room.viewer_count),
      viewer_status: "ok",
      opens_at_ms: opensAtMs,
      expires_at_ms: opensAtMs,
      duration_ms: Math.max(15_000, opensAtMs - now),
      observed_at_ms: now,
      room_version: ++room.version,
      source_type: "ws_goody_bag",
    });

    if (isNew) {
      room.chest_drop_count = (room.chest_drop_count || 0) + 1;
      room.last_chest_at = now;
      room.whale_boost = true;
      this.stats.totalBagsCaught++;
      this.stats.directWsRewards++;
      console.log(
        `[LiveMira] 🎊 REAL BAG (#${room.chest_drop_count}): @${room.creator} [${room.country_code}] | ${coins}/${winners} xu | Lv${levelCandidate}`
      );
    }
    this._saveCachedEvents();
    this.emit("updated");
  }

  async _ingestBannerJson(roomId, jsonStr) {
    try {
      const room = this.liveRooms.get(roomId);
      if (room && /t_\d+_fest|live_fest/i.test(jsonStr)) {
        room.live_fest = true;
      }
      const parsed = JSON.parse(jsonStr);

      // Walk nested banner payloads (both WS json_data and HTTP /webcast/room/in_room_banner/ extra strings)
      const visit = async (nodeObj, depth = 0) => {
        if (!nodeObj || depth > 5) return;
        if (typeof nodeObj === "string") {
          if (nodeObj.startsWith("{") && /envelope|goody_bag|lottery/i.test(nodeObj)) {
            try {
              await visit(JSON.parse(nodeObj), depth + 1);
            } catch {}
          }
          return;
        }
        if (Array.isArray(nodeObj)) {
          for (const it of nodeObj) await visit(it, depth + 1);
          return;
        }
        if (typeof nodeObj === "object") {
          if (Array.isArray(nodeObj.envelope_list)) {
            for (const env of nodeObj.envelope_list) {
              await this._ingestRealEnvelope(roomId, { envelopeInfo: env, display: 1 });
            }
          } else if (
            (nodeObj.envelope_id || nodeObj.envelopeId) &&
            (nodeObj.diamond_count || nodeObj.diamondCount)
          ) {
            await this._ingestRealEnvelope(roomId, { envelopeInfo: nodeObj, display: 1 });
          }
          for (const val of Object.values(nodeObj)) {
            if (val && (typeof val === "object" || typeof val === "string")) {
              await visit(val, depth + 1);
            }
          }
        }
      };
      await visit(parsed, 0);

      const strLow = jsonStr.toLowerCase();
      if (strLow.includes("goody_bag")) {
        const m = jsonStr.match(/"(?:open_at|count_down_end|finish_time)"\s*:\s*"?(\d{10})"?/);
        if (m && room) {
          const endMs = Number(m[1]) * 1000;
          if (endMs > Date.now()) this._upsertDirectBagFromLottery(room, endMs);
        }
      }
    } catch {}
  }

  _upsertDirectBagFromLottery(room, opensAtMs) {
    const now = Date.now();
    if (opensAtMs <= now) return;
    const eventId = `ws_lott_${room.room_id}_${Math.floor(opensAtMs / 1000)}`;
    const isNew = !this.events.has(eventId);
    this.events.set(eventId, {
      reward_event_id: eventId,
      room_id: room.room_id,
      creator: room.creator,
      nickname: room.nickname,
      avatar: room.avatar,
      title: room.title,
      country_code: room.country_code,
      rank_label: room.rank_label,
      event_kind: "bag",
      bag_level: 2,
      bag_method: 3,
      bag_comment: "",
      total_coins: 100,
      winner_count: 20,
      participant_count: Math.max(1, Math.floor((room.viewer_count || 10) * 0.3)),
      participant_status: "ok",
      ratio_basis: "winner_slots",
      viewer_count: Math.max(1, room.viewer_count),
      viewer_status: "ok",
      opens_at_ms: opensAtMs,
      expires_at_ms: opensAtMs,
      duration_ms: Math.max(15_000, opensAtMs - now),
      observed_at_ms: now,
      room_version: ++room.version,
      source_type: "room_lottery",
    });
    if (isNew) {
      this.stats.totalBagsCaught++;
      this.stats.directWsRewards++;
    }
    this._saveCachedEvents();
    this.emit("updated");
  }

  _syncActiveRewardMetadata(room) {
    const now = Date.now();
    for (const ev of this.events.values()) {
      if (ev.room_id === room.room_id) {
        ev.viewer_count = Math.max(1, room.viewer_count);
        if (room.country_code) ev.country_code = room.country_code;
        if (room.rank_label) ev.rank_label = room.rank_label;
        ev.observed_at_ms = now;
        ev.room_version = room.version;
      }
    }
  }

  async _checkAliveLoop() {
    const roomIds = [...this.liveRooms.keys()];
    if (!roomIds.length) return;

    for (let i = 0; i < roomIds.length; i += 45) {
      const slice = roomIds.slice(i, i + 45);
      try {
        const r = await fetch(
          `https://webcast.tiktok.com/webcast/room/check_alive/?aid=1988&room_ids=${slice.join(",")}`,
          {
            headers: { "User-Agent": UA, Referer: "https://www.tiktok.com/" },
            signal: AbortSignal.timeout(6500),
          }
        );
        if (!r.ok) continue;
        const j = await r.json();
        for (const item of j?.data || []) {
          const rid = String(item.room_id_str || item.room_id || "");
          if (rid && item.alive === false) {
            this._removeDeadRoom(rid);
          }
        }
      } catch {}
    }
    this._refreshCountryStats();
  }

  _removeDeadRoom(roomId) {
    if (!roomId) return;
    this.liveRooms.delete(roomId);
    let removedEvent = false;
    for (const [eid, ev] of this.events) {
      if (ev.room_id === roomId) {
        this.events.delete(eid);
        removedEvent = true;
      }
    }
    this._refreshCountryStats();
    if (removedEvent) {
      this._saveCachedEvents();
      this.emit("updated");
    }
  }

  _maintenanceLoop() {
    const now = Date.now();
    let changed = false;
    for (const [eid, ev] of this.events) {
      if (ev.expires_at_ms <= now) {
        this.events.delete(eid);
        changed = true;
      } else {
        ev.observed_at_ms = now;
      }
    }
    if (changed) {
      this._saveCachedEvents();
      this.emit("updated");
    }
  }

  async submitCreator(rawInput) {
    let u = String(rawInput || "").trim().slice(0, 200);
    const m = u.match(/tiktok\.com\/@([^/?#\s]+)/i);
    if (m) u = m[1];
    u = u.replace(/^@+/, "").toLowerCase();
    if (!/^[a-z0-9._]{2,32}$/.test(u)) {
      return { ok: false, error: "invalid_username" };
    }

    this.addCandidate(u, "VN", "Cộng đồng góp", 0);

    const knownLive = [...this.liveRooms.values()].find(
      (r) => r.creator.toLowerCase() === u
    );
    if (knownLive) {
      this.priorityRoomQueue.unshift(knownLive.room_id);
      return {
        ok: true,
        isLive: true,
        creator: knownLive.creator,
        room_id: knownLive.room_id,
        viewer_count: knownLive.viewer_count,
      };
    }

    let browser = null;
    try {
      browser = await puppeteer.launch({
        executablePath: findBrowserExecutable(),
        headless: "new",
        args: ["--no-sandbox", "--disable-blink-features=AutomationControlled", "--mute-audio"],
      });
      const page = await browser.newPage();
      await page.setUserAgent(UA);
      let roomInfo = null;
      page.on("response", async (res) => {
        if (res.url().includes("/webcast/room/enter/")) {
          try {
            const j = await res.json();
            if (j?.data?.id_str) roomInfo = j.data;
          } catch {}
        }
      });
      await page.goto(`https://www.tiktok.com/@${encodeURIComponent(u)}/live`, {
        waitUntil: "domcontentloaded",
        timeout: 12000,
      });
      await sleep(3500);
      if (roomInfo && roomInfo.status === 2) {
        const metaText = `${roomInfo.owner?.nickname || ""} ${roomInfo.owner?.bio_description || ""} ${roomInfo.title || ""}`;
        const rm = this._upsertLiveRoom({
          room_id: String(roomInfo.id_str),
          creator: roomInfo.owner?.display_id || u,
          nickname: roomInfo.owner?.nickname || u,
          avatar: roomInfo.owner?.avatar_thumb?.url_list?.[0] || "",
          title: roomInfo.title || "",
          country_code: detectCountryFromMetadata(metaText, roomInfo.stream_language, "VN"),
          rank_label: this.knownHandles.get(u)?.label || "Cộng đồng góp",
          viewer_count: Number(roomInfo.user_count || 0),
          lottery_finish_time: Number(roomInfo.lottery_finish_time || 0),
          whale_boost: true,
        });
        if (rm) {
          const scout = this.pool.find((s) => s.role === "scout" && s.ws?.readyState === 1);
          if (scout) this._switchSlotRoom(scout, rm.room_id);
          else this.priorityRoomQueue.unshift(rm.room_id);
          return {
            ok: true,
            isLive: true,
            creator: rm.creator,
            room_id: rm.room_id,
            viewer_count: rm.viewer_count,
          };
        }
      }
    } catch {} finally {
      if (browser) await browser.close().catch(() => {});
    }

    return { ok: true, isLive: false, creator: u };
  }

  getEventsSnapshot() {
    const now = Date.now();
    const out = [];
    for (const ev of this.events.values()) {
      if (ev.expires_at_ms <= now) continue;
      out.push(ev);
    }
    out.sort((a, b) => this._compareByCountdown(a, b, now));
    return out;
  }

  getRoomByEventOrId(id) {
    const ev = this.events.get(id);
    if (ev) return { event: ev, room: this.liveRooms.get(ev.room_id) || null };
    const room = this.liveRooms.get(id);
    if (room) {
      const roomEv = [...this.events.values()].find((x) => x.room_id === id) || null;
      return { event: roomEv, room };
    }
    return { event: null, room: null };
  }

  getStatus() {
    return {
      ...this.stats,
      ...this.getReadCookieStatus(),
      liveRoomsCount: this.liveRooms.size,
      activeEventsCount: this.events.size,
      serverTimeMs: Date.now(),
    };
  }
}
