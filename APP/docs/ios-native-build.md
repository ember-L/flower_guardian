# iOS 原生构建（不走 Expo Go）

这个项目已经提交了 `ios/` 和 `android/` 原生工程，**不需要 `expo prebuild`**。
下面三条路由都能让 App 像普通 iOS App 一样从桌面图标启动。

---

## 三种跑法的区别

| 方式 | 启动入口 | JS 从哪来 | 适合 |
| --- | --- | --- | --- |
| `npm start` + Expo Go | Expo Go 这个壳 | Metro（8081） | 快速看 UI，**不是自己的 App** |
| `npm run ios`（Debug） | 自己的图标 `com.flowerguardian.app` | Metro（8081）热更新 | 日常开发，等价于「像 Metro 一样」 |
| Release 构建 | 自己的图标 | 打进包里的 `main.jsbundle` | 给别人装、上 TestFlight / App Store |

关键代码在 `ios/app/AppDelegate.swift` 的 `bundleURL()`：

```swift
#if DEBUG
  return RCTBundleURLProvider.sharedSettings()
    .jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")   // 连 Metro
#else
  return Bundle.main.url(forResource: "main", withExtension: "jsbundle")  // 读离线包
#endif
```

也就是说 **Debug 构建 = 原生 App 外壳 + Metro 热更新**，这正是「像 Metro 一样、但不用 Expo」的形态。

---

## 一、本机 Debug 构建（开发日常）

```bash
cd APP
npm install                 # postinstall 会自动打 node_modules 补丁，见下一节
cd ios && pod install       # 首次或依赖变动后
cd ..
npx expo run:ios            # 会编译、装进模拟器并启动 Metro
```

只要 Metro 在 8081，之后改 JS 就是热更新，和 Expo Go 体验一样，但 App 是自己的图标。

单独重装已编译好的包：

```bash
xcrun simctl install booted "<DerivedData>/Build/Products/Debug-iphonesimulator/app.app"
xcrun simctl launch booted com.flowerguardian.app
```

### 真机

```bash
npx expo run:ios --device
```

这条命令会先列设备让你选，所以**必须在交互式终端里跑**；用 `< /dev/null` 或 CI 式的
非交互调用会直接报 `Input is required ... Select a device`。

真机构建比模拟器多三道坎，缺一不可：

1. **设备真的连着**。`xcrun devicectl list devices` 里要能看到这台 iPhone 且
   `State` 不是 `unavailable` —— 只显示 simulators 就等于没插（或者没在同一 Wi-Fi）。
2. **签名身份**。`security find-identity -v -p codesigning` 要有至少一个
   `Apple Development` 证书。当前机器是 `0 valid identities found`，
   工程里也没有 `DEVELOPMENT_TEAM`，所以第一次要先在 Xcode 里：
   打开 `ios/app.xcworkspace` → 选 `app` target → Signing & Capabilities →
   勾 `Automatically manage signing` → 用 Apple ID 选一个 Team。
   免费 Apple ID 只能签 7 天有效期的个人证书，够日常调试。
3. **推送权限**。`ios/app/app.entitlements` 声明了 `aps-environment`，
   免费个人证书签不了这个 entitlement，真机构建会卡在 provisioning 上。
   只想跑起来看 UI 的话，先在 Xcode 里把 Push Notifications capability 关掉，
   或者用付费开发者账号。

真机和电脑要在同一个 Wi-Fi，或者用 `--tunnel`。

---

## 二、Release 构建（可分发的包）

```bash
cd APP
npx expo run:ios --configuration Release --device
```

要在模拟器上验证 Release 包（不需要签名，最快确认「JS 已经打进包里」）：

```bash
cd APP
xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Release -sdk iphonesimulator \
  -derivedDataPath .derived/release build
```

产物在 `.derived/release/Build/Products/Release-iphonesimulator/app.app`，
装进去后把 Metro 关掉再启动，界面仍然正常就说明 `main.jsbundle` 生效了。

打真机归档（`app` 是唯一的 App scheme，用 `xcodebuild -list` 可确认）：

```bash
xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Release -sdk iphoneos \
  -archivePath build/app.xcarchive archive
```

导出 `.ipa` 需要一份 `ExportOptions.plist` 指定分发方式（development / ad-hoc /
app-store），仓库里目前没有，第一次用 `xcodebuild -exportArchive` 前要先建。
最省事的做法仍是走 EAS（见下一节），它会自己生成这些配置。

Release 包不再需要 Metro，因为 JS 已经打进 `main.jsbundle`。

---

## 三、EAS 云构建（不想在本地折腾 Xcode）

`APP/eas.json` 里已经有三个 profile：`development` / `preview` / `production`。

```bash
npm i -g eas-cli
eas login
eas build -p ios --profile preview      # 内部分发，给测试机装
eas build -p ios --profile production   # 上架用
```

注意：`eas.json` 的 `development` profile 设了 `developmentClient: true`，
它要求安装 `expo-dev-client`。**当前没有装**，所以现在只能用 `preview` / `production`，
或者先 `npx expo install expo-dev-client` 再做 development 构建。

EAS 在云端用的是它自己的 Xcode 镜像，本节的 Swift 补丁在云端大概率不需要
（云端镜像通常比本机新），但如果云端也报同样的并发错误，补丁同样会通过 `postinstall` 生效。

---

## 四、必须知道的本机坑：expo-modules-jsi 的 Swift 6 报错

`expo-modules-jsi@58.0.24` 是按比本机更新的编译器写的（`Package.swift` 是
`swift-tools-version: 6.2` + `swiftLanguageModes: [.v6]`）。
在 **Xcode 26.2 / Swift 6.2.3** 上必定会报下面两处并发错误；
本机后来升到 **Xcode 27.2 / Swift 6.4.2**，打完补丁同样能编译通过，
所以脚本对这两个版本都保留、无副作用。

```
JavaScriptObject.swift:946:36: error: sending 'slot' risks causing data races
note: task-isolated 'slot' is captured by a global actor 'JavaScriptActor'-isolated closure.

JavaScriptPromise.swift:59:32: error: call to global actor 'JavaScriptActor'-isolated
initializer 'init()' in a synchronous nonisolated context
```

### 不要这样做

把 `node_modules/expo-modules-jsi/apple/Package.swift` 的
`swiftLanguageModes: [.v6]` 改成 `.v5` —— 会换来两个新错误：

- `JavaScriptRuntime.swift:439`: `'$' is not a valid digit in integer literal`
  （Swift 正则字面量在 v5 模式需要 `-enable-bare-slash-regex`）
- `JavaScriptPromise.swift:59` 依旧报错

### 正确做法（已自动化）

`scripts/patch-ios-node-modules.mjs` 会做两处最小改动：

1. `JavaScriptObject.swift` —— 把裸指针 `slot` 装进 `@unchecked Sendable` 的
   `EncodedValueSlot` 盒子，闭包里改用 `slot.pointer`，绕开 region-based isolation。
2. `JavaScriptPromise.swift` —— 给 `LongLivedState` 补一个显式的
   `nonisolated init() {}`，让非隔离存储初始化器能构造它。

`package.json` 的 `postinstall` 已挂上这个脚本，`npm install` 之后自动执行，
**幂等**，已打过就跳过。手动执行：

```bash
cd APP && node scripts/patch-ios-node-modules.mjs
```

注意 `node_modules/` 在 `.gitignore` 里，所以补丁本身不能提交，
必须靠这个脚本在每次安装后重建 —— 这也是它存在的理由。

---

## 五、Podfile 依赖

`Podfile` 走 CocoaPods 路线（`use_expo_modules!`），首次 `pod install` 需要联网拉 112 个 pod。
如果 `pod install` 报 `cannot load such file -- kconv`，是 Ruby 3.4 把 `kconv` 移出标准库导致的，
`Gemfile` 里已经加了 `gem 'nkf'` 兜底。

```bash
# 沙箱/受限环境里 pod install 默认会去写 ~/Library/Caches/CocoaPods 而失败：
CP_HOME_DIR=$(pwd)/.cocoapods pod install
```

---

## 六、本机权限坑（重要）

Xcode 默认把 DerivedData、日志、SwiftPM 缓存都写在 `~/Library/Developer/Xcode/`。
在受限沙箱（workspace-write）里直接跑 `xcodebuild` / `npx expo run:ios` 会以这种形式失败：

```
Couldn't create workspace arena folder '~/Library/Developer/Xcode/DerivedData/app-...':
Unable to write to info file ... info.plist
Error saving log: NSPOSIXErrorDomain Code=1 "Operation not permitted"
```

注意这种情况 **`grep 'error:'` 是 0 条**，看起来「没报错但 BUILD FAILED」——别误判成代码问题。两个解法：

1. 给构建进程完整磁盘访问（`danger-full-access`），或者
2. 把 DerivedData 指到工程目录里：`-derivedDataPath .derived/release`
   （`.derived` 和 `.cocoapods` 已经加进 `.gitignore`）。

同理，`expo-modules-macros` 的 Swift 宏插件需要写自己的临时沙箱目录，
权限不足时会报 `external macro implementation type 'ExpoModulesMacros.RecordMacro'
could not be found ... produced malformed response` —— 那不是宏代码坏了，还是权限。

---

## 七、Xcode 升级后先接受许可协议

Xcode 大版本升级（例如 26.2 → 27.2）后，旧的许可记录会对不上新版本，
之后**所有** `xcrun` / `xcodebuild` 调用都会以 exit code 69 失败，包括
`simctl`。`npx expo run:ios` 只会转述成一句很误导人的话：

```
Unable to run simctl:
Error: xcrun simctl help exited with non-zero code: 69
CommandError: xcrun is not configured correctly.
Ensure `sudo xcode-select --reset` works before running this command again.
```

这跟 `xcode-select` 无关，`sudo xcode-select --reset` 修不好。真正的判断依据：

```bash
xcodebuild -checkFirstLaunchStatus   # exit 69 = 协议没接受
defaults read /Library/Preferences/com.apple.dt.Xcode | grep -i agreed
# 版本号和当前 Xcode 不一致就是没接受
```

解法是接受协议（需要管理员密码，只能用你自己的终端跑）：

```bash
sudo xcodebuild -license accept       # 或 sudo xcodebuild -license 逐条看
sudo xcodebuild -runFirstLaunch       # 顺带装缺失的组件
```

也可以 `open -a Xcode`，图形界面会直接弹「Agree」对话框，点一下效果相同。
接受之后 `xcodebuild -checkFirstLaunchStatus` 返回 0，simctl 立刻恢复。
