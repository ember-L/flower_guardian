// 仓库未安装 @types/node，tsconfig 也未开启 allowImportingTsExtensions；此处仅为 node --test 运行
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { provisionTargetFromApiBase } from "../src/utils/provision.ts";

test("parses http target only", () => {
  assert.deepEqual(provisionTargetFromApiBase("http://172.20.10.6:8000"), { host: "172.20.10.6", port: 8000 });
  assert.deepEqual(provisionTargetFromApiBase("http://192.168.1.10"), { host: "192.168.1.10", port: 80 });
  assert.equal(provisionTargetFromApiBase("https://api.example.com"), null);
  assert.equal(provisionTargetFromApiBase("not a url"), null);
});
