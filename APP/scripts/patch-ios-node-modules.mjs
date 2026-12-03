#!/usr/bin/env node
/**
 * expo-modules-jsi 58.0.24 的 Swift 6 并发诊断补丁
 * ---------------------------------------------------------------
 * 背景：这个包是按比本机更新的编译器写的（Package.swift 是 swift-tools-version 6.2 +
 * swiftLanguageModes: [.v6]），用 Xcode 26.2 / Swift 6.2.3 编译会报两处并发错误：
 *
 *   1) JavaScriptObject.swift
 *      error: sending 'slot' risks causing data races
 *      note: task-isolated 'slot' is captured by a global actor 'JavaScriptActor'-isolated closure.
 *      原因：withEncodedValue 里 nonisolated(unsafe) let slot = buffer.baseAddress! 是一根裸指针，
 *      被 @JavaScriptActor 隔离的闭包捕获时触发 region-based isolation 检查。
 *      解法：把指针装进一个 @unchecked Sendable 的盒子，闭包里用 box.pointer。
 *
 *   2) JavaScriptPromise.swift
 *      error: call to global actor 'JavaScriptActor'-isolated initializer 'init()' in a
 *      synchronous nonisolated context
 *      原因：LongLivedState 的隐式 memberwise init 是 actor 隔离的，但
 *      private let longLivedState = LongLivedState() 是非隔离存储初始化器，调不到。
 *      解法：显式声明 nonisolated init() {}（存储属性本来就都是 nonisolated(unsafe)）。
 *
 * 注意：不要把 Package.swift 的 swiftLanguageModes 降到 .v5 绕过——会换来两个新错误
 * （Swift 正则字面量需要 -enable-bare-slash-regex、JavaScriptPromise.swift 依旧报错）。
 *
 * 用法：node scripts/patch-ios-node-modules.mjs
 *   package.json 的 postinstall 已挂上它，npm install 之后自动跑。
 *   幂等：已打过就只打印「无需改动」。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// IOS_PATCH_ROOT 只用于自测：把补丁逻辑跑在一份临时拷贝上，不动真正的 node_modules。
const root = process.env.IOS_PATCH_ROOT || dirname(dirname(fileURLToPath(import.meta.url)));
const valuesDir = join(
  root,
  'node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values'
);
const objectFile = join(valuesDir, 'JavaScriptObject.swift');
const promiseFile = join(valuesDir, 'JavaScriptPromise.swift');

if (!existsSync(objectFile) || !existsSync(promiseFile)) {
  console.log('[ios-patch] 没有找到 expo-modules-jsi 源码，跳过（先 npm install）');
  process.exit(0);
}

/** 补丁 1：临时 slot 的指针以 Sendable 盒子穿过 actor 闭包 */
function patchJavaScriptObject(source) {
  if (source.includes('struct EncodedValueSlot')) return source; // 已打过

  const docAnchor = '/// Calls `encode` with a slot in a temporary engine value';
  if (!source.includes(docAnchor)) {
    throw new Error('JavaScriptObject.swift 里找不到 withEncodedValue 的文档注释');
  }
  if (!source.includes('nonisolated(unsafe) let slot = buffer.baseAddress!')) {
    throw new Error('JavaScriptObject.swift 里找不到裸指针 slot 声明');
  }

  const box = [
    '/// A temporary engine-value slot whose pointer travels into a global-actor closure.',
    '/// `@unchecked Sendable`: the memory only lives inside `withEncodedValue`, and every closure that',
    '/// touches it runs synchronously on the allocating thread, so nothing crosses a thread boundary.',
    'private struct EncodedValueSlot: @unchecked Sendable {',
    '  let pointer: UnsafeMutablePointer<facebook.jsi.Value>',
    '}',
    '',
    '',
  ].join('\n');

  return source
    .replace(docAnchor, box + docAnchor)
    .replace(
      'nonisolated(unsafe) let slot = buffer.baseAddress!',
      'let slot = EncodedValueSlot(pointer: buffer.baseAddress!)'
    )
    .replace(/expo\.emplaceUndefined\(slot\)/g, 'expo.emplaceUndefined(slot.pointer)')
    .replace(/expo\.destroyValues\(slot, 1\)/g, 'expo.destroyValues(slot.pointer, 1)')
    .replace(/JavaScriptValue\.Slot\(slot\)/g, 'JavaScriptValue.Slot(slot.pointer)')
    .replace(/body\(slot\.pointee\)/g, 'body(slot.pointer.pointee)');
}

/** 补丁 2：给 LongLivedState 一个 nonisolated 的显式 init */
function patchJavaScriptPromise(source) {
  if (source.includes('nonisolated init() {}')) return source; // 已打过

  const match = source.match(/^([ \t]*)func allowRelease\(\) \{/m);
  if (!match) {
    throw new Error('JavaScriptPromise.swift 里找不到 allowRelease()');
  }
  const pad = match[1];
  const init = [
    `${pad}/// Explicitly nonisolated: every stored property above is \`nonisolated(unsafe)\`, so building`,
    `${pad}/// the box needs no actor hop. The implicit memberwise init would be \`@JavaScriptActor\`-isolated`,
    `${pad}/// and un-callable from \`self.longLivedState\`'s nonisolated storage initializer.`,
    `${pad}nonisolated init() {}`,
    '',
    '',
  ].join('\n');

  return source.replace(match[0], init + match[0]);
}

let failed = false;
for (const [label, file, apply] of [
  ['JavaScriptObject.swift', objectFile, patchJavaScriptObject],
  ['JavaScriptPromise.swift', promiseFile, patchJavaScriptPromise],
]) {
  const before = readFileSync(file, 'utf8');
  try {
    const after = apply(before);
    if (after === before) {
      console.log(`[ios-patch] ${label}: 已打过补丁，无需改动`);
    } else {
      writeFileSync(file, after);
      console.log(`[ios-patch] ${label}: 已打补丁`);
    }
  } catch (error) {
    failed = true;
    console.error(`[ios-patch] ${label} 失败:`, error instanceof Error ? error.message : error);
  }
}

process.exit(failed ? 1 : 0);
