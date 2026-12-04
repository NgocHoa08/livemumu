import {
  denominator,
  eligible,
  visibleEvents,
  passesChestFilters,
  counterUrl,
  countdown,
  normalizeTier,
  safeAvatar,
} from "./policy.mjs";
import {
  channelById,
  channelAllowed,
  inChannel,
  channelsFor,
  defaultChannel,
  cleanFilter,
  setEventTabs,
} from "./channels.mjs";
import { countryTag } from "./country-flags.mjs";
import { createSlotView } from "./slots.mjs";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const I18N = {
  vi: {
    subtitle: "Tổng hợp LIVE có rương, túi",
    enter_code: "Nhập mã",
    account: "Tài khoản",
    banner_title: "Nhóm góp ý, báo lỗi và nhận key free",
    banner_sub: "Vào nhóm Telegram hoặc Zalo để nhận hỗ trợ nhanh & key free",
    banner_btn: "Tham gia",
    tab_chest: "▣ Rương",
    tab_bag: "♧ Túi",
    view_list: "☰ Danh sách",
    view_list_sub: "ít giờ lên đầu",
    view_slots: "▦ Ô cố định",
    view_slots_sub: "không trôi",
    All: "Tất cả",
    "20/16": "20/16",
    "Gold boxes": "Rương vàng",
    "Ratio 1": "Ratio 1",
    "Ratio ≥ 2": "Ratio ≥ 2",
    "Ratio ≥ 4": "Ratio ≥ 4",
    "Hung boxes": "Rương treo",
    "Lucky picks": "Ratio ≥ 7",
    Custom: "Tùy chỉnh",
    "Level 2–10": "Level 2–10",
    "Level 1": "Level 1",
    "Level 0": "Level 0",
    BOX: "RƯƠNG",
    "GOLD BOX": "RƯƠNG VÀNG",
    "HUNG BOX": "RƯƠNG TREO",
    "VIEWS < SLOTS": "VIEW < SUẤT",
    "BAG · LV{level}": "TÚI · LV{level}",
    bag_req_comment: "💬 Bình luận",
    bag_req_share: "↗ Chia sẻ",
    bag_req_join: "✋ Tham gia",
    bag_req_copy: "Chép",
    bag_req_copied: "Đã chép",
    bag_req_copy_title: "Chép câu bình luận để tham gia túi",
    Coins: "Xu",
    Viewers: "View",
    Joined: "tham gia",
    "Open LIVE": "Mở LIVE",
    Counter: "Bộ đếm",
    WAIT: "ĐỢI",
    SOON: "🔥 SẮP NỔ",
    "OPENS NOW": "⚡ NỔ NGAY",
    "PAST OPENING": "ĐÃ QUA GIỜ",
    remaining: "còn lại",
    "past opening": "quá giờ mở",
    Time: "Thời gian",
    "Time ≥ {seconds}s": "Thời gian ≥ {seconds}s",
    "Time ≤ {max}s": "Thời gian ≤ {max}s",
    "Time {min}s–{max}s": "Thời gian {min}s–{max}s",
    "Advanced filters": "Bộ lọc nâng cao",
    "Waiting for a LIVE…": "Đang chờ LIVE…",
    "Finding matching LIVE rooms": "Đang tìm LIVE phù hợp",
    "No matching LIVE rooms yet": "Chưa có LIVE khớp bộ lọc hiện tại",
    "Updates paused": "Feed đang tạm dừng",
    "Your plan does not open this tab": "Gói hiện tại chưa mở tab này",
  },
  en: {
    subtitle: "Real-time TikTok LIVE boxes & bags",
    enter_code: "Enter Key",
    account: "Account",
    banner_title: "Community group & free VIP keys",
    banner_sub: "Join Telegram or Zalo for support & free keys",
    banner_btn: "Join",
    tab_chest: "▣ Boxes",
    tab_bag: "♧ Bags",
    view_list: "☰ List",
    view_list_sub: "soonest first",
    view_slots: "▦ Fixed slots",
    view_slots_sub: "cards stay put",
    All: "All",
    "20/16": "20/16",
    "Gold boxes": "Gold boxes",
    "Ratio 1": "Ratio 1",
    "Ratio ≥ 2": "Ratio ≥ 2",
    "Ratio ≥ 4": "Ratio ≥ 4",
    "Hung boxes": "Hung boxes",
    "Lucky picks": "Ratio ≥ 7",
    Custom: "Custom",
    "Level 2–10": "Level 2–10",
    "Level 1": "Level 1",
    "Level 0": "Level 0",
    BOX: "BOX",
    "GOLD BOX": "GOLD BOX",
    "HUNG BOX": "HUNG BOX",
    "VIEWS < SLOTS": "VIEWS < SLOTS",
    "BAG · LV{level}": "BAG · LV{level}",
    bag_req_comment: "💬 Comment",
    bag_req_share: "↗ Share",
    bag_req_join: "✋ Join",
    bag_req_copy: "Copy",
    bag_req_copied: "Copied",
    bag_req_copy_title: "Copy comment to join bag",
    Coins: "Coins",
    Viewers: "Viewers",
    Joined: "joined",
    "Open LIVE": "Open LIVE",
    Counter: "Counter",
    WAIT: "WAIT",
    SOON: "🔥 SOON",
    "OPENS NOW": "⚡ OPENS NOW",
    "PAST OPENING": "PAST OPENING",
    remaining: "remaining",
    "past opening": "past opening",
    Time: "Time",
    "Time ≥ {seconds}s": "Time ≥ {seconds}s",
    "Time ≤ {max}s": "Time ≤ {max}s",
    "Time {min}s–{max}s": "Time {min}s–{max}s",
    "Advanced filters": "Advanced filters",
    "Waiting for a LIVE…": "Waiting for a LIVE…",
    "Finding matching LIVE rooms": "Finding matching LIVE rooms",
    "No matching LIVE rooms yet": "No matching LIVE rooms yet",
    "Updates paused": "Updates paused",
    "Your plan does not open this tab": "Your plan does not open this tab",
  },
};

let lang = localStorage.getItem("livemira.web.lang") || "vi";
if (!I18N[lang]) lang = "vi";
const nf = new Intl.NumberFormat("vi-VN");

function translate(key, values = {}) {
  const raw = I18N[lang]?.[key] ?? I18N.vi[key] ?? key;
  return String(raw).replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}

function showToast(text, warn = false) {
  const el = $("#toast-hud");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("warn", warn);
  el.classList.add("active");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("active"), 2600);
}

// Seamless diagonal SVG watermark like original LiveMira
let wmId = localStorage.getItem("livemira.web.wmc") || "826419";
function wmSvg(value, size, slope, color) {
  const tw = Math.round(value.length * size * 0.6);
  const P = tw + Math.round(size * 1.6);
  const H = +(P / Math.hypot(slope, 1)).toFixed(2);
  const W = +(slope * H).toFixed(2);
  const deg = ((Math.atan(1 / slope) * 180) / Math.PI).toFixed(2);
  let t = "";
  for (let m = -1; m <= 1; m++) {
    for (let n = -1; n <= 2; n++) {
      const x = +(m * W).toFixed(2);
      const y = +((n - m) * H + size * 0.35).toFixed(2);
      t += `<text x="${x}" y="${y}" transform="rotate(-${deg} ${x} ${y})" textLength="${tw}" lengthAdjust="spacingAndGlyphs">${value}</text>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g font-family="Inter,Arial,sans-serif" font-size="${size}" font-weight="700" fill="${color}">${t}</g></svg>`;
  return {
    url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    size: `${W}px ${H}px`,
  };
}

function applyWatermark() {
  const light = document.documentElement.dataset.theme === "light";
  const mark = "LiveMira · LIVE";
  const row = wmSvg(mark, 13, 6, light ? "#2563eb" : "#ffb800");
  const page = wmSvg(mark, 18, 3, light ? "#0f172a" : "#ffffff");
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--wm-row", row.url);
  rootStyle.setProperty("--wm-row-size", row.size);
  rootStyle.setProperty("--wm-page", page.url);
  const pageEl = $(".wm-page");
  if (pageEl) {
    pageEl.style.setProperty("--wm-page", page.url);
    pageEl.style.setProperty("--wm-page-size", page.size);
  }
  $$(".wm-id").forEach((n) => {
    n.textContent = wmId;
  });
}

// Audio alert (880Hz beep)
let soundSecs = 10;
try {
  const saved = localStorage.getItem("roomscope.web.soundSecs");
  if (saved !== null) soundSecs = Math.max(0, Math.min(600, Math.round(Number(saved) || 0)));
} catch {}
const beeped = new Set();
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    osc.onended = () => ctx.close();
  } catch {}
}

// Plan & key management (Default to PRO so user gets 100% full features out-of-the-box!)
let activeKeyInfo = {
  tier: "pro",
  code: "LM-PRO-VIP-2026",
  expiresAt: Date.now() + 30 * 86400 * 1000,
};
try {
  const savedPlan = JSON.parse(localStorage.getItem("livemira.web.plan") || "null");
  if (savedPlan && ["free", "plus", "pro"].includes(savedPlan.tier)) {
    activeKeyInfo = savedPlan;
  }
} catch {}

let tier = normalizeTier(activeKeyInfo.tier);
const isPaid = () => tier !== "free";
const plusOnly = () => tier === "plus";

// Filters
const blankFilters = () => ({
  minCoins: 0,
  ratioFrom: null,
  levels: null,
  lowView: false,
  highCoins: null,
  minSeconds: 0,
  maxSeconds: 0,
  chestTypes: ["normal", "gold"],
  chestStates: ["active", "hung"],
});

let profiles = { chest: blankFilters(), bag: blankFilters() };
try {
  const raw = JSON.parse(localStorage.getItem("roomscope.web.filters.v5") || "null");
  if (raw?.version === 5 && raw.profiles) {
    for (const k of ["chest", "bag"]) {
      if (raw.profiles[k]) profiles[k] = { ...blankFilters(), ...raw.profiles[k] };
    }
  }
} catch {}

const state = {
  limit: 300,
  total: 0,
  events: [],
  kind: "chest",
  screen: "live",
  paused: false,
  clockOffset: 0,
  lastUpdate: 0,
  rows: new Map(),
  socket: null,
  pollTimer: null,
  quickQuery: "",
  countryFilter: "",
  stats: null,
};

const profileKind = () => (state.kind === "bag" ? "bag" : "chest");
const baseKind = () => (state.kind === "bag" ? "bag" : "chest");
const chestMode = () => state.kind !== "bag";
let filters = profiles[profileKind()];

const channels = {
  chest: defaultChannel("chest", tier),
  bag: defaultChannel("bag", tier),
};
try {
  const savedCh = JSON.parse(localStorage.getItem("livemira.web.channels.v4") || "null");
  if (savedCh && typeof savedCh === "object") {
    if (savedCh.chest && channelById(savedCh.chest)) channels.chest = savedCh.chest;
    if (savedCh.bag && channelById(savedCh.bag)) channels.bag = savedCh.bag;
  }
} catch {}

function saveFilters() {
  profiles[profileKind()] = filters;
  try {
    localStorage.setItem("roomscope.web.filters.v5", JSON.stringify({ version: 5, profiles }));
  } catch {}
}

function currentChannel() {
  const k = baseKind();
  const id = channels[k];
  if (channelAllowed(id, tier)) return id;
  const fallback = defaultChannel(k, tier);
  return channelAllowed(fallback, tier) ? fallback : id;
}

function syncKindFromChannel() {
  if (baseKind() === "chest") {
    state.kind = currentChannel() === "chung" ? "hung" : "chest";
  }
}

function customFilter() {
  const c = channelById(currentChannel());
  return c?.custom
    ? cleanFilter(c.kind, {
        minCoins: filters.minCoins,
        minRatio: filters.ratioFrom ?? 0,
        chestTypes: filters.chestTypes,
        chestStates: filters.chestStates,
        levels: filters.levels,
      })
    : null;
}

const now = () => Date.now() + state.clockOffset;

function node(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function message(text) {
  const el = $("#message");
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

// --- CHANNEL TABS ---
function countForChannel(c) {
  const effectiveSeconds = isPaid() ? filters.minSeconds || 0 : 0;
  const effectiveMaxSeconds = isPaid() ? filters.maxSeconds || 0 : 0;
  const k =
    c.kind === "bag"
      ? "bag"
      : c.id === "chung"
        ? "hung"
        : c.custom
          ? "chest+hung"
          : "chest";
  const cf = c.custom
    ? cleanFilter(c.kind, {
        minCoins: filters.minCoins,
        minRatio: filters.ratioFrom ?? 0,
        chestTypes: filters.chestTypes,
        chestStates: filters.chestStates,
        levels: filters.levels,
      })
    : null;
  return visibleEvents(state.events, k, effectiveSeconds, now(), tier, effectiveMaxSeconds).filter(
    (e) => inChannel(e, c.id, cf)
  ).length;
}

function updateChannelTabLabels() {
  const box = $("#channel-tabs");
  if (!box || !box.children.length) return;
  const list = channelsFor(baseKind(), tier).filter((c) => !(c.custom && tier === "plus"));
  if (box.children.length !== list.length) {
    renderChannels();
    return;
  }
  list.forEach((c, idx) => {
    const btn = box.children[idx];
    if (!btn) return;
    const cnt = !c.locked ? countForChannel(c) : 0;
    const wanted = (c.locked ? "🔒 " : "") + translate(c.label) + (cnt > 0 ? ` (${cnt})` : "");
    if (btn.textContent !== wanted) btn.textContent = wanted;
  });
}

function renderChannels() {
  const box = $("#channel-tabs");
  if (!box) return;
  const cur = currentChannel();
  const list = channelsFor(baseKind(), tier).filter((c) => !(c.custom && tier === "plus"));
  box.replaceChildren();

  for (const c of list) {
    const active = c.id === cur;
    const cnt = !c.locked ? countForChannel(c) : 0;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "channel" + (c.locked ? " locked" : "");
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
    btn.textContent =
      (c.locked ? "🔒 " : "") + translate(c.label) + (cnt > 0 ? ` (${cnt})` : "");
    btn.addEventListener("click", () => {
      if (c.locked) {
        showToast("Tab này dành cho gói " + c.tier.toUpperCase() + ". Bấm Nhập mã để mở miễn phí!", true);
        setScreen("plans");
        return;
      }
      channels[c.kind] = c.id;
      try {
        localStorage.setItem("livemira.web.channels.v4", JSON.stringify(channels));
      } catch {}
      syncKindFromChannel();
      filters = profiles[profileKind()];
      syncTimeUI();
      syncFilterUI();
      state.rows.clear();
      renderChannels();
      render();
    });
    box.append(btn);
  }
}

function makeHorizontalScrollable(el) {
  if (!el) return;
  let isDown = false;
  let startX = 0;
  let scrollLeft = 0;
  let dragged = false;
  el.addEventListener("mousedown", (e) => {
    isDown = true;
    dragged = false;
    startX = e.pageX - el.offsetLeft;
    scrollLeft = el.scrollLeft;
  });
  window.addEventListener("mouseup", () => {
    if (!isDown) return;
    isDown = false;
    setTimeout(() => {
      dragged = false;
    }, 60);
  });
  el.addEventListener("mousemove", (e) => {
    if (!isDown) return;
    e.preventDefault();
    const walk = (e.pageX - el.offsetLeft - startX) * 1.5;
    if (Math.abs(walk) > 4) dragged = true;
    el.scrollLeft = scrollLeft - walk;
  });
  el.addEventListener(
    "click",
    (e) => {
      if (dragged) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
  el.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );
}

// --- FILTER UI ---
function activeFilterCount() {
  let total = 0;
  if (filters.minCoins > 0) total++;
  if (plusOnly()) return total + (chestMode() && filters.highCoins !== null ? 1 : 0);
  if (filters.ratioFrom !== null) total++;
  if (state.kind === "bag" && filters.levels !== null) total++;
  if (chestMode() && filters.lowView) total++;
  if (chestMode() && filters.highCoins !== null && filters.highCoins > 0) total++;
  if (chestMode() && filters.chestTypes.length !== 2) total++;
  if (chestMode() && filters.chestStates.length !== 2) total++;
  return total;
}

function syncTimeUI() {
  const minSec = isPaid() ? filters.minSeconds || 0 : 0;
  const maxSec = isPaid() ? filters.maxSeconds || 0 : 0;
  const lbl = $("#time-label");
  if (lbl) {
    if (minSec > 0 && maxSec > 0) {
      lbl.textContent = translate("Time {min}s–{max}s", { min: minSec, max: maxSec });
    } else if (maxSec > 0) {
      lbl.textContent = translate("Time ≤ {max}s", { max: maxSec });
    } else if (minSec > 0) {
      lbl.textContent = translate("Time ≥ {seconds}s", { seconds: minSec });
    } else {
      lbl.textContent = translate("Time");
    }
  }
  const sub = $("#time-sub");
  if (sub) {
    sub.textContent = !isPaid()
      ? "Dành cho Plus / Pro"
      : maxSec > 0
        ? "⚡ Tự bật lên khi sắp nổ"
        : "Chỉnh trực tiếp (Plus / Pro)";
  }
}

function syncFilterUI() {
  const coins = $("#filter-coins");
  if (!coins) return;
  coins.value = String(filters.minCoins || 0);
  $("#filter-ratio-from").value = filters.ratioFrom === null ? "" : String(filters.ratioFrom);
  $("#filter-highcoins").value = filters.highCoins === null ? "" : String(filters.highCoins);
  $("#filter-low-view").checked = !!filters.lowView;
  $$("[data-chest-type]").forEach((cb) => {
    cb.checked = filters.chestTypes.includes(cb.dataset.chestType);
  });
  $$("[data-chest-state]").forEach((cb) => {
    cb.checked = filters.chestStates.includes(cb.dataset.chestState);
  });
  $$("[data-level]").forEach((cb) => {
    cb.checked = !filters.levels || filters.levels.includes(Number(cb.dataset.level));
  });
  $$("[data-filter-kind]").forEach((el) => {
    el.hidden = el.dataset.filterKind !== profileKind();
  });
  $$("[data-pro-only]").forEach((el) => {
    if (el.dataset.filterKind && el.dataset.filterKind !== profileKind()) {
      el.hidden = true;
    } else {
      el.hidden = plusOnly();
    }
  });
  const cnt = activeFilterCount();
  const label = $("#filter-label");
  if (label) label.textContent = translate("Advanced filters") + (cnt ? " · " + cnt : "");
  const h2 = $("#filter-editor h2");
  if (h2) h2.textContent = "Bộ lọc nâng cao · " + (state.kind === "bag" ? "Túi" : "Rương");
}

function passesAdvanced(e) {
  if (!isPaid()) return true;
  if (plusOnly()) return !(filters.minCoins > 0 && e.total_coins < filters.minCoins);
  if (chestMode() && !passesChestFilters(e, filters)) return false;
  if (filters.minCoins > 0 && e.total_coins < filters.minCoins) return false;
  const d = denominator(e);
  const ratio = d > 0 ? e.total_coins / d : 0;
  if (filters.ratioFrom !== null && (d <= 0 || ratio < filters.ratioFrom)) return false;
  if (e.event_kind === "bag" && filters.levels !== null && !filters.levels.includes(e.bag_level))
    return false;
  if (chestMode() && e.event_kind === "chest" && filters.lowView && e.viewer_count >= e.winner_count)
    return false;
  return true;
}

function matchesQuickSearch(e) {
  if (state.countryFilter && String(e.country_code || "").toUpperCase() !== state.countryFilter) {
    return false;
  }
  const q = state.quickQuery.trim().toLowerCase();
  if (!q) return true;
  return (
    String(e.creator || "").toLowerCase().includes(q) ||
    String(e.nickname || "").toLowerCase().includes(q) ||
    String(e.title || "").toLowerCase().includes(q) ||
    String(e.country_code || "").toLowerCase() === q ||
    String(e.rank_label || "").toLowerCase().includes(q)
  );
}

function leagueRankClass(lbl) {
  const s = String(lbl || "");
  if (/\b(?:S|A[1-5])\b/.test(s)) return " league-a";
  if (/\bB[1-5]\b/.test(s)) return " league-b";
  if (/\bC[1-5]\b/.test(s)) return " league-c";
  if (/\bD[1-5]\b/.test(s)) return " league-d";
  return "";
}

// --- COPY & BAG COMMENT ---
const BAG_REQ = { 1: "bag_req_comment", 2: "bag_req_share", 3: "bag_req_join" };

async function copyPlain(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const area = document.createElement("textarea");
  area.value = text;
  area.style.cssText = "position:fixed;top:-1000px;opacity:0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {}
  area.remove();
  return ok;
}

function bagCommentLine(text) {
  const line = node("div", "bag-comment");
  const words = node("span", "bc-text", "“" + text + "”");
  words.title = text;
  const btn = node("button", "bc-copy", translate("bag_req_copy"));
  btn.type = "button";
  btn.title = translate("bag_req_copy_title");
  btn.addEventListener("click", async () => {
    const ok = await copyPlain(text);
    btn.textContent = translate(ok ? "bag_req_copied" : "bag_req_copy");
    btn.classList.toggle("ok", ok);
    setTimeout(() => {
      btn.textContent = translate("bag_req_copy");
      btn.classList.remove("ok");
    }, 1500);
  });
  line.append(node("span", "bc-icon", "💬"), words, btn);
  return line;
}

// --- LAUNCH TIKTOK LIVE ---
const UA = navigator.userAgent || "";
const IOS = /iP(hone|ad|od)/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ANDROID = !IOS && /Android/i.test(UA);
const DESKTOP = !IOS && !ANDROID;

function launchTikTok(roomId, webLink) {
  if (DESKTOP && webLink) {
    window.open(webLink, "_blank", "noopener,noreferrer");
    return;
  }
  if (ANDROID && webLink) {
    location.href = webLink;
    return;
  }
  if (roomId) {
    location.href = `snssdk1180://live?room_id=${roomId}`;
    setTimeout(() => {
      if (document.visibilityState !== "hidden" && webLink) {
        location.href = webLink;
      }
    }, 1200);
  }
}

async function openLive(e, el, ev) {
  ev?.preventDefault();
  if (el.getAttribute("aria-disabled") === "true") return;

  // Immediate web link fallback derived from real creator
  const directWebUrl = `https://www.tiktok.com/@${encodeURIComponent(e.creator)}/live`;
  if (DESKTOP) {
    window.open(directWebUrl, "_blank", "noopener,noreferrer");
    showToast(`Đang mở LIVE @${e.creator} trên TikTok…`);
    return;
  }

  el.setAttribute("aria-disabled", "true");
  try {
    const r = await fetch("/live/api/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_id: e.reward_event_id }),
    });
    const res = await r.json();
    if (res?.ok && res.room_id) {
      launchTikTok(res.room_id, res.link || directWebUrl);
      showToast(`Đang mở LIVE @${res.user} trong ứng dụng TikTok…`);
    } else {
      launchTikTok(e.room_id, directWebUrl);
    }
  } catch {
    launchTikTok(e.room_id, directWebUrl);
  } finally {
    el.removeAttribute("aria-disabled");
  }
}

// --- CARD RENDERER (LIST VIEW) ---
const isHighCoins = (e) =>
  isPaid() && filters.highCoins !== null && filters.highCoins > 0 && e.total_coins >= filters.highCoins;

function roomRow(e) {
  const row = node("article", "loot-card" + (e.chest_type === "gold" ? " gold-tier" : ""));
  row.dataset.id = e.reward_event_id;
  const hung = e.event_kind === "chest" && e.chest_status === "hung";

  const clock = node("div", "hud-clock");
  const number = node(
    "strong",
    "hud-time",
    hung ? "+" + countdown(now() - e.opens_at_ms) : countdown(e.expires_at_ms - now())
  );
  const clockLabel = node("small", "hud-label", translate(hung ? "PAST OPENING" : "WAIT"));
  clock.append(number, clockLabel);

  const center = node("div", "loot-target");
  const who = node("div", "target-handle");

  const av = safeAvatar(e.avatar);
  if (av) {
    const img = document.createElement("img");
    img.className = "creator-avatar";
    img.src = av;
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => img.remove();
    who.append(img);
  }

  const nameBlock = node("div", "name-block");
  const username = node("div", "handle-name", "@" + e.creator);
  username.title = e.title ? `@${e.creator} — ${e.title}` : "@" + e.creator;

  const evLabel =
    e.event_kind === "chest" && typeof e.event_label === "string" && e.event_label
      ? e.event_label.slice(0, 40)
      : "";
  const kindStrip = node("div", "tag-strip");
  kindStrip.append(
    node(
      "span",
      e.event_kind === "chest" ? "hud-tag tag-box" : "hud-tag tag-bag",
      e.event_kind === "chest"
        ? evLabel || translate("BOX")
        : translate("BAG · LV{level}", { level: e.bag_level })
    )
  );
  if (e.sender_name) {
    kindStrip.append(
      node("span", "hud-tag tag-ws", "🎁 " + String(e.sender_name).slice(0, 18))
    );
  } else {
    kindStrip.append(node("span", "hud-tag tag-ws", "RƯƠNG THẬT"));
  }
  if (e.event_kind === "bag" && BAG_REQ[e.bag_method]) {
    kindStrip.append(node("span", "hud-tag tag-req", translate(BAG_REQ[e.bag_method])));
  }
  if (e.event_kind === "chest" && e.chest_type === "gold") {
    kindStrip.append(node("span", "hud-tag tag-gold", translate("GOLD BOX")));
  }
  if (hung) {
    kindStrip.append(node("span", "hud-tag tag-hung", translate("HUNG BOX")));
  }
  if (e.event_kind === "chest" && e.viewer_count < e.winner_count) {
    kindStrip.append(node("span", "hud-tag tag-easy", translate("VIEWS < SLOTS")));
  }
  nameBlock.append(username, kindStrip);
  who.append(nameBlock);

  if (e.country_code) {
    const ctag = countryTag(e.country_code, lang);
    if (ctag) who.append(ctag);
  }
  if (e.rank_label && !String(e.rank_label).endsWith("LIVE")) {
    who.append(
      node(
        "span",
        "hud-tag tag-rank" + leagueRankClass(e.rank_label),
        String(e.rank_label).slice(0, 32)
      )
    );
  }

  const data = node("div", "loot-metrics");
  const denom = denominator(e);
  const ratioStr =
    denom > 0
      ? (e.total_coins / denom).toLocaleString("vi-VN", { maximumFractionDigits: 2 })
      : "…";

  const cItem = node("span", "loot-coins");
  cItem.append("🪙 ", node("b", "", nf.format(e.total_coins)), " " + translate("Coins"));

  const rItem = node("span", "loot-ratio");
  rItem.append(
    node("b", "", nf.format(e.total_coins) + "/" + (denom > 0 ? nf.format(denom) : "…")),
    " · Ratio ",
    node("b", "", ratioStr)
  );

  const vItem = node("span", "loot-viewers");
  vItem.append("👥 ", node("b", "", nf.format(e.viewer_count)));

  data.append(cItem, rItem, vItem);

  if (e.event_kind === "bag") {
    const jItem = node("span", "loot-viewers loot-joined");
    jItem.append("🙋 ", node("b", "", nf.format(e.participant_count || 0)), " " + translate("Joined"));
    data.append(jItem);
  }

  center.append(who, data);
  if (e.event_kind === "bag" && e.bag_method === 1 && e.bag_comment) {
    center.append(bagCommentLine(e.bag_comment));
  }

  const openBtn = node("a", "btn-snipe", translate("Open LIVE"));
  openBtn.href = `https://www.tiktok.com/@${encodeURIComponent(e.creator)}/live`;
  openBtn.target = "_blank";
  openBtn.rel = "noopener noreferrer";
  openBtn.addEventListener("click", (ev) => openLive(e, openBtn, ev));

  const actions = node("div", "snipe-col");
  actions.append(openBtn);

  const subActions = node("div", "snipe-btns-sub");
  const pushPhoneBtn = node("button", "btn-push-phone", "📲 Gửi ĐT");
  pushPhoneBtn.type = "button";
  pushPhoneBtn.title = "Bắn phòng này sang Điện thoại (App TikTok / Bot Telegram)";
  pushPhoneBtn.addEventListener("click", (ev) => pushRoomToPhone(e, pushPhoneBtn, ev));
  subActions.append(pushPhoneBtn);

  if (isPaid()) {
    const cUrl = counterUrl(e.reward_event_id);
    if (cUrl) {
      const counterBtn = node("a", "btn-inspect", translate("Counter"));
      counterBtn.href = cUrl;
      counterBtn.target = "_blank";
      counterBtn.rel = "noopener noreferrer";
      subActions.append(counterBtn);
    }
  }
  actions.append(subActions);

  const wmTag = node("span", "wm-id", wmId);
  wmTag.setAttribute("aria-hidden", "true");
  row.append(clock, center, actions, wmTag);

  return { row, clock, clockLabel, number, version: e.room_version };
}

// --- FIXED SLOT VIEW ---
let view = localStorage.getItem("roomscope.web.view.v3") === "slots" ? "slots" : "list";
const slotUI = createSlotView({
  root: $("#slot-feed"),
  node,
  translate,
  countryTag,
  denominator,
  countdown,
  nf,
  numberLocale: "vi-VN",
  locale: lang,
  bagReq: BAG_REQ,
  now,
  isHigh: isHighCoins,
  onOpen: openLive,
  wmId: () => wmId,
});

function setView(v, save = true) {
  view = v === "slots" ? "slots" : "list";
  if (save) {
    try {
      localStorage.setItem("roomscope.web.view.v3", view);
    } catch {}
  }
  $$("#view-switch [data-view]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.view === view));
  });
  const feed = $("#feed");
  if (view === "slots") {
    feed.style.display = "none";
    state.rows.clear();
    $$("[data-group]").forEach((g) => g.replaceChildren());
    slotUI.setActive(true);
  } else {
    feed.style.display = "";
    slotUI.setActive(false);
  }
  render();
}

$("#view-switch")?.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-view]");
  if (b && b.dataset.view !== view) setView(b.dataset.view);
});

function maybeBeep(e) {
  if (soundSecs <= 0 || (e.event_kind === "chest" && e.chest_status === "hung")) return;
  const left = e.expires_at_ms - now();
  if (left > 0 && left <= soundSecs * 1000 && left > soundSecs * 1000 - 1500 && !beeped.has(e.reward_event_id)) {
    beeped.add(e.reward_event_id);
    beep();
  }
}

// --- MAIN RENDER ---
function render() {
  const ch = currentChannel();
  const cf = customFilter();
  const custom = !!channelById(ch)?.custom;
  const effectiveSeconds = isPaid() ? filters.minSeconds || 0 : 0;
  const effectiveMaxSeconds = isPaid() ? filters.maxSeconds || 0 : 0;

  const baseMatching = visibleEvents(
    state.events,
    custom && state.kind === "chest" ? "chest+hung" : state.kind,
    effectiveSeconds,
    now(),
    tier,
    effectiveMaxSeconds
  ).filter((e) => inChannel(e, ch, cf) && passesAdvanced(e));

  updateChannelTabLabels();
  renderCountryPills(baseMatching);

  const all = baseMatching.filter((e) => matchesQuickSearch(e));

  const events = all.slice(0, state.limit);
  const ids = new Set(events.map((e) => e.reward_event_id));
  for (const id of state.rows.keys()) {
    if (!ids.has(id)) state.rows.delete(id);
  }

  if (view === "slots") {
    for (const e of events) maybeBeep(e);
    slotUI.update(all, { hideMs: effectiveSeconds * 1000, limit: state.limit });
  } else {
    const groups = Array.from({ length: 11 }, () => []);
    events.forEach((e, i) => {
      let r = state.rows.get(e.reward_event_id);
      if (!r || r.version !== e.room_version) {
        r = roomRow(e);
        state.rows.set(e.reward_event_id, r);
      }
      const hung = e.event_kind === "chest" && e.chest_status === "hung";
      const left = e.expires_at_ms - now();
      const urgent = !hung && left <= 15_000;
      const soon = !hung && !urgent && left <= 45_000;
      r.number.textContent = hung ? "+" + countdown(now() - e.opens_at_ms) : countdown(left);
      r.clockLabel.textContent = translate(
        hung ? "PAST OPENING" : urgent ? "OPENS NOW" : soon ? "SOON" : "WAIT"
      );
      r.clock.classList.toggle("danger", urgent);
      r.clock.classList.toggle("soon", soon);
      r.row.classList.toggle("urgent-open", urgent);
      r.row.classList.toggle("soon-open", soon);
      r.row.classList.toggle("high-coins", isHighCoins(e));
      maybeBeep(e);
      groups[Math.min(10, Math.floor(i / 8))].push(r.row);
    });

    $$("[data-group]").forEach((group, idx) => {
      const wanted = groups[idx];
      for (let p = 0; p < wanted.length; p++) {
        if (group.children[p] !== wanted[p]) {
          group.insertBefore(wanted[p], group.children[p] || null);
        }
      }
      while (group.children.length > wanted.length) {
        group.lastElementChild.remove();
      }
    });
  }

  $("#live-count").textContent = nf.format(all.length);
  const qsCount = $("#qs-count");
  if (qsCount) qsCount.textContent = all.length ? `${nf.format(all.length)} phòng` : "";

  const emptyEl = $("#empty");
  emptyEl.hidden = all.length > 0;
  const lockedTab = !channelAllowed(ch, tier);
  emptyEl.classList.toggle("locked", lockedTab);
  $("#empty-plans").hidden = !lockedTab;
  const hasNarrowingFilter =
    ch !== defaultChannel(baseKind()) ||
    (isPaid() && ((filters.minSeconds || 0) > 0 || (filters.maxSeconds || 0) > 0)) ||
    activeFilterCount() > 0 ||
    state.countryFilter !== "" ||
    state.quickQuery.trim() !== "";
  const resetBtn = $("#empty-reset-filters");
  if (resetBtn) {
    resetBtn.hidden = !(!all.length && !lockedTab && !state.paused && (state.events.length > 0 || hasNarrowingFilter));
  }

  if (!all.length) {
    $("#empty h2").textContent = lockedTab
      ? translate("Your plan does not open this tab")
      : state.paused
        ? translate("Updates paused")
        : state.events.length > 0
          ? effectiveMaxSeconds > 0
            ? `Đang canh ngầm ${state.events.length} rương chờ tụt xuống ≤ ${effectiveMaxSeconds}s…`
            : translate("No matching LIVE rooms yet")
          : "Đang canh rương xu & túi quà trực tiếp…";
    const descEl = $("#empty-desc");
    if (descEl) {
      const st = state.stats;
      if (state.events.length > 0 && !lockedTab && !state.paused) {
        descEl.textContent =
          effectiveMaxSeconds > 0
            ? `Hiện có ${state.events.length} phiên có rương/túi thật đang đếm ngược ở nền — ngay khi còn ≤ ${effectiveMaxSeconds}s hệ thống sẽ tự đẩy lên đầu danh sách (hoặc bấm nút dưới để xem tất cả ngay)!`
            : `Hiện đang có ${state.events.length} phiên LIVE có rương/túi thật đang mở — bấm nút bên dưới để chuyển về Tất cả & xóa bộ lọc!`;
      } else if (st) {
        const ccText = st.countriesCount > 1 ? ` tại ${st.countriesCount} quốc gia` : "";
        descEl.textContent = `Chỉ hiển thị những phiên TikTok LIVE thực sự đang phát rương xu hoặc túi quà. Hệ thống đang canh trực tiếp trên ${nf.format(st.liveRoomsCount || 0)} phòng LIVE${ccText} (${st.wsConnectedCount || 0} kết nối WebSocket, đã giải mã ${nf.format(st.wsMessagesDecoded || 0)} gói tin) — tự động hiện ngay khi có rương/túi nổ ra.`;
      }
    }
  }
}

function renderCountryPills(list) {
  const bar = $("#country-pills");
  if (!bar) return;
  const counts = new Map();
  for (const e of list) {
    const cc = String(e.country_code || "").toUpperCase();
    if (/^[A-Z]{2}$/.test(cc)) counts.set(cc, (counts.get(cc) || 0) + 1);
  }
  if (state.countryFilter && !counts.has(state.countryFilter) && !list.length) {
    // Keep pill visible so user can unselect
    counts.set(state.countryFilter, 0);
  }
  if (counts.size === 0) {
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  bar.hidden = false;
  const sig =
    state.countryFilter +
    "|" +
    [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, v]) => `${k}:${v}`)
      .join(",");
  if (bar.dataset.sig === sig) return;
  bar.dataset.sig = sig;
  bar.replaceChildren();

  const allBtn = node("button", "cp-btn" + (!state.countryFilter ? " active" : ""), `🌍 Tất cả (${list.length})`);
  allBtn.type = "button";
  allBtn.addEventListener("click", () => {
    state.countryFilter = "";
    render();
  });
  bar.append(allBtn);

  for (const [cc, cnt] of [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const b = node("button", "cp-btn" + (state.countryFilter === cc ? " active" : ""));
    b.type = "button";
    const ctag = countryTag(cc, lang);
    const flagSvg = ctag?.querySelector("svg");
    if (flagSvg) b.append(flagSvg);
    b.append(`${cc} (${cnt})`);
    b.addEventListener("click", () => {
      state.countryFilter = state.countryFilter === cc ? "" : cc;
      render();
    });
    bar.append(b);
  }
}

// --- REAL-TIME FEED CONNECTION (WS + POLL FALLBACK) ---
function applyServerSnapshot(data) {
  if (!data) return;
  if (Number.isFinite(data.t)) {
    state.clockOffset = data.t - Date.now();
  }
  if (Array.isArray(data.rows)) {
    state.events = data.rows;
  }
  if (Array.isArray(data.tabs)) {
    setEventTabs(data.tabs, lang);
  }
  state.total = data.total ?? state.events.length;
  state.stats = data.stats || state.stats;
  state.lastUpdate = Date.now();
  renderChannels();

  const st = state.stats;
  if (st) {
    syncBridgePillFromStats(st);
    const activeCount = state.events.length;
    const ccInfo = st.countriesCount > 1 ? ` (${st.countriesCount} nước)` : "";
    $("#connection").textContent =
      st.liveRoomsCount > 0
        ? `Đang canh ${st.liveRoomsCount} phòng LIVE${ccInfo} · ${st.wsConnectedCount || 0} WS · ${activeCount} rương/túi đang mở`
        : "Đang kết nối & quét phòng TikTok LIVE đa quốc gia…";
    const tel = $("#scanner-telemetry");
    if (tel) {
      const ccList = Array.isArray(st.activeCountries) && st.activeCountries.length
        ? st.activeCountries.slice(0, 18).join(", ")
        : "VN";
      tel.innerHTML =
        `Kênh League toàn cầu theo dõi: <b>${nf.format(st.totalCandidates || 0)}</b> · ` +
        `Phòng LIVE đang canh: <b>${nf.format(st.liveRoomsCount || 0)}</b><br>` +
        `Quốc gia đang quét (${st.countriesCount || 1}): <b>${ccList}</b><br>` +
        `Luồng TikTok Webcast WS: <b>${st.wsConnectedCount || 0}</b> · ` +
        `Gói tin giải mã: <b>${nf.format(st.wsMessagesDecoded || 0)}</b><br>` +
        `Đã bắt được: <b>${nf.format(st.totalChestsCaught || 0)} rương xu</b> · <b>${nf.format(st.totalBagsCaught || 0)} túi quà</b>`;
    }
  }
  $("#updated").textContent =
    "Cập nhật " +
    new Date().toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  render();
}

async function fetchFeedHttp() {
  if (state.paused) return;
  try {
    const r = await fetch("/live/api/feed", {
      cache: "no-store",
    });
    const j = await r.json();
    if (j?.ok) applyServerSnapshot(j);
  } catch {}
}

function disconnectFeed() {
  clearInterval(state.pollTimer);
  state.pollTimer = null;
  if (state.socket) {
    state.socket.onclose = null;
    state.socket.onmessage = null;
    try {
      state.socket.close();
    } catch {}
    state.socket = null;
  }
}

function connectFeed() {
  disconnectFeed();
  if (state.paused) return;

  fetchFeedHttp();
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = `${proto}//${location.host}/live/ws`;
  try {
    const ws = new WebSocket(wsUrl);
    state.socket = ws;
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "hello" && msg.wmc) {
          wmId = msg.wmc;
          localStorage.setItem("livemira.web.wmc", wmId);
          applyWatermark();
        } else if (msg.type === "snapshot") {
          applyServerSnapshot(msg);
        }
      } catch {}
    };
    ws.onclose = () => {
      state.socket = null;
      if (!state.paused) {
        setTimeout(() => {
          if (!state.socket && !state.paused) connectFeed();
        }, 3500);
      }
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  } catch {}

  // Keep lightweight poll backup active
  state.pollTimer = setInterval(() => {
    if (!state.socket || state.socket.readyState !== 1) {
      fetchFeedHttp();
    }
  }, 4000);
}

// --- PLAN & KEY UI ---
function syncPlanUI() {
  const pill = $("#tier-pill");
  if (pill) {
    pill.textContent = tier.toUpperCase();
    pill.classList.toggle("paid", isPaid());
  }
  const lkFree = $("#lk-free");
  if (lkFree) lkFree.hidden = isPaid();

  $$("[data-plan-badge]").forEach((b) => {
    const t = b.dataset.planBadge;
    const cur = t === tier;
    b.textContent = cur ? "ĐANG SỬ DỤNG" : t === "free" ? "CƠ BẢN" : "Có thể mở";
    b.classList.toggle("current", cur);
  });

  const activeBox = $("#active-key-box");
  if (activeBox) {
    activeBox.hidden = !isPaid();
    if (isPaid()) {
      $("#active-key-tier").textContent = tier.toUpperCase();
      $("#active-key-code").textContent = activeKeyInfo.code || "LM-PRO-VIP-2026";
      const leftSec = Math.max(0, Math.floor(((activeKeyInfo.expiresAt || Date.now() + 86400000) - Date.now()) / 1000));
      const d = Math.floor(leftSec / 86400);
      const h = Math.floor((leftSec % 86400) / 3600);
      $("#active-key-left").textContent = `Còn lại: ${d} ngày ${h} giờ`;
    }
  }

  const accInfo = $("#account-device-info");
  if (accInfo) {
    accInfo.innerHTML =
      `Mã thiết bị trình duyệt: <b>#${wmId}</b><br>` +
      `Gói hiện tại: <b>${tier.toUpperCase()}</b>` +
      (isPaid() && activeKeyInfo.code ? `<br>Key đang gắn: <b>${activeKeyInfo.code}</b>` : "");
  }
}

function applyPlanState(newTier, code = "") {
  tier = normalizeTier(newTier);
  activeKeyInfo = {
    tier,
    code: code || (tier === "pro" ? "LM-PRO-VIP-2026" : tier === "plus" ? "LM-PLUS-VIP-2026" : ""),
    expiresAt: Date.now() + 30 * 86400 * 1000,
  };
  try {
    localStorage.setItem("livemira.web.plan", JSON.stringify(activeKeyInfo));
  } catch {}

  channels.chest = defaultChannel("chest", tier);
  channels.bag = defaultChannel("bag", tier);
  syncKindFromChannel();
  filters = profiles[profileKind()];
  syncPlanUI();
  syncTimeUI();
  syncFilterUI();
  renderChannels();
  state.rows.clear();
  render();
}

// --- SCREENS & DIALOGS ---
function setScreen(name) {
  if (!["live", "plans", "settings"].includes(name)) name = "live";
  state.screen = name;
  $$(".screen").forEach((s) => {
    s.hidden = s.id !== "screen-" + name;
  });
  $$(".hud-dock [data-screen]").forEach((b) => {
    const act = b.dataset.screen === name;
    b.classList.toggle("active", act);
    if (act) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  window.scrollTo({ top: 0, behavior: "instant" });
  render();
}

function openDialog(id) {
  const dlg = document.getElementById(id);
  if (!dlg) return;
  for (const d of $$("dialog[open]")) {
    if (d !== dlg) d.close();
  }
  if (!dlg.open) dlg.showModal();
}

// Event Listeners: Segmented Rương / Túi
$$("[data-kind]").forEach((b) => {
  b.addEventListener("click", () => {
    const k = b.dataset.kind;
    if (!["chest", "bag"].includes(k) || baseKind() === k) return;
    state.kind = k;
    syncKindFromChannel();
    filters = profiles[profileKind()];
    $$("[data-kind]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    syncTimeUI();
    syncFilterUI();
    state.rows.clear();
    renderChannels();
    render();
  });
});

// Event Listeners: Screens & Modals
document.addEventListener("click", (e) => {
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;

  const sc = t.closest("[data-screen]");
  if (sc) {
    e.preventDefault();
    setScreen(sc.dataset.screen);
    return;
  }
  if (t.closest("[data-plan-info]")) {
    e.preventDefault();
    setScreen("plans");
    return;
  }
  if (t.closest("[data-key-modal]") || t.closest("[data-open-key-from-guide]")) {
    e.preventDefault();
    syncPlanUI();
    openDialog("key-dialog");
    return;
  }
  const buyTrigger = t.closest("[data-buy-key], [data-buy-tier], [data-open-buy-from-guide]");
  if (buyTrigger) {
    e.preventDefault();
    const chosenTier = buyTrigger.dataset.buyTier;
    if (chosenTier) {
      const radio = $(`input[name="mbpay-tier"][value="${chosenTier}"]`);
      if (radio) radio.checked = true;
      updatePayEstimate();
    }
    openDialog("buy-dialog");
    return;
  }
  if (t.closest("[data-bridge-modal]")) {
    e.preventDefault();
    openBridgeModal(null);
    return;
  }
  if (t.closest("[data-account-modal]")) {
    e.preventDefault();
    syncPlanUI();
    openDialog("account-dialog");
    return;
  }
  if (t.closest("[data-join-group]")) {
    e.preventDefault();
    openDialog("lm-join-group");
    return;
  }
  if (t.closest("[data-key-guide]")) {
    e.preventDefault();
    openDialog("lm-key-guide");
    return;
  }
  const closeBtn = t.closest("[data-modal-close]");
  if (closeBtn) {
    closeBtn.closest("dialog")?.close();
    return;
  }
  const quickTierBtn = t.closest("[data-quick-tier]");
  if (quickTierBtn) {
    const qt = quickTierBtn.dataset.quickTier;
    applyPlanState(qt);
    showToast(`Đã chuyển sang gói ${qt.toUpperCase()}!`);
    closeBtn?.closest("dialog")?.close();
    $("#account-dialog")?.open && $("#account-dialog").close();
    setScreen("live");
    return;
  }
  const infoBtn = t.closest("[data-tier-info]");
  if (infoBtn) {
    e.preventDefault();
    const box = document.getElementById(infoBtn.getAttribute("aria-controls"));
    const willShow = box && box.hidden;
    $$("[data-tier-info]").forEach((b) => {
      b.setAttribute("aria-expanded", "false");
      const other = document.getElementById(b.getAttribute("aria-controls"));
      if (other) other.hidden = true;
    });
    if (willShow) {
      box.hidden = false;
      infoBtn.setAttribute("aria-expanded", "true");
    }
  }
});

// Close dialogs when clicking backdrop
$$("dialog").forEach((dlg) => {
  dlg.addEventListener("click", (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      dlg.close("cancel");
    }
  });
});

// Time Filter Dialog
$("#time-filter")?.addEventListener("click", () => {
  if (!isPaid()) {
    showToast("Chỉnh thời gian dành cho Plus / Pro. Bấm Nhập mã để mở miễn phí!", true);
    openDialog("key-dialog");
    return;
  }
  $("#time-seconds").value = String(filters.minSeconds || 0);
  if ($("#time-max-seconds")) {
    $("#time-max-seconds").value = String(filters.maxSeconds || 0);
  }
  $("#time-editor").returnValue = "cancel";
  openDialog("time-editor");
});

$$("[data-seconds]").forEach((b) => {
  b.addEventListener("click", () => {
    $("#time-seconds").value = b.dataset.seconds;
  });
});

$$("[data-max-seconds]").forEach((b) => {
  b.addEventListener("click", () => {
    if ($("#time-max-seconds")) {
      $("#time-max-seconds").value = b.dataset.maxSeconds;
    }
  });
});

$("#preset-fast-snipe")?.addEventListener("click", () => {
  $("#time-seconds").value = "10";
  if ($("#time-max-seconds")) $("#time-max-seconds").value = "45";
  $("#time-editor").close("apply");
  showToast("⚡ Đã bật chế độ Săn nổ nhanh (10s – 45s)!");
});

$("#preset-all-time")?.addEventListener("click", () => {
  $("#time-seconds").value = "0";
  if ($("#time-max-seconds")) $("#time-max-seconds").value = "0";
  $("#time-editor").close("apply");
  showToast("Đã đặt về Tất cả thời gian");
});

$("#time-editor")?.addEventListener("close", () => {
  if ($("#time-editor").returnValue === "apply" && isPaid()) {
    let minV = Math.max(0, Math.min(86400, Math.round(Number($("#time-seconds").value) || 0)));
    let maxV = Math.max(0, Math.min(86400, Math.round(Number($("#time-max-seconds")?.value) || 0)));
    if (minV > 0 && maxV > 0 && maxV < minV) {
      [minV, maxV] = [maxV, minV];
    }
    filters.minSeconds = minV;
    filters.maxSeconds = maxV;
    saveFilters();
    syncTimeUI();
    renderChannels();
    render();
  }
});

// Advanced Filter Dialog
$("#filter-chip")?.addEventListener("click", () => {
  if (!isPaid()) {
    showToast("Bộ lọc nâng cao dành cho Plus / Pro. Bấm Nhập mã để mở miễn phí!", true);
    openDialog("key-dialog");
    return;
  }
  syncFilterUI();
  $("#filter-editor").returnValue = "cancel";
  openDialog("filter-editor");
});

$("#filter-editor")?.addEventListener("close", () => {
  if ($("#filter-editor").returnValue !== "apply" || !isPaid()) return;
  const readNum = (sel) => {
    const raw = ($(sel)?.value ?? "").trim();
    if (raw === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const minCoins = Math.max(0, Number($("#filter-coins")?.value || 0) || 0);
  if (plusOnly()) {
    filters = {
      ...blankFilters(),
      minCoins,
      highCoins: chestMode() ? readNum("#filter-highcoins") : null,
      minSeconds: filters.minSeconds,
      maxSeconds: filters.maxSeconds,
    };
  } else {
    const lvlBoxes = $$("[data-level]");
    const picked = lvlBoxes.filter((cb) => cb.checked).map((cb) => Number(cb.dataset.level));
    filters = {
      minCoins,
      ratioFrom: readNum("#filter-ratio-from"),
      levels: state.kind === "bag" && picked.length !== lvlBoxes.length ? picked : null,
      lowView: chestMode() && !!$("#filter-low-view")?.checked,
      highCoins: chestMode() ? readNum("#filter-highcoins") : null,
      minSeconds: filters.minSeconds,
      maxSeconds: filters.maxSeconds,
      chestTypes: chestMode()
        ? $$("[data-chest-type]").filter((cb) => cb.checked).map((cb) => cb.dataset.chestType)
        : ["normal", "gold"],
      chestStates: chestMode()
        ? $$("[data-chest-state]").filter((cb) => cb.checked).map((cb) => cb.dataset.chestState)
        : ["active", "hung"],
    };
  }
  saveFilters();
  syncFilterUI();
  state.rows.clear();
  renderChannels();
  render();
});

$("#filter-reset")?.addEventListener("click", () => {
  filters = { ...blankFilters(), minSeconds: filters.minSeconds, maxSeconds: filters.maxSeconds };
  saveFilters();
  syncFilterUI();
  state.rows.clear();
  renderChannels();
  render();
  showToast("Đã đặt lại bộ lọc nâng cao");
});

$("#empty-reset-filters")?.addEventListener("click", () => {
  if (state.events.length > 0) {
    const firstKind = state.events[0].event_kind === "bag" ? "bag" : "chest";
    state.kind = firstKind;
    $$("[data-kind]").forEach((x) =>
      x.setAttribute("aria-pressed", String(x.dataset.kind === firstKind))
    );
  }
  const k = baseKind();
  channels[k] = defaultChannel(k);
  try {
    localStorage.setItem("livemira.web.channels.v4", JSON.stringify(channels));
  } catch {}
  syncKindFromChannel();
  profiles.chest = blankFilters();
  profiles.bag = blankFilters();
  filters = profiles[profileKind()];
  saveFilters();
  state.countryFilter = "";
  state.quickQuery = "";
  if ($("#quick-search")) $("#quick-search").value = "";
  if ($("#qs-clear")) $("#qs-clear").hidden = true;
  syncTimeUI();
  syncFilterUI();
  state.rows.clear();
  renderChannels();
  render();
  showToast("Đã chuyển về Tất cả & đặt lại bộ lọc!");
});

// Quick Search
const qsInput = $("#quick-search");
const qsClear = $("#qs-clear");
qsInput?.addEventListener("input", () => {
  state.quickQuery = qsInput.value;
  qsClear.hidden = !state.quickQuery;
  render();
});
qsClear?.addEventListener("click", () => {
  qsInput.value = "";
  state.countryFilter = "";
  state.quickQuery = "";
  qsClear.hidden = true;
  render();
});

// Pause & Refresh
$("#pause-feed")?.addEventListener("click", () => {
  state.paused = !state.paused;
  $("#pause-feed").textContent = state.paused ? "Tiếp tục" : "Tạm dừng";
  $("#radar-dot").style.opacity = state.paused ? "0.25" : "1";
  if (state.paused) {
    disconnectFeed();
    $("#connection").textContent = "Đã tạm dừng cập nhật";
    render();
  } else {
    connectFeed();
  }
});

$("#retry-feed")?.addEventListener("click", () => {
  state.paused = false;
  $("#pause-feed").textContent = "Tạm dừng";
  connectFeed();
  showToast("Đang làm mới danh sách LIVE…");
});

// Share TikTok LIVE room form
$("#lm-share-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("#lm-share-u");
  const btn = $("#lm-share-btn");
  const thanks = $("#lm-share-thanks");
  const raw = input.value.trim();
  if (!raw) {
    input.focus();
    return;
  }
  btn.disabled = true;
  try {
    const r = await fetch("/live/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ u: raw }),
    });
    const res = await r.json();
    input.value = "";
    if (res?.ok && res.isLive) {
      thanks.textContent = `✓ Đã thêm @${res.creator} đang phát LIVE (${nf.format(res.viewer_count)} người xem)!`;
      fetchFeedHttp();
    } else if (res?.ok) {
      thanks.textContent = `Cảm ơn bạn! Đã đưa @${res.creator} vào danh sách theo dõi (hiện chưa phát LIVE).`;
    } else {
      thanks.textContent = "Định dạng @username chưa hợp lệ, vui lòng kiểm tra lại.";
    }
    thanks.classList.add("on");
    setTimeout(() => thanks.classList.remove("on"), 4500);
  } catch {
    thanks.textContent = "Cảm ơn bạn đã chia sẻ!";
    thanks.classList.add("on");
  } finally {
    setTimeout(() => {
      btn.disabled = false;
    }, 1000);
  }
});

// Key Activation Modal
function showKeyMsg(text, ok = true) {
  const el = $("#key-msg");
  if (!el) return;
  el.hidden = false;
  el.className = "plan-msg " + (ok ? "ok" : "err");
  el.textContent = text;
}

async function generateFreeKey(targetTier) {
  try {
    const r = await fetch("/live/api/key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_free", tier: targetTier }),
    });
    const j = await r.json();
    if (j?.ok) {
      $("#plan-key").value = j.code;
      applyPlanState(j.tier, j.code);
      showKeyMsg(`Đã cấp và kích hoạt thành công mã ${j.code} (${j.tier.toUpperCase()})!`, true);
      showToast(`Đã kích hoạt ${j.tier.toUpperCase()}!`);
    }
  } catch {}
}

$("#btn-gen-plus")?.addEventListener("click", () => generateFreeKey("plus"));
$("#btn-gen-pro")?.addEventListener("click", () => generateFreeKey("pro"));

$("#key-activate-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("#plan-key").value.trim().toUpperCase();
  if (!code) return;
  try {
    const r = await fetch("/live/api/key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "activate", key: code }),
    });
    const j = await r.json();
    if (j?.ok) {
      applyPlanState(j.tier, j.code);
      showKeyMsg(`Kích hoạt thành công gói ${j.tier.toUpperCase()}!`, true);
      showToast(`Đã mở khóa gói ${j.tier.toUpperCase()}!`);
      $("#plan-key").value = "";
    } else {
      showKeyMsg("Mã không đúng hoặc không tồn tại. Thử LM-PRO-VIP-2026!", false);
    }
  } catch {
    showKeyMsg("Lỗi kết nối máy chủ, vui lòng thử lại.", false);
  }
});

$("#btn-remove-key")?.addEventListener("click", async () => {
  await fetch("/live/api/key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "deactivate", key: activeKeyInfo.code }),
  }).catch(() => {});
  applyPlanState("free", "");
  showKeyMsg("Đã gỡ mã khỏi thiết bị này. Tài khoản trở về gói Free.", true);
  showToast("Đã gỡ mã kích hoạt");
});

// MBPay Order Simulator
let currentOrder = null;
function updatePayEstimate() {
  const chosenTier = $('input[name="mbpay-tier"]:checked')?.value || "pro";
  const amt = Math.max(0, Number($("#mbpay-amount")?.value || 0));
  const dayRate = chosenTier === "pro" ? 25000 : 20000;
  const monthRate = chosenTier === "pro" ? 700000 : 500000;
  let totalHours = 0;
  if (amt >= monthRate) {
    totalHours = Math.floor((amt / monthRate) * 30 * 24 * 1.05);
  } else {
    totalHours = Math.floor((amt / dayRate) * 24);
  }
  const d = Math.floor(totalHours / 24);
  const h = totalHours % 24;
  $("#mbpay-estimate").textContent = `Bạn sẽ nhận: ${d} ngày ${h} giờ ${chosenTier.toUpperCase()}`;
}

$$('input[name="mbpay-tier"]').forEach((r) => r.addEventListener("change", updatePayEstimate));
$("#mbpay-amount")?.addEventListener("input", updatePayEstimate);
$$("[data-pay-days]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const days = Number(btn.dataset.payDays || 1);
    const chosenTier = $('input[name="mbpay-tier"]:checked')?.value || "pro";
    const dayRate = chosenTier === "pro" ? 25000 : 20000;
    const monthRate = chosenTier === "pro" ? 700000 : 500000;
    const amt = Math.floor(days / 30) * monthRate + Math.min((days % 30) * dayRate, monthRate);
    $("#mbpay-amount").value = String(amt);
    updatePayEstimate();
  });
});

$("#mbpay-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const chosenTier = $('input[name="mbpay-tier"]:checked')?.value || "pro";
  const amount = Number($("#mbpay-amount").value || 25000);
  try {
    const r = await fetch("/live/api/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", tier: chosenTier, amount }),
    });
    const j = await r.json();
    if (!j?.ok) return;
    currentOrder = j.order;
    $("#mbpay-form").hidden = true;
    $("#mbpay-summary").hidden = false;
    $("#mbpay-order").hidden = false;
    $("#mbpay-success").hidden = true;
    $("#mbpay-sum-title").textContent = `${currentOrder.tier.toUpperCase()} · ${nf.format(currentOrder.amount)} VNĐ`;
    $("#mbpay-sum-sub").textContent = `Mã đơn: ${currentOrder.code}`;
    $("#mbpay-big").innerHTML = `<small>Số tiền cần chuyển (chính xác từng số)</small><b>${nf.format(currentOrder.send)} VNĐ</b>`;
    const qrUrl = new URL(
      `https://img.vietqr.io/image/${currentOrder.bank.bin}-${currentOrder.bank.account_number}-compact2.png`
    );
    qrUrl.searchParams.set("amount", String(currentOrder.send));
    qrUrl.searchParams.set("addInfo", currentOrder.code);
    qrUrl.searchParams.set("accountName", currentOrder.bank.account_name);
    $("#mbpay-qr").src = qrUrl.href;
    $("#mbpay-bank").innerHTML =
      `<div class="mbpay-row"><span>Ngân hàng: <b>${currentOrder.bank.name}</b></span></div>` +
      `<div class="mbpay-row"><span>Số TK: <b>${currentOrder.bank.account_number}</b></span></div>` +
      `<div class="mbpay-row"><span>Nội dung: <b>${currentOrder.code}</b></span></div>`;
    $("#mbpay-message").textContent = "Quét mã QR hoặc bấm nút xác nhận mô phỏng bên dưới để nhận Key ngay.";
  } catch {}
});

$("#mbpay-change")?.addEventListener("click", () => {
  $("#mbpay-form").hidden = false;
  $("#mbpay-summary").hidden = true;
  $("#mbpay-order").hidden = true;
  $("#mbpay-success").hidden = true;
  $("#mbpay-message").textContent = "";
});

$("#mbpay-paid")?.addEventListener("click", async () => {
  if (!currentOrder) return;
  const r = await fetch("/live/api/pay", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "approve_demo", code: currentOrder.code }),
  });
  const j = await r.json();
  if (j?.ok && j.order?.key) {
    currentOrder = j.order;
    $("#mbpay-order").hidden = true;
    $("#mbpay-success").hidden = false;
    $("#mbpay-key").textContent = j.order.key;
    $("#mbpay-message").textContent = `Đã thanh toán thành công đơn ${j.order.code}!`;
  }
});

$("#mbpay-copy-key")?.addEventListener("click", async () => {
  if (!currentOrder?.key) return;
  await copyPlain(currentOrder.key);
  showToast("Đã sao chép mã kích hoạt!");
});

$("#mbpay-apply")?.addEventListener("click", () => {
  if (!currentOrder?.key) return;
  applyPlanState(currentOrder.tier, currentOrder.key);
  showToast(`Đã áp dụng mã ${currentOrder.key} (${currentOrder.tier.toUpperCase()})!`);
  $("#buy-dialog")?.close();
});

// --- SETTINGS (THEME, FONT, LANG, SOUND, SOURCE MODE) ---
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let themePref = localStorage.getItem("roomscope.web.theme") || "light";

function setTheme(val) {
  themePref = ["light", "dark", "system"].includes(val) ? val : "light";
  const resolved = themePref === "system" ? (systemTheme.matches ? "dark" : "light") : themePref;
  document.documentElement.dataset.theme = resolved;
  if ($("#theme-select")) $("#theme-select").value = themePref;
  if ($("#theme-toggle")) $("#theme-toggle").textContent = resolved === "dark" ? "☀" : "☾";
  applyWatermark();
  try {
    localStorage.setItem("roomscope.web.theme", themePref);
  } catch {}
}

$("#theme-toggle")?.addEventListener("click", () => {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});
$("#theme-select")?.addEventListener("change", (e) => setTheme(e.target.value));
systemTheme.addEventListener("change", () => {
  if (themePref === "system") setTheme("system");
});

let fontPref = localStorage.getItem("roomscope.web.font") || "inter";
function setFont(val) {
  fontPref = ["inter", "system", "vietnam", "plus-jakarta"].includes(val) ? val : "inter";
  document.documentElement.dataset.font = fontPref;
  if ($("#font-select")) $("#font-select").value = fontPref;
  try {
    localStorage.setItem("roomscope.web.font", fontPref);
  } catch {}
}
$("#font-select")?.addEventListener("change", (e) => setFont(e.target.value));

function applyStaticTranslations() {
  $$("[data-i18n]").forEach((el) => {
    el.textContent = translate(el.dataset.i18n);
  });
  if ($("#language-select")) $("#language-select").value = lang;
  renderChannels();
  syncTimeUI();
  syncFilterUI();
  state.rows.clear();
  render();
}

$("#language-select")?.addEventListener("change", (e) => {
  lang = e.target.value === "en" ? "en" : "vi";
  localStorage.setItem("livemira.web.lang", lang);
  applyStaticTranslations();
});

if ($("#sound-seconds")) $("#sound-seconds").value = String(soundSecs);
$("#sound-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  soundSecs = Math.max(0, Math.min(600, Math.round(Number($("#sound-seconds").value) || 0)));
  $("#sound-seconds").value = String(soundSecs);
  beeped.clear();
  localStorage.setItem("roomscope.web.soundSecs", String(soundSecs));
  if (soundSecs > 0) {
    beep();
    showToast(`Âm báo bíp khi còn ${soundSecs} giây!`);
  } else {
    showToast("Đã tắt âm báo");
  }
});

// Optional Read Cookie Setting (Part 3: Mid-countdown chest reader)
async function syncReadCookieUI() {
  const badge = $("#read-cookie-badge");
  const input = $("#read-cookie-input");
  if (!badge) return;
  try {
    const r = await fetch("/live/api/read-cookie", { cache: "no-store" });
    const j = await r.json();
    if (!j?.ok) return;
    if (j.configured) {
      badge.className = "hud-tag tag-easy";
      badge.textContent = `ĐÃ BẬT (${j.midCountdownCaught || 0})`;
      if (input && !input.value) input.placeholder = `Đang dùng: ${j.masked}`;
    } else {
      badge.className = "hud-tag tag-box";
      badge.textContent = "KHÔNG DÙNG TK";
      if (input) input.placeholder = "Tùy chọn: sessionid=... (để trống nếu chạy không tài khoản)";
    }
  } catch {}
}

$("#read-cookie-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = ($("#read-cookie-input")?.value || "").trim();
  if (!raw) {
    showToast("Ô cookie đang trống — hệ thống vẫn chạy chế độ không tài khoản");
    return;
  }
  try {
    const r = await fetch("/live/api/read-cookie", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    const j = await r.json();
    if (j?.ok) {
      $("#read-cookie-input").value = "";
      await syncReadCookieUI();
      showToast("✓ Đã lưu Cookie đọc rương đếm dở cho luồng tuần tra!");
    }
  } catch {
    showToast("Lỗi kết nối máy chủ", true);
  }
});

$("#read-cookie-clear")?.addEventListener("click", async () => {
  try {
    await fetch("/live/api/read-cookie", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: "" }),
    });
    if ($("#read-cookie-input")) $("#read-cookie-input").value = "";
    await syncReadCookieUI();
    showToast("Đã xóa Cookie đọc — chạy chế độ không cần tài khoản");
  } catch {}
});
syncReadCookieUI();

// --- SUPPORT CHAT ASSISTANT ---
const chatFab = $("#chat-fab");
const chatPanel = $("#chat-panel");
const chatLog = $("#chat-log");

function appendChat(text, role = "bot") {
  const div = node("div", `lm-chat-msg ${role}`, text);
  chatLog.append(div);
  chatLog.scrollTop = chatLog.scrollHeight;
}

chatFab?.addEventListener("click", () => {
  chatPanel.hidden = !chatPanel.hidden;
  chatFab.setAttribute("aria-expanded", String(!chatPanel.hidden));
  if (!chatPanel.hidden) $("#chat-input")?.focus();
});
$("#chat-close")?.addEventListener("click", () => {
  chatPanel.hidden = true;
  chatFab.setAttribute("aria-expanded", "false");
});

$("#chat-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("#chat-input");
  const txt = input.value.trim();
  if (!txt) return;
  input.value = "";
  appendChat(txt, "user");

  const low = txt.toLowerCase();
  if (low === "key" || low.includes("pro") || low.includes("mã")) {
    await generateFreeKey("pro");
    appendChat(`Đã cấp & kích hoạt tự động Key PRO: ${activeKeyInfo.code}! Bạn đã mở toàn bộ tính năng.`, "bot");
  } else if (low === "status" || low.includes("thống kê")) {
    const st = state.stats;
    appendChat(
      st
        ? `Hệ thống đang theo dõi ${st.totalCandidates} kênh xếp hạng, phát hiện ${st.liveRoomsCount} phòng đang LIVE thật trên TikTok và giải mã ${st.wsMessagesDecoded} gói tin Webcast.`
        : "Máy chủ đang khởi tạo luồng quét TikTok LIVE…",
      "bot"
    );
  } else if (txt.startsWith("@") || txt.includes("tiktok.com/@")) {
    appendChat(`Đang kiểm tra trạng thái phát LIVE thực tế của ${txt} trên TikTok…`, "bot");
    const r = await fetch("/live/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ u: txt }),
    }).then((x) => x.json()).catch(() => null);
    if (r?.isLive) {
      appendChat(`✓ Kênh @${r.creator} ĐANG PHÁT LIVE (${nf.format(r.viewer_count)} người xem, Room ID: ${r.room_id})! Đã thêm vào danh sách.`, "bot");
      fetchFeedHttp();
    } else {
      appendChat(`Kênh ${txt} hiện chưa bật LIVE trên TikTok. Hệ thống đã lưu vào hàng đợi tự động quét.`, "bot");
    }
  } else {
    appendChat("Bạn có thể gõ: 'key' để nhận mã PRO, 'status' để xem thống kê quét TikTok LIVE, hoặc '@username' để kiểm tra phòng LIVE bất kỳ!", "bot");
  }
});

// --- PHONE BRIDGE & TELEGRAM BOT INTEGRATION ---
let bridgeData = null;

function qrImageUrl(data, size = 180) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=6&data=${encodeURIComponent(data)}`;
}

function syncBridgePillFromStats(st) {
  if (!st) return;
  const connected = Boolean(st.telegramConfigured || (st.phoneClientsCount || 0) > 0);
  const btn = $("#btn-open-bridge");
  if (btn) {
    btn.classList.toggle("connected", connected);
    if ((st.phoneClientsCount || 0) > 0 && st.telegramConfigured) {
      btn.textContent = `📲 ĐT (${st.phoneClientsCount}) · Tele ✓`;
    } else if ((st.phoneClientsCount || 0) > 0) {
      btn.textContent = `📲 ĐT đã nối (${st.phoneClientsCount})`;
    } else if (st.telegramConfigured) {
      btn.textContent = `🤖 Bot Tele ✓`;
    } else {
      btn.textContent = "📲 Gửi ĐT · Tele";
    }
  }
  const sub = $("#bridge-banner-sub");
  if (sub) {
    if ((st.phoneClientsCount || 0) > 0 || st.telegramConfigured) {
      const parts = [];
      if ((st.phoneClientsCount || 0) > 0) parts.push(`${st.phoneClientsCount} điện thoại Wi-Fi đang nhận lệnh`);
      if (st.telegramConfigured) parts.push(`Bot Telegram đang bật (đã bắn ${st.telegramSent || 0} tin)`);
      sub.textContent = "✓ Đã kết nối: " + parts.join(" · ") + " — bấm ‘📲 Gửi ĐT’ ở bất kỳ phòng nào để mở App TikTok!";
    }
  }
}

function showTgMsg(text, ok = true) {
  const el = $("#tg-status-msg");
  if (!el) return;
  el.hidden = !text;
  el.className = "plan-msg " + (ok ? "ok" : "err");
  el.textContent = text;
}

async function refreshBridgeDialog(spotEvent = null) {
  const spotBox = $("#bridge-room-spot");
  if (spotBox) {
    if (spotEvent) {
      spotBox.hidden = false;
      const base = bridgeData?.lanIp
        ? `http://${bridgeData.lanIp}:${location.port || 3000}`
        : location.origin;
      const goLink = `${base}/live/go/${encodeURIComponent(spotEvent.room_id)}?u=${encodeURIComponent(spotEvent.creator)}`;
      $("#bridge-spot-title").textContent = `🎁 Quét mở ngay @${spotEvent.creator} trên App TikTok`;
      $("#bridge-spot-qr").src = qrImageUrl(goLink, 180);
      $("#bridge-spot-meta").textContent = `🪙 ${spotEvent.total_coins}/${spotEvent.winner_count} xu · 👥 ${spotEvent.viewer_count} người xem`;
    } else {
      spotBox.hidden = true;
    }
  }

  try {
    const r = await fetch("/live/api/bridge", { cache: "no-store" });
    const j = await r.json();
    if (!j?.ok) return;
    bridgeData = j;

    if (spotEvent && spotBox && !spotBox.hidden) {
      const goLink = `http://${j.lanIp}:${location.port || 3000}/live/go/${encodeURIComponent(spotEvent.room_id)}?u=${encodeURIComponent(spotEvent.creator)}`;
      $("#bridge-spot-qr").src = qrImageUrl(goLink, 180);
    }

    $("#bridge-lan-qr").src = qrImageUrl(j.phoneReceiverUrl, 180);
    $("#bridge-lan-url").textContent = j.phoneReceiverUrl;
    $("#bridge-paired-status").textContent =
      j.phoneClientsCount > 0
        ? `● Đang có ${j.phoneClientsCount} điện thoại ghép nối trực tiếp`
        : "○ Chưa có điện thoại mở trang ghép nối (quét QR bên trái để mở)";

    const tg = j.telegram || {};
    const tokInput = $("#tg-bot-token");
    if (tokInput && !tokInput.value) {
      tokInput.value = tg.maskedToken || "";
    }
    if ($("#tg-chat-id") && !$("#tg-chat-id").value) {
      $("#tg-chat-id").value = tg.chatId || "";
    }
    if ($("#tg-min-coins")) $("#tg-min-coins").value = String(tg.minCoins ?? 10);
    if ($("#tg-min-ratio")) $("#tg-min-ratio").value = String(tg.minRatio ?? 0);
    if ($("#tg-min-sec")) $("#tg-min-sec").value = String(tg.minSecondsLeft ?? 15);
    if ($("#tg-max-sec")) $("#tg-max-sec").value = String(tg.maxSecondsLeft ?? 60);
    if ($("#tg-countries")) $("#tg-countries").value = (tg.countries || []).join(", ");
    if ($("#tg-auto-push")) $("#tg-auto-push").checked = tg.autoPush !== false;
    if ($("#tg-auto-delete")) $("#tg-auto-delete").checked = tg.autoDeleteExpired !== false;
    if ($("#tg-only-lowview")) $("#tg-only-lowview").checked = !!tg.onlyLowView;

    if (tg.configured) {
      showTgMsg(
        `✓ Đã kết nối Bot ${tg.botUsername ? "@" + tg.botUsername : ""} → Chat ${tg.chatLabel || tg.chatId} (đã gửi ${tg.stats?.totalSent || 0} rương)`,
        true
      );
    }
  } catch {}
}

function openBridgeModal(spotEvent = null) {
  showTgMsg("");
  openDialog("bridge-dialog");
  refreshBridgeDialog(spotEvent);
}

async function pushRoomToPhone(e, btn, ev) {
  ev?.preventDefault();
  ev?.stopPropagation();
  btn.disabled = true;
  try {
    const r = await fetch("/live/api/push-phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event_id: e.reward_event_id,
        room_id: e.room_id,
        creator: e.creator,
      }),
    });
    const j = await r.json();
    if (j?.ok) {
      btn.classList.add("sent");
      btn.textContent = "✓ Đã gửi";
      const ways = [];
      if (j.phoneSent > 0) ways.push(`${j.phoneSent} Điện thoại Wi-Fi`);
      if (j.telegramSent) ways.push("Bot Telegram");
      showToast(`📲 Đã bắn @${e.creator} sang ${ways.join(" + ")}!`);
      setTimeout(() => {
        btn.classList.remove("sent");
        btn.textContent = "📲 Gửi ĐT";
      }, 2200);
    } else {
      // Neither phone receiver nor Telegram configured yet -> open modal with instant QR for this room!
      openBridgeModal(e);
    }
  } catch {
    openBridgeModal(e);
  } finally {
    btn.disabled = false;
  }
}

$("#btn-detect-chat")?.addEventListener("click", async () => {
  const btn = $("#btn-detect-chat");
  btn.disabled = true;
  showTgMsg("Đang kiểm tra tin nhắn /start trên Bot Telegram…", true);
  try {
    const r = await fetch("/live/api/telegram/detect-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ botToken: $("#tg-bot-token")?.value || "" }),
    });
    const j = await r.json();
    if (j?.ok) {
      $("#tg-chat-id").value = j.chatId;
      showTgMsg(
        `✓ Đã tìm thấy Chat ID: ${j.chatId} (${j.chatLabel}) trên Bot @${j.botUsername}! Bấm ‘Lưu cài đặt Bot’ hoặc ‘Gửi thử’.`,
        true
      );
      showToast(`Đã nhận diện Chat ID ${j.chatId}!`);
    } else {
      showTgMsg(j?.error || "Chưa tìm thấy tin nhắn /start.", false);
    }
  } catch {
    showTgMsg("Lỗi kết nối máy chủ.", false);
  } finally {
    btn.disabled = false;
  }
});

$("#tg-config-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const countriesRaw = ($("#tg-countries")?.value || "")
    .split(/[\s,;]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
  try {
    const r = await fetch("/live/api/telegram/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        botToken: $("#tg-bot-token")?.value || "",
        chatId: $("#tg-chat-id")?.value || "",
        minCoins: Number($("#tg-min-coins")?.value || 0),
        minRatio: Number($("#tg-min-ratio")?.value || 0),
        minSecondsLeft: Number($("#tg-min-sec")?.value || 0),
        maxSecondsLeft: Number($("#tg-max-sec")?.value || 0),
        countries: countriesRaw,
        autoPush: !!$("#tg-auto-push")?.checked,
        autoDeleteExpired: !!$("#tg-auto-delete")?.checked,
        onlyLowView: !!$("#tg-only-lowview")?.checked,
      }),
    });
    const j = await r.json();
    if (j?.ok) {
      const tg = j.telegram;
      if (tg.maskedToken) $("#tg-bot-token").value = tg.maskedToken;
      showTgMsg(
        tg.configured
          ? `✓ Đã lưu & bật Bot ${tg.botUsername ? "@" + tg.botUsername : ""}! Rương mới khớp điều kiện sẽ tự bắn về điện thoại.`
          : "Đã lưu cấu hình (nhập đủ Bot Token & Chat ID để kích hoạt).",
        true
      );
      showToast("Đã lưu cài đặt Bot Telegram!");
      fetchFeedHttp();
    } else {
      showTgMsg(j?.error || "Không lưu được cấu hình.", false);
    }
  } catch {
    showTgMsg("Lỗi kết nối máy chủ.", false);
  }
});

$("#btn-tg-test")?.addEventListener("click", async () => {
  const btn = $("#btn-tg-test");
  btn.disabled = true;
  // Save latest form values first so test uses current inputs
  $("#tg-config-form")?.requestSubmit();
  await new Promise((r) => setTimeout(r, 450));
  try {
    const r = await fetch("/live/api/telegram/test", { method: "POST" });
    const j = await r.json();
    if (j?.ok) {
      showTgMsg("✓ " + j.message, true);
      showToast("🚀 Đã gửi thử sang Telegram trên điện thoại!");
    } else {
      showTgMsg(j?.error || "Gửi thử thất bại.", false);
    }
  } catch {
    showTgMsg("Lỗi kết nối khi gửi thử.", false);
  } finally {
    btn.disabled = false;
  }
});

// --- BOOTSTRAP ---
setTheme(themePref);
setFont(fontPref);
syncKindFromChannel();
syncPlanUI();
syncTimeUI();
syncFilterUI();
renderChannels();
makeHorizontalScrollable($("#channel-tabs"));
applyStaticTranslations();
setView(view, false);
connectFeed();

// Smooth 1-second live countdown ticker
setInterval(() => {
  if (!document.hidden && !state.paused) {
    render();
  }
}, 1000);
