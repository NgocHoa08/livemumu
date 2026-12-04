import { tierAllows } from "./channels.mjs";

export function denominator(e) {
  return e.ratio_basis === "winner_slots" && (e.event_kind === "chest" || e.event_kind === "bag")
    ? e.winner_count
    : e.event_kind === "bag"
      ? e.participant_count
      : 0;
}

export const TIERS = ["free", "plus", "pro"];

export function normalizeTier(value) {
  return TIERS.includes(value) ? value : "free";
}

export function passesChestFilters(e, filters) {
  if (e.event_kind !== "chest") return true;
  return (
    (filters.chestTypes ?? ["normal", "gold"]).includes(
      e.chest_type === "gold" ? "gold" : "normal"
    ) &&
    (filters.chestStates ?? ["active", "hung"]).includes(
      e.chest_status === "hung" ? "hung" : "active"
    )
  );
}

export const HUNG_MAX_AGE_MS = 15 * 60 * 1000;

export function eligible(e, now = Date.now(), tier = "pro") {
  const n = denominator(e);
  return (
    typeof e.reward_event_id === "string" &&
    typeof e.creator === "string" &&
    e.creator.length > 0 &&
    Number.isFinite(e.total_coins) &&
    e.total_coins >= 0 &&
    Number.isFinite(n) &&
    n > 0 &&
    Number.isFinite(e.viewer_count) &&
    e.viewer_count >= 0 &&
    Number.isFinite(e.expires_at_ms) &&
    e.expires_at_ms > now &&
    (e.chest_status !== "hung" ||
      (e.event_kind === "chest" &&
        Number.isFinite(e.opens_at_ms) &&
        e.opens_at_ms <= now &&
        now - e.opens_at_ms < HUNG_MAX_AGE_MS)) &&
    tierAllows(e, normalizeTier(tier))
  );
}

export function compareEventsByCountdown(a, b, now = Date.now()) {
  const hungA = a?.event_kind === "chest" && a?.chest_status === "hung" ? 1 : 0;
  const hungB = b?.event_kind === "chest" && b?.chest_status === "hung" ? 1 : 0;
  if (hungA !== hungB) return hungA - hungB; // Active countdowns ALWAYS above hung boxes

  if (hungA === 1) {
    // Hung boxes: most recently past-opening first
    return (b.opens_at_ms ?? b.expires_at_ms) - (a.opens_at_ms ?? a.expires_at_ms);
  }

  // Active chests & bags: strictly smallest remaining countdown on TOP, longest wait at BOTTOM
  const remA = (a.expires_at_ms ?? a.opens_at_ms ?? 0) - now;
  const remB = (b.expires_at_ms ?? b.opens_at_ms ?? 0) - now;
  const secA = Math.max(0, Math.ceil(remA / 1000));
  const secB = Math.max(0, Math.ceil(remB / 1000));
  if (secA !== secB) return secA - secB;
  if (remA !== remB) return remA - remB;

  // Same remaining time -> prioritize higher coins first
  if ((b.total_coins || 0) !== (a.total_coins || 0)) {
    return (b.total_coins || 0) - (a.total_coins || 0);
  }
  return String(a.reward_event_id || "").localeCompare(String(b.reward_event_id || ""));
}

export function visibleEvents(
  events,
  kind,
  seconds,
  now = Date.now(),
  tier = "pro",
  maxSeconds = 0
) {
  if (kind === "chest+hung") {
    return visibleEvents(events, "chest", seconds, now, tier, maxSeconds)
      .concat(visibleEvents(events, "hung", seconds, now, tier, maxSeconds))
      .sort((a, b) => compareEventsByCountdown(a, b, now));
  }
  const minMs = Math.max(0, Number(seconds) || 0) * 1000;
  const maxMs = Math.max(0, Number(maxSeconds) || 0) * 1000;
  return events
    .filter((e) => {
      if (!eligible(e, now, tier)) return false;
      const matchesKind =
        kind === "all" ||
        (kind === "hung"
          ? e.event_kind === "chest" && e.chest_status === "hung"
          : e.event_kind === kind && e.chest_status !== "hung");
      if (!matchesKind) return false;

      if (e.chest_status === "hung") {
        return kind === "hung" || (minMs === 0 && maxMs === 0);
      }
      const leftMs = e.expires_at_ms - now;
      if (leftMs < minMs) return false;
      if (maxMs > 0 && leftMs > maxMs) return false;
      return true;
    })
    .sort((a, b) => compareEventsByCountdown(a, b, now));
}

export function safeAvatar(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export function counterUrl(eventId) {
  return eventId ? `/live/counter.html?ref=${encodeURIComponent(eventId)}` : null;
}

export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
}
