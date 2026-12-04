import test from "node:test";
import assert from "node:assert/strict";
import { visibleEvents } from "../public/live/js/policy.mjs";

test("visibleEvents filters minSeconds..maxSeconds and surfaces chests automatically as countdown drops", () => {
  const t0 = 1_800_000_000_000;
  const sampleEvents = [
    {
      reward_event_id: "chest_long_180s",
      creator: "host_long",
      event_kind: "chest",
      chest_type: "normal",
      chest_status: "active",
      total_coins: 20,
      winner_count: 16,
      ratio_basis: "winner_slots",
      viewer_count: 40,
      opens_at_ms: t0 + 180_000,
      expires_at_ms: t0 + 180_000,
    },
    {
      reward_event_id: "chest_fast_32s",
      creator: "host_fast",
      event_kind: "chest",
      chest_type: "normal",
      chest_status: "active",
      total_coins: 50,
      winner_count: 50,
      ratio_basis: "winner_slots",
      viewer_count: 25,
      opens_at_ms: t0 + 32_000,
      expires_at_ms: t0 + 32_000,
    },
    {
      reward_event_id: "chest_too_soon_5s",
      creator: "host_late",
      event_kind: "chest",
      chest_type: "normal",
      chest_status: "active",
      total_coins: 20,
      winner_count: 16,
      ratio_basis: "winner_slots",
      viewer_count: 12,
      opens_at_ms: t0 + 5_000,
      expires_at_ms: t0 + 5_000,
    },
  ];

  // Fast-snipe mode (10s - 45s) at t0 -> only chest_fast_32s is shown
  const vAtT0 = visibleEvents(sampleEvents, "chest", 10, t0, "pro", 45);
  assert.deepEqual(vAtT0.map((e) => e.reward_event_id), ["chest_fast_32s"]);

  // Advance clock by 140s -> chest_long_180s now has 40s left and automatically pops onto top of list!
  const vAtT140 = visibleEvents(sampleEvents, "chest", 10, t0 + 140_000, "pro", 45);
  assert.deepEqual(vAtT140.map((e) => e.reward_event_id), ["chest_long_180s"]);

  // Default mode (0s - 0s) at t0 -> all 3 active chests shown sorted by soonest opening
  const vAll = visibleEvents(sampleEvents, "chest", 0, t0, "pro", 0);
  assert.deepEqual(vAll.map((e) => e.reward_event_id), [
    "chest_too_soon_5s",
    "chest_fast_32s",
    "chest_long_180s",
  ]);
});
