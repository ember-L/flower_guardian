// 仓库未安装 @types/node，tsconfig 也未开启 allowImportingTsExtensions；此处仅为 node --test 运行
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { potViewFromDevice } from "../src/utils/potView.ts";

const base = {
  code: "FG-ESP32-001", name: "花盆 FG-ESP32-001", plant_name: "", plant_style: null,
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

test("style wins over name and invalid style falls back", () => {
  assert.equal(potViewFromDevice({ ...base, plant_name: "绿萝", plant_style: "succulent" } as any, 0).kind, "succulent");
  assert.equal(potViewFromDevice({ ...base, plant_name: "龟背竹" } as any, 0).kind, "fig");
  assert.equal(potViewFromDevice({ ...base, plant_name: "绿萝", plant_style: "bonsai" } as any, 0).kind, "pothos");
});
