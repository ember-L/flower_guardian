// 仓库未安装 @types/node，tsconfig 也未开启 allowImportingTsExtensions；此处仅为 node --test 运行
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { parseWifiScanResponse, signalBars } from "../src/utils/wifiScan.ts";

test("parses firmware scan payload", () => {
  const payload = parseWifiScanResponse(
    JSON.stringify({
      ok: true,
      scanning: false,
      networks: [
        { ssid: "Home-2.4G", rssi: -48, secure: true, channel: 6 },
        { ssid: "Guest", rssi: -77, secure: false, channel: 1 },
      ],
      count: 2,
    })
  );
  assert.deepEqual(payload, {
    scanning: false,
    networks: [
      { ssid: "Home-2.4G", rssi: -48, secure: true },
      { ssid: "Guest", rssi: -77, secure: false },
    ],
  });
});

test("keeps scanning flag and empty list", () => {
  assert.deepEqual(parseWifiScanResponse({ ok: true, scanning: true, networks: [] }), {
    scanning: true,
    networks: [],
  });
});

test("drops unusable entries and dedupes by strongest", () => {
  const payload = parseWifiScanResponse({
    scanning: false,
    networks: [
      { ssid: "   ", rssi: -40 },
      { ssid: null, rssi: -40 },
      { ssid: "x".repeat(33), rssi: -40 },
      { ssid: "Home", rssi: -80, secure: true },
      { ssid: "Home", rssi: -52, secure: true },
      "not an object",
    ],
  });
  assert.deepEqual(payload?.networks, [{ ssid: "Home", rssi: -52, secure: true }]);
});

test("sorts by signal and clamps rssi", () => {
  const payload = parseWifiScanResponse({
    scanning: false,
    networks: [
      { ssid: "weak", rssi: -140 },
      { ssid: "strong", rssi: 12 },
      { ssid: "mid", rssi: "-70" },
    ],
  });
  assert.deepEqual(payload?.networks, [
    { ssid: "strong", rssi: 0, secure: true },
    { ssid: "weak", rssi: -100, secure: true },
    { ssid: "mid", rssi: -100, secure: true },
  ]);
});

test("rejects malformed payloads", () => {
  assert.equal(parseWifiScanResponse("not json"), null);
  assert.equal(parseWifiScanResponse(null), null);
  assert.equal(parseWifiScanResponse({ ok: false }), null);
  assert.equal(parseWifiScanResponse({ networks: "nope" }), null);
});

test("maps rssi to bars", () => {
  assert.equal(signalBars(-40), 3);
  assert.equal(signalBars(-60), 3);
  assert.equal(signalBars(-61), 2);
  assert.equal(signalBars(-75), 2);
  assert.equal(signalBars(-76), 1);
  assert.equal(signalBars(-100), 1);
});
