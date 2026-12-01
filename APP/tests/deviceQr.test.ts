// 仓库未安装 @types/node，tsconfig 也未开启 allowImportingTsExtensions；此处仅为 node --test 运行
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { buildDeviceQr, parseDeviceQr } from "../src/utils/deviceQr.ts";

test("parses signed and manual codes", () => {
  assert.deepEqual(parseDeviceQr(" FG1:fg-esp32-001:0123abcd "), { code: "FG-ESP32-001", sig: "0123abcd" });
  assert.deepEqual(parseDeviceQr("fg-esp32-002"), { code: "FG-ESP32-002" });
});

test("rejects malformed codes", () => {
  assert.equal(parseDeviceQr(""), null);
  assert.equal(parseDeviceQr("FG1:FG-ESP32-001"), null);
  assert.equal(parseDeviceQr("FG1:FG-ESP32-001:xyz"), null);
  assert.equal(parseDeviceQr("bad code"), null);
  assert.equal(buildDeviceQr("FG-ESP32-001", "0123abcd"), "FG1:FG-ESP32-001:0123abcd");
});
