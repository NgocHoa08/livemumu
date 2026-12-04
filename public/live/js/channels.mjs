export const RANK = Object.freeze({ free: 0, plus: 1, pro: 2 });

export const CHANNELS = Object.freeze(
  [
    { id: "call", kind: "chest", tier: "free", label: "All" },
    { id: "c2016", kind: "chest", tier: "free", label: "20/16" },
    { id: "cgold", kind: "chest", tier: "free", label: "Gold boxes" },
    { id: "cr1", kind: "chest", tier: "plus", label: "Ratio 1" },
    { id: "cr2", kind: "chest", tier: "plus", label: "Ratio ≥ 2" },
    { id: "cr4", kind: "chest", tier: "plus", label: "Ratio ≥ 4" },
    { id: "chung", kind: "chest", tier: "plus", label: "Hung boxes" },
    { id: "cluck", kind: "chest", tier: "pro", label: "Lucky picks" },
    { id: "ccustom", kind: "chest", tier: "pro", label: "Custom", custom: true },
    { id: "ball", kind: "bag", tier: "free", label: "All" },
    { id: "b2", kind: "bag", tier: "free", label: "Level 2–10" },
    { id: "b1", kind: "bag", tier: "plus", label: "Level 1" },
    { id: "b0", kind: "bag", tier: "plus", label: "Level 0" },
    { id: "bcustom", kind: "bag", tier: "pro", label: "Custom", custom: true },
  ].map(Object.freeze)
);

const BY_ID = new Map(CHANNELS.map((c) => [c.id, c]));
const EPS = 1e-9;

let EXTRA = new Map();
let EVENT_BTYPES = new Set([21]);

export const isEventBox = (e) =>
  e?.event_kind === "chest" &&
  (EVENT_BTYPES.has(e.business_type) ||
    (typeof e.event_label === "string" && e.event_label !== ""));

export function eventTest(t) {
  const types = Array.isArray(t.btypes) ? t.btypes : [];
  const min = Number(t.minCoins) > 0 ? Number(t.minCoins) : 0;
  return (e) =>
    e?.event_kind === t.kind &&
    (t.kind !== "chest" || t.hung === true || e.chest_status !== "hung") &&
    (!types.length || e.business_type === undefined || types.includes(e.business_type)) &&
    !(e.total_coins < min);
}

export function setEventTabs(list, lang = "vi") {
  const next = new Map();
  for (const t of Array.isArray(list) ? list : []) {
    if (!t || !["chest", "bag"].includes(t.kind) || RANK[t.tier] === undefined) continue;
    const labels = t.labels && typeof t.labels === "object" ? t.labels : {};
    const label = String(labels[lang] || labels.vi || labels.en || t.label || t.id).slice(0, 40);
    next.set(
      t.id,
      Object.freeze({
        id: t.id,
        kind: t.kind,
        tier: t.tier,
        label,
        event: true,
        test: eventTest(t),
      })
    );
  }
  EXTRA = next;
}

export function channelById(id) {
  return BY_ID.get(id) || EXTRA.get(id) || null;
}

export function ratioOf(e) {
  const d =
    e?.event_kind === "chest" || e?.ratio_basis === "winner_slots"
      ? e.winner_count
      : e?.participant_count;
  return Number.isFinite(d) && d > 0 && Number.isFinite(e.total_coins)
    ? e.total_coins / d
    : null;
}

const chest = (e) => e?.event_kind === "chest";
const bag = (e) => e?.event_kind === "bag";
const active = (e) => chest(e) && e.chest_status !== "hung";

const TESTS = {
  call: (e) => active(e),
  c2016: (e) => {
    const r = ratioOf(e);
    return active(e) && r !== null && r >= 1.2 - EPS && r <= 1.25 + EPS && e.total_coins >= 20;
  },
  cgold: (e) => active(e) && e.chest_type === "gold",
  cr1: (e) => active(e) && e.total_coins === e.winner_count,
  cr2: (e) => {
    const r = ratioOf(e);
    return active(e) && r !== null && r >= 2 - EPS;
  },
  cr4: (e) => {
    const r = ratioOf(e);
    return active(e) && r !== null && r >= 4 - EPS;
  },
  chung: (e) => chest(e) && e.chest_status === "hung",
  cluck: (e) => {
    const r = ratioOf(e);
    return active(e) && r !== null && r >= 7 - EPS;
  },
  ccustom: (e) => chest(e),
  ball: (e) => bag(e),
  b2: (e) => bag(e) && Number.isInteger(e.bag_level) && e.bag_level >= 2 && e.bag_level <= 10,
  b1: (e) => bag(e) && e.bag_level === 1,
  b0: (e) => bag(e) && e.bag_level === 0,
  bcustom: (e) => bag(e),
};

export const channelAllowed = (id, tier) => {
  const c = channelById(id);
  return !!c && RANK[tier] !== undefined && RANK[tier] >= RANK[c.tier];
};

export function cleanFilter(kind, raw) {
  const f = raw && typeof raw === "object" ? raw : {};
  const num = (v, max) => (Number.isFinite(+v) && +v > 0 ? Math.min(+v, max) : 0);
  const out = { minCoins: num(f.minCoins, 1e9), minRatio: num(f.minRatio, 1e6) };
  if (kind === "chest") {
    out.chestTypes = Array.isArray(f.chestTypes)
      ? ["normal", "gold"].filter((v) => f.chestTypes.includes(v))
      : ["normal", "gold"];
    out.chestStates = Array.isArray(f.chestStates)
      ? ["active", "hung"].filter((v) => f.chestStates.includes(v))
      : ["active", "hung"];
  } else {
    out.levels = Array.isArray(f.levels)
      ? [...new Set(f.levels.filter((v) => Number.isInteger(v) && v >= 0 && v <= 10))]
      : null;
  }
  return out;
}

function passesFilter(e, f) {
  if (!f) return true;
  if (e.total_coins < f.minCoins) return false;
  if (f.minRatio > 0) {
    const r = ratioOf(e);
    if (r !== null && r < f.minRatio - EPS) return false;
  }
  if (chest(e)) {
    if (f.chestTypes && !f.chestTypes.includes(e.chest_type === "gold" ? "gold" : "normal"))
      return false;
    if (f.chestStates && !f.chestStates.includes(e.chest_status === "hung" ? "hung" : "active"))
      return false;
  } else if (f.levels && !f.levels.includes(e.bag_level)) {
    return false;
  }
  return true;
}

export function inChannel(e, id, filter = null) {
  const c = channelById(id);
  if (!c) return false;
  const ok = c.event ? c.test(e) : TESTS[id]?.(e);
  if (!ok) return false;
  return c.custom ? passesFilter(e, filter) : true;
}

export function tierAllows(e, tier) {
  for (const c of CHANNELS) {
    if (RANK[tier] >= RANK[c.tier] && TESTS[c.id](e)) return true;
  }
  for (const c of EXTRA.values()) {
    if (RANK[tier] >= RANK[c.tier] && c.test(e)) return true;
  }
  return false;
}

export const channelsFor = (kind, tier) => {
  const base = CHANNELS.filter((c) => c.kind === kind);
  const ev = [...EXTRA.values()].filter((c) => c.kind === kind);
  // Put Custom tab first for Pro convenience or at the end like original
  let at = base.findIndex((c) => c.id === "cluck" || c.id === "bcustom");
  if (at < 0) at = base.length;
  return [...base.slice(0, at), ...ev, ...base.slice(at)].map((c) => ({
    ...c,
    locked: !channelAllowed(c.id, tier),
  }));
};

export const defaultChannel = (kind) => (kind === "bag" ? "ball" : "call");
