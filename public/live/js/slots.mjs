import { safeAvatar } from "./policy.mjs";

/**
 * Kiểu xem "Ô cố định (không trôi)":
 * Mỗi phòng được ghim cố định vào một ô (slot) cho tới khi hết hạn/ẩn,
 * giúp người dùng chạm mở phòng không bị nhảy vị trí dưới tay.
 */
export function createSlotView({
  root,
  node,
  translate,
  countryTag,
  denominator,
  countdown,
  nf,
  numberLocale = "vi-VN",
  locale = "vi",
  bagReq,
  now,
  isHigh,
  onOpen,
  wmId,
}) {
  let active = false;
  /** @type {Array<{ id: string | null, el: HTMLElement | null, event: any, initialSpanMs: number }>} */
  let slots = [];
  let openedIds = new Set();

  const CARD_H = 108;
  const GAP = 8;

  function colsCount() {
    const w = root.clientWidth || 500;
    return w < 350 ? 1 : 2;
  }

  function layoutSlots(count) {
    const cols = colsCount();
    const totalSlots = Math.max(cols * 2, Math.ceil(Math.max(count, 4) / cols) * cols);
    while (slots.length < totalSlots) {
      slots.push({ id: null, el: null, event: null, initialSpanMs: 60_000 });
    }
    if (slots.length > totalSlots) {
      for (let i = totalSlots; i < slots.length; i++) {
        slots[i].el?.remove();
      }
      slots.length = totalSlots;
    }

    const totalWidth = root.clientWidth || 500;
    const colW = Math.floor((totalWidth - GAP * (cols - 1)) / cols);
    const rows = Math.ceil(totalSlots / cols);
    root.style.height = `${rows * CARD_H + Math.max(0, rows - 1) * GAP}px`;

    for (let i = 0; i < totalSlots; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const s = slots[i];
      if (s.el) {
        s.el.style.width = `${colW}px`;
        s.el.style.height = `${CARD_H}px`;
        s.el.style.left = `${col * (colW + GAP)}px`;
        s.el.style.top = `${row * (CARD_H + GAP)}px`;
      }
    }
    return { cols, colW };
  }

  function buildEmptySlotEl(i, cols, colW) {
    const el = node("div", "slot-card empty", translate("Waiting for a LIVE…"));
    const col = i % cols;
    const row = Math.floor(i / cols);
    el.style.width = `${colW}px`;
    el.style.height = `${CARD_H}px`;
    el.style.left = `${col * (colW + GAP)}px`;
    el.style.top = `${row * (CARD_H + GAP)}px`;
    return el;
  }

  function buildFilledSlotEl(e, i, cols, colW, swapped) {
    const hung = e.event_kind === "chest" && e.chest_status === "hung";
    const card = node(
      "button",
      "slot-card" +
        (e.chest_type === "gold" ? " gold-tier" : "") +
        (hung ? " hung" : "") +
        (isHigh(e) ? " high-coins" : "") +
        (openedIds.has(e.reward_event_id) ? " opened" : "") +
        (swapped ? " swap" : "")
    );
    card.type = "button";
    card.dataset.id = e.reward_event_id;

    const col = i % cols;
    const row = Math.floor(i / cols);
    card.style.width = `${colW}px`;
    card.style.height = `${CARD_H}px`;
    card.style.left = `${col * (colW + GAP)}px`;
    card.style.top = `${row * (CARD_H + GAP)}px`;

    const head = node("div", "sc-head");
    const left = node("div", "sc-left");
    const top = node("div", "sc-top");

    const av = safeAvatar(e.avatar);
    if (av) {
      const img = document.createElement("img");
      img.className = "creator-avatar";
      img.src = av;
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => img.remove();
      top.append(img);
    }

    if (e.country_code) {
      const ctag = countryTag(e.country_code, locale);
      if (ctag) top.append(ctag);
    }

    const name = node("span", "sc-name", "@" + e.creator);
    top.append(name);

    const tags = node("div", "sc-tags");
    tags.append(
      node(
        "span",
        e.event_kind === "chest" ? "hud-tag tag-box" : "hud-tag tag-bag",
        e.event_kind === "chest"
          ? e.event_label || translate("BOX")
          : translate("BAG · LV{level}", { level: e.bag_level })
      )
    );
    if (e.event_kind === "chest" && e.chest_type === "gold") {
      tags.append(node("span", "hud-tag tag-gold", translate("GOLD BOX")));
    }
    if (e.event_kind === "bag" && bagReq[e.bag_method]) {
      tags.append(node("span", "hud-tag tag-req", translate(bagReq[e.bag_method])));
    }
    left.append(top, tags);

    const side = node("div", "sc-side");
    if (e.rank_label && !String(e.rank_label).endsWith("LIVE")) {
      const s = String(e.rank_label);
      const cls = /\b(?:S|A[1-5])\b/.test(s)
        ? " league-a"
        : /\bB[1-5]\b/.test(s)
          ? " league-b"
          : /\bC[1-5]\b/.test(s)
            ? " league-c"
            : /\bD[1-5]\b/.test(s)
              ? " league-d"
              : "";
      side.append(node("span", "hud-tag tag-rank" + cls, s.slice(0, 20)));
    }
    head.append(left, side);

    const mid = node("div", "sc-mid");
    const clockWrap = node("div", "sc-clock");
    const clockStrong = node(
      "strong",
      "",
      hung ? "+" + countdown(now() - e.opens_at_ms) : countdown(e.expires_at_ms - now())
    );
    clockWrap.append(clockStrong);

    const denom = denominator(e);
    const ratioVal =
      denom > 0
        ? (e.total_coins / denom).toLocaleString(numberLocale, { maximumFractionDigits: 2 })
        : "…";
    const ratioEl = node("span", "sc-ratio");
    ratioEl.append("Ratio ", node("b", "", ratioVal));

    const wm = node("span", "wm-id", wmId() || "");
    mid.append(clockWrap, ratioEl, wm);

    const meta = node("div", "sc-meta");
    const coinsSpan = node("span", "sc-coins");
    coinsSpan.append("🪙 ", node("b", "", nf.format(e.total_coins)), " " + translate("Coins"));
    const viewersSpan = node("span", "");
    viewersSpan.append("👥 ", node("b", "", nf.format(e.viewer_count)));
    meta.append(coinsSpan, viewersSpan);

    const bar = node("div", "sc-bar");
    card.append(head, mid, meta, bar);

    card._clockStrong = clockStrong;
    card._bar = bar;

    card.addEventListener("pointerdown", () => card.classList.add("press"));
    card.addEventListener("pointerup", () => card.classList.remove("press"));
    card.addEventListener("pointerleave", () => card.classList.remove("press"));
    card.addEventListener("click", (ev) => {
      openedIds.add(e.reward_event_id);
      card.classList.add("opened");
      onOpen(e, card, ev);
    });

    return card;
  }

  function update(events, { hideMs = 0, limit = 40 } = {}) {
    if (!active) return;
    const tNow = now();
    const list = events.slice(0, Math.min(limit, 36));
    const mapById = new Map(list.map((e) => [e.reward_event_id, e]));

    const { cols, colW } = layoutSlots(list.length);

    // 1. Keep existing active events pinned in their current slots; clear expired/missing ones
    const assignedIds = new Set();
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.id && mapById.has(s.id)) {
        s.event = mapById.get(s.id);
        assignedIds.add(s.id);
      } else if (s.id) {
        s.id = null;
        s.event = null;
        s.el?.remove();
        s.el = null;
      }
    }

    // 2. Fill empty slots with unassigned events
    const incoming = list.filter((e) => !assignedIds.has(e.reward_event_id));
    let inIdx = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.id && inIdx < incoming.length) {
        const ev = incoming[inIdx++];
        s.id = ev.reward_event_id;
        s.event = ev;
        s.initialSpanMs = Math.max(15_000, ev.expires_at_ms - tNow);
        s.el?.remove();
        s.el = buildFilledSlotEl(ev, i, cols, colW, true);
        root.append(s.el);
      } else if (!s.id && (!s.el || !s.el.classList.contains("empty"))) {
        s.el?.remove();
        s.el = buildEmptySlotEl(i, cols, colW);
        root.append(s.el);
      } else if (s.id && s.event && s.el) {
        const ev = s.event;
        const hung = ev.event_kind === "chest" && ev.chest_status === "hung";
        const left = ev.expires_at_ms - tNow;
        if (s.el._clockStrong) {
          s.el._clockStrong.textContent = hung
            ? "+" + countdown(tNow - ev.opens_at_ms)
            : countdown(left);
        }
        const remainBeforeHide = left - hideMs;
        s.el.classList.toggle("soon", !hung && remainBeforeHide <= 8000);
        s.el.classList.toggle("high-coins", isHigh(ev));
        if (s.el._bar && !hung) {
          const pct = Math.max(0, Math.min(1, left / (s.initialSpanMs || 60_000)));
          s.el._bar.style.transform = `scaleX(${pct.toFixed(3)})`;
        }
      }
    }
  }

  function setActive(on) {
    active = !!on;
    root.hidden = !active;
    if (!active) {
      for (const s of slots) s.el?.remove();
      slots = [];
    }
  }

  window.addEventListener("resize", () => {
    if (active) layoutSlots(slots.filter((s) => s.id).length);
  });

  return { update, setActive };
}
