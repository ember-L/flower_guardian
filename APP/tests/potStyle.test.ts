// 仓库未安装 @types/node，tsconfig 也未开启 allowImportingTsExtensions；此处仅为 node --test 运行
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { STYLE_KINDS, kindFor, matchPlantStyle, normalizeStyle } from "../src/utils/potStyle.ts";

test("maps keywords by priority", () => {
  assert.equal(kindFor("月季"), "flower");
  assert.equal(kindFor("多肉桃蛋"), "succulent");
  assert.equal(kindFor("铁线蕨"), "fern");
  assert.equal(kindFor("虎皮兰"), "snake");
  assert.equal(kindFor("绿萝"), "pothos");
  assert.equal(kindFor("龟背竹"), "fig");
});

test("normalizes only known styles and falls back deterministically", () => {
  assert.equal(normalizeStyle(" POTHOS "), "pothos");
  assert.equal(normalizeStyle("bonsai"), null);
  assert.equal(normalizeStyle(null), null);
  const a = kindFor("未知植物XYZ", 0);
  const b = kindFor("未知植物XYZ", 5);
  assert.ok(STYLE_KINDS.includes(a));
  assert.equal(a, b);
});


test("matches plant types without assigning a visual fallback for care rules", () => {
  assert.equal(matchPlantStyle("石莲花"), "succulent");
  assert.equal(matchPlantStyle("绿萝"), "pothos");
  assert.equal(matchPlantStyle("薄荷"), null);
});
