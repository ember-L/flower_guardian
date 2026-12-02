// 仓库未安装 @types/node，tsconfig 也未开启 allowImportingTsExtensions；此处仅为 node --test 运行
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { gardenSensorSummary, potViewFromDevice, potViewsFromDevices } from "../src/utils/potView.ts";

const base = {
  code: "FG-ESP32-001", name: "小花1", plant_name: "", plant_style: null,
  last_seen: null, need_water: false,
};

test("precreated pot without plant is empty", () => {
  const view = potViewFromDevice(base as any, 0);
  assert.equal(view.kind, "empty");
  assert.equal(view.plantName, "空花盆");
});

test("naive UTC last_seen is parsed as UTC, not local time", () => {
  // 后端 last_seen 不带时区（naive UTC）；若按本地 +8 解析，会差 8 小时
  const naive = new Date(Date.now() - 60 * 1000).toISOString().replace("Z", "");
  const view = potViewFromDevice({ ...base, last_seen: naive } as any, 0);
  assert.equal(view.online, true);
  assert.equal(view.updated, "1 分钟前");
});

test("device.online=false wins over fresh last_seen", () => {
  const naive = new Date(Date.now() - 60 * 1000).toISOString().replace("Z", "");
  const view = potViewFromDevice({ ...base, last_seen: naive, online: false } as any, 0);
  assert.equal(view.online, false);
});

test("plant-less devices are filtered out of the pot list", () => {
  // 复现线上：1 台真实绿萝 + 2 台联调遗留的 FG-SIM-*（已认领但没设置植物）
  const devices = [
    { ...base, plant_name: "绿萝", plant_style: "pothos" },
    { ...base, code: "FG-SIM-KUJQ" },
    { ...base, code: "FG-SIM-9LC8" },
  ];
  const pots = potViewsFromDevices(devices as any);
  assert.equal(pots.length, 1);
  assert.equal(pots[0].key, "FG-ESP32-001");
  assert.equal(potViewsFromDevices([] as any).length, 0);
});

test("style wins over name and invalid style falls back", () => {
  assert.equal(potViewFromDevice({ ...base, plant_name: "绿萝", plant_style: "succulent" } as any, 0).kind, "succulent");
  assert.equal(potViewFromDevice({ ...base, plant_name: "龟背竹" } as any, 0).kind, "fig");
  assert.equal(potViewFromDevice({ ...base, plant_name: "绿萝", plant_style: "bonsai" } as any, 0).kind, "pothos");
});

// 首页卡片曾经把植物名同时写进 plantName 和 nickname，出现「两个绿箩」
test("pot name comes from device.name, never repeats the plant name", () => {
  const view = potViewFromDevice(
    { ...base, name: "小花1", plant_name: "绿箩", plant_style: "pothos" } as any,
    0,
  );
  assert.equal(view.plantName, "绿箩");
  assert.equal(view.potName, "小花1");
  assert.notEqual(view.potName, view.plantName);
  // 没有花盆名时退回空串，卡片就不渲染副标题
  assert.equal(potViewFromDevice({ ...base, name: "", plant_name: "绿箩" } as any, 0).potName, "");
});

test("air readings outside the device thresholds are flagged", () => {
  const device = {
    ...base,
    plant_name: "绿箩",
    latest: { device_code: base.code, air_temp: 41.2, air_humidity: 96 },
  };
  const view = potViewFromDevice(device as any, 0);
  assert.equal(view.airTemp, "41.2℃");
  assert.equal(view.airTempAlert, true); // 41.2 > 35
  assert.equal(view.airHumidity, "96%");
  assert.equal(view.airHumidityAlert, true); // 96 > 90
});

test("air readings in range are formatted and not flagged", () => {
  const device = {
    ...base,
    plant_name: "绿箩",
    latest: { device_code: base.code, air_temp: 23.4, air_humidity: 58.6 },
  };
  const view = potViewFromDevice(device as any, 0);
  assert.equal(view.airTemp, "23.4℃");
  assert.equal(view.airHumidity, "59%");
  assert.equal(view.airTempAlert, false);
  assert.equal(view.airHumidityAlert, false);
});

test("readings outside the device thresholds are flagged", () => {
  const device = {
    ...base,
    name: "小花1",
    plant_name: "绿箩",
    need_water: false,
    online: true,
    latest: { device_code: base.code, soil_moisture: 22, soil_temp: 33.5, light_lux: 42000 },
    thresholds: {
      moistureMin: 35, moistureMax: 70, tempMin: 12, tempMax: 30, luxMin: 500, luxMax: 30000,
    },
  };
  const view = potViewFromDevice(device as any, 0);
  assert.equal(view.moistureAlert, true); // 22 < 35
  assert.equal(view.soilTempAlert, true); // 33.5 > 30
  assert.equal(view.lightAlert, true); // 42000 > 30000
});

test("in-range readings are not flagged", () => {
  const device = {
    ...base,
    plant_name: "绿箩",
    latest: { device_code: base.code, soil_moisture: 48, soil_temp: 22.4, light_lux: 8000 },
  };
  const view = potViewFromDevice(device as any, 0);
  assert.equal(view.moistureAlert, false);
  assert.equal(view.soilTempAlert, false);
  assert.equal(view.lightAlert, false);
});

// 后端 need_water（阈值 30%）与卡片阈值口径不同：缺水时即使数字仍在 35–70 区间，也要标红
test("need_water alone is enough to flag moisture", () => {
  const device = {
    ...base,
    plant_name: "绿箩",
    need_water: true,
    latest: { device_code: base.code, soil_moisture: 32, soil_temp: 22.4, light_lux: 8000 },
  };
  const view = potViewFromDevice(device as any, 0);
  assert.equal(view.moistureAlert, true);
});

test("missing readings are never flagged (muted dash instead)", () => {
  const view = potViewFromDevice({ ...base, plant_name: "绿箩", latest: null } as any, 0);
  assert.equal(view.moisture, "--");
  assert.equal(view.airTemp, "--");
  assert.equal(view.airHumidity, "--");
  assert.equal(view.moistureAlert, false);
  assert.equal(view.soilTempAlert, false);
  assert.equal(view.airTempAlert, false);
  assert.equal(view.airHumidityAlert, false);
  assert.equal(view.lightAlert, false);
});

const gardenDevice = { code: 'FG-TEST', name: '小花', plant_name: '绿萝' };

test('offline pots keep the last sensor reading, including a real zero', () => {
  const view = potViewFromDevice({ ...gardenDevice, online: false, latest: { device_code: gardenDevice.code, light_lux: 0 } }, 0);
  assert.equal(view.light, '0');
  assert.equal(gardenSensorSummary(view), '最近一次读数');
});

test('no samples are not labeled as historical readings just because the device reported in', () => {
  const view = potViewFromDevice({ ...gardenDevice, online: true, last_seen: new Date().toISOString() }, 0);
  assert.equal(gardenSensorSummary(view), '暂无传感器读数');
  assert.equal(gardenSensorSummary(undefined), '暂无传感器读数');
});

test('online pots with samples show the latest sensor reading', () => {
  const view = potViewFromDevice({ ...gardenDevice, online: true, latest: { device_code: gardenDevice.code, soil_moisture: 47 } }, 0);
  assert.equal(gardenSensorSummary(view), '最新读数');
});
