import test from "node:test";
import assert from "node:assert/strict";
import { LiveMiraScanner } from "../server/scanner.mjs";

test("LiveMiraScanner mints first-party webcast WS and connects staggered socket pool", async () => {
  const scanner = new LiveMiraScanner();
  await scanner.harvestAndMintSession(true);
  assert.equal(Boolean(scanner.reuseWsUrl), true, "Expected reuseWsUrl to be minted");
  assert.ok(scanner.liveRooms.size >= 50, `Expected >= 50 live rooms, got ${scanner.liveRooms.size}`);

  await scanner._rebalanceSockets();
  await new Promise((r) => setTimeout(r, 4000));

  const status = scanner.getStatus();
  assert.ok(status.wsConnectedCount >= 50, `Expected >= 50 open WS, got ${status.wsConnectedCount}`);
  assert.ok(status.wsMessagesDecoded > 0, "Expected decoded Webcast messages > 0");

  await scanner.stop();
});
