# 护花使者 APP - React Native 移动端

护花使者移动端应用，采用 React Native + Expo 开发，支持 iOS 和 Android 双平台。

## 技术栈

| 技术 | 用途 |
|------|------|
| React Native 0.74 | 跨平台框架 |
| Expo SDK 51 | 开发工具链 |
| TypeScript | 类型安全 |
| Axios | HTTP 请求 |
| React Navigation | 导航 |
| expo-notifications | 推送通知 |
| jpush-react-native | 极光推送 |

## 项目结构

```
APP/
├── src/
│   ├── components/        # 可复用组件
│   │   └── Icon.tsx      # 图标组件
│   ├── screens/          # 页面组件
│   │   ├── HomeScreen.tsx      # 首页
│   │   ├── IdentifyScreen.tsx  # 植物识别
│   │   ├── DiagnosisScreen.tsx # 病虫害诊断
│   │   ├── GardenScreen.tsx    # 我的花园
│   │   ├── DiaryScreen.tsx     # 植物日记
│   │   ├── StoreScreen.tsx     # 商城
│   │   ├── ProfileScreen.tsx   # 个人中心
│   │   └── ...
│   ├── navigation/        # 导航配置
│   │   └── AppNavigator.tsx
│   ├── services/          # API 服务
│   │   ├── config.ts           # API 配置
│   │   ├── auth.ts             # 认证服务
│   │   ├── plantService.ts     # 植物 API
│   │   └── ...
│   ├── constants/          # 常量配置
│   │   └── theme.ts        # 主题颜色
│   └── types/              # 类型定义
├── ios/                   # iOS 原生配置
├── android/               # Android 原生配置
├── assets/                # 静态资源
│   ├── images/            # 图片资源
│   └── icons/             # 图标资源
└── package.json
```

## 环境要求

| 依赖 | 版本/说明 | 只做哪件事时需要 |
| --- | --- | --- |
| Node.js | 18+ | 全部 |
| Xcode | 26 或更新（含 Command Line Tools） | iOS 编译 |
| CocoaPods | 1.15+ | iOS 依赖 |
| JDK | **17** | Android 编译 |
| Android SDK | 含 NDK、platform-tools | Android 编译 |
| Apple ID | 免费个人团队即可 | iOS 真机 |
| Expo 账号 | 仅用 EAS 云构建时才需要 | 可选 |

**不需要 Expo 账号也能出 Android release 包，也不需要 `eas login`。**
iOS 因为必须由 Apple 签名，没有「完全脱离账号」的方式，但免费 Apple ID 足以装到自己的手机上。

## 快速开始

### 安装依赖

```bash
cd APP

# 安装项目依赖
npm install

# 或使用 yarn
yarn install
```

### 开发调试

本项目支持三种开发模式：

#### 方式一：Expo Go（仅 UI 预览，不支持 Android 远程推送）

> ⚠️ 自 SDK 53 起，Expo Go 移除了 Android 远程推送（Remote Push）能力。用 Expo Go 打开本项目时，控制台会出现
> `expo-notifications: Android Push notifications ... was removed from Expo Go` 警告，`getExpoPushTokenAsync` 也会失败。
> 只调试界面时可以用 Expo Go；要联调服务器推送，请使用下面的「方式二：开发构建（Development Build）」。

```bash
cd APP

# 启动 Expo 开发服务器
npm start
# 或
npx expo start

# 在终端中选择：
# - i: 打开 iOS 模拟器
# - a: 打开 Android 模拟器
# - q: 显示二维码，手机扫码
```

**优点**：
- 无需等待原生构建
- 支持热重载 (Hot Reloading)
- 快速迭代开发
- iOS/Android 真机扫码即可调试

**手机扫码调试**：
1. 手机安装 Expo Go (App Store / 应用市场)
2. 确保手机和电脑在同一网络
3. 运行 `npm start` 后扫码

#### 方式二：开发构建（Development Build，推送联调必须）

本项目已经执行过 `expo prebuild`（`android/`、`ios/` 均已生成），可以直接编译原生开发包：

```bash
cd APP

# 1) 安装开发客户端（只需一次）
npx expo install expo-dev-client

# 2) 编译并安装到已连接的 Android 真机 / 模拟器
npx expo run:android

# 或安装到 iOS 真机
npx expo run:ios
```

Android 远程推送还需要 FCM 配置（详见下方「推送通知」）：

1. 在 [Firebase 控制台](https://console.firebase.google.com/) 创建项目，添加 Android 应用，包名填 `com.flowerguardian.app`
2. 下载 `google-services.json`，放到 `APP/android/app/google-services.json`
3. 重新执行 `npx expo run:android` 或重新打包（见「Android 打包后收不到通知」）

#### 方式三：React Native CLI + Metro

```bash
cd APP

# 启动 Metro bundler
npm start
# 或
npx react-native start

# 清除缓存后启动
npx react-native start --reset-cache
```

**运行 APP**：

```bash
# iOS 模拟器（需要 Xcode 配置）
npx react-native run-ios

# 指定模拟器
npx react-native run-ios --simulator="iPhone 16"

# Android 模拟器
npx react-native run-android
```

**查看可用模拟器**：
```bash
xcrun simctl list devices available
```

### iOS 真机调试

#### 一次性准备

| 项目 | 要求 | 怎么查 |
| --- | --- | --- |
| Xcode | 已安装，且**许可协议已接受** | `xcodebuild -checkFirstLaunchStatus` 返回 0 |
| 签名身份 | Xcode 里登录了 Apple ID（免费个人团队即可） | `security find-identity -v -p codesigning` |
| 设备 | 数据线连着，且信任这台 Mac | `xcrun devicectl list devices` 里状态是 `available` |
| 开发者模式 | iPhone 上打开 | 设置 → 隐私与安全性 → 开发者模式 |

#### 命令

```bash
cd APP

# 交互式运行（会列设备让你选，必须在终端里跑）
npx expo run:ios --device
```

不想交互就手动两步走，更可控：

```bash
cd APP

# 1) 编译出真机 Debug 包（签名材料由 Xcode 自动生成）
xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Debug \
  -destination 'platform=iOS,id=<设备UDID>' \
  -allowProvisioningUpdates \
  -derivedDataPath .derived/device build

# 2) 安装到手机
xcrun devicectl device install app --device <设备UDID> \
  .derived/device/Build/Products/Debug-iphoneos/app.app
```

装好之后从桌面图标启动，Metro 在跑就会热更新——这就是「像 Metro 一样、但不是 Expo Go」的形态。
更多细节（Release 包、EAS、Swift 6 补丁、Xcode 许可协议坑）见 `docs/ios-native-build.md`。

#### 免费个人团队的两个限制（本项目已绕开）

1. **推送能力不可用**：免费团队不支持 Push Notifications，带 `aps-environment` 的
   entitlements 会直接让安装失败。所以 Debug 配置用的是
   `ios/app/app.debug.entitlements`（空 dict），Release 才用带推送的
   `ios/app/app.entitlements`。本地通知（浇水提醒）不受影响。
2. **Bundle ID 必须唯一**：`com.flowerguardian.app` 已被占用时，Debug 配置改用
   `com.flowerguardian.a8z45rzg7l`（团队 ID 后缀），Release 仍保留原 Bundle ID。

#### 装完打不开？先信任证书

免费团队签出来的 App，第一次启动会被系统拦下：

```
FBSOpenApplicationServiceErrorDomain error 1 / RequestDenied
Security: ... its profile has not been explicitly trusted by the user
```

到手机上点一次就好，命令行无法代劳：

> 设置 → 通用 → VPN 与设备管理 → 开发者 App → 选择你的 Apple ID → 信任

#### 红屏 `No script URL provided`

说明 App 壳起来了但没找到 Metro。检查顺序：

1. Metro 是否在跑：`curl http://127.0.0.1:8081/status` 返回 `packager-status:running`
2. 手机和 Mac 是否同一 Wi-Fi（本机实测 Mac 为 `172.20.10.6`）
3. 让 App 指向正确的 Metro 地址，二选一：
   - App 内摇一摇 → Configure Bundler → 填 `<Mac 局域网IP>:8081`
   - 或者启动时带参数：
     ```bash
     xcrun devicectl device process launch --device <UDID> \
       com.flowerguardian.a8z45rzg7l -- -RCT_jsLocation 172.20.10.6:8081
     ```

### Android 真机调试

```bash
cd APP

# 编译 Debug 包并装到已连接的设备（会自动启动 Metro）
npx expo run:android

# 只装不重新编译
cd android && ./gradlew installDebug
```

**真机配置**：
1. 开启手机开发者模式
2. 启用 USB 调试
3. 用 USB 连接电脑
4. 手机弹出「允许 USB 调试」确认（勾选「一律允许」省事）

**验证连接**：

```bash
adb devices          # 状态必须是 device，不是 unauthorized
adb reverse tcp:8081 tcp:8081   # 让手机通过 USB 访问电脑的 Metro
```

`adb reverse` 很关键：有了它，手机不需要和电脑同一 Wi-Fi，也不会因为 IP 变化红屏。
`npx expo run:android` 会自动做这一步；手动 `gradlew installDebug` 之后要自己执行。

**无线调试**：
```bash
# 先 USB 连接并确认 adb devices 正常，然后
adb tcpip 5555

# 拔掉数据线，再
adb connect <手机IP>:5555

# 查看手机 IP：设置 → 关于手机 → 状态
```

## 配置说明

### API 地址配置

开发模式默认无需修改源码：App 会自动读取运行 Metro 的电脑 IP，拼成
`http://<电脑IP>:8000`；Android 模拟器会自动把 `localhost` 换成 `10.0.2.2`。

需要指定其他后端时，在 `APP/.env.local`（优先级更高）或 `APP/.env` 中覆盖（两者都不提交）：

```bash
# 必须是纯 origin，不带 /api，也不要带尾斜杠
EXPO_PUBLIC_API_BASE_URL=http://124.223.106.111

# 可选：自动推导主机时使用的端口，默认 8000
EXPO_PUBLIC_API_PORT=8000
```

加载顺序由 `@expo/env` 决定：`.env.production.local` → `.env.local` → `.env.production` → `.env`，
同名变量先出现的胜出，所以 `.env.local` 会盖掉 `.env`。

优先级：`EXPO_PUBLIC_API_BASE_URL` > 开发机 Metro 地址 > `src/services/config.ts:13` 的兜底地址。
自动推导只适用于 Metro 的 LAN 模式；使用 `--tunnel` 或远程 Metro 时请显式指定。
修改后需重启 Metro（`npx expo start -c`）；release 包在构建时固化该值，改完必须重新构建。

| 运行环境 | API 地址 |
|---------|----------|
| 后端部署在云服务器 | 写 web 入口，如 `http://124.223.106.111`（80 端口）。**不要写 `:8000`**：backend 的 8000 不映射到宿主机，只有 web 的端口对外 |
| iOS 模拟器 | 自动取 Mac 的局域网 IP，或显式指定 |
| iOS 真机 | 同上，但后端是明文 HTTP 时还需放行 ATS，见下 |
| Android 模拟器 | 自动映射到 `10.0.2.2`（主机 localhost） |
| Android 真机 | 自动取电脑局域网 IP，或后端服务器实际 IP/域名 |

#### 明文 HTTP（http:// 而非 https://）放行

开关写在**原生工程**里，不在 `app.json`。`app.json` 的 `ios.infoPlist` 只在 `expo prebuild` 时
写进原生工程一次，而本项目直接使用已提交的 `ios/`、`android/` 目录，所以改 `app.json` 不生效。

**Android**：`android/app/src/main/AndroidManifest.xml:18` 的 `android:usesCleartextTraffic="true"`，
debug 和 release 都继承，默认就能连 HTTP，无需改动。

**iOS**：`ios/app/Info.plist` 的 `NSAppTransportSecurity`。这里有三个坑：

1. `NSAllowsLocalNetworking` 只豁免局域网私网地址（`192.168.x`、`10.x`、`172.16-31.x`、`.local`），
   **公网 IP 不在豁免范围**，光靠它会报 `NSURLErrorDomain -1022`。
2. 更关键的是：**iOS 10 起，字典里只要出现 `NSAllowsLocalNetworking`，`NSAllowsArbitraryLoads`
   就会被系统忽略并按 `NO` 处理**（Apple 文档原文：the value of `NSAllowsArbitraryLoads` key is
   ignored—and the default value of `NO` used instead）。两个键同时写，等于 ATS 仍然全开。
   所以必须**删掉 `NSAllowsLocalNetworking`**。
3. 当前配置用 `NSExceptionDomains` 精确放行了后端 IP 和花盆配网热点 `192.168.4.1`：

```xml
<key>NSAppTransportSecurity</key>
<dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
    <key>NSExceptionDomains</key>
    <dict>
        <key>124.223.106.111</key>
        <dict>
            <key>NSExceptionAllowsInsecureHTTPLoads</key>
            <true/>
            <key>NSIncludesSubdomains</key>
            <true/>
        </dict>
    </dict>
</dict>
```

换后端 IP 时记得同步改这里（或改用域名）。`Info.plist` 编译进二进制，改完必须重新编译安装，
热更新无效。后端上 HTTPS 后把 `NSAllowsArbitraryLoads` 改回 `false` 并删掉例外域。

### 应用图标配置

替换 `assets/` 目录下的图片文件：

| 文件 | 推荐尺寸 | 用途 |
|------|---------|------|
| `icon.png` | 1024x1024 | 应用图标 |
| `adaptive-icon.png` | 1024x1024 | Android 自适应图标 |
| `favicon.png` | 48x48 | 网页图标 |
| `splash-icon.png` | 1284x2778 | 启动页图标 |

### 启动页配置

编辑 `app.json` 中的 `splash` 配置：

```json
"splash": {
  "image": "./assets/splash-icon.png",
  "resizeMode": "contain",
  "backgroundColor": "#f46"
}
```

修改后重新生成原生项目：
```bash
npx expo prebuild --clean
```

## 打包发布

本项目支持**两条完全独立的打包路线**，按需选一条即可，互不依赖：

| 路线 | 需要账号 | 需要联网到 | 适合 |
| --- | --- | --- | --- |
| 本地 Gradle / xcodebuild | 无（iOS 仅需 Apple ID） | Maven / Gradle 仓库 | 日常出包、自测、内部分发 |
| EAS Build（云端） | Expo 账号 | Expo 服务器 | 不想装 Xcode/SDK，或给非开发者出包 |

下面先讲本地路线（推荐，可控、可离线、不排队）。

### Android 打包（本地构建，不依赖 EAS）

**结论先说：Android 的 release 包完全可以在本机打出来，不需要 `eas login`、不需要 Expo 账号、
不需要任何云服务。** 只有想用 EAS Build 时才需要登录。

#### 前置条件

```bash
java -version                 # 需要 JDK 17
echo $ANDROID_HOME            # 需要 Android SDK，本机为 ~/Library/Android/sdk
ls $ANDROID_HOME/ndk          # RN 新架构需要 NDK（本机 27.1.12297006）
```

`android/local.properties` 不存在时，Gradle 会读 `ANDROID_HOME` 环境变量；两者都没有会报
`SDK location not found`。写一个也行：

```properties
sdk.dir=/Users/<你>/Library/Android/sdk
```

#### 调试 APK

```bash
cd APP/android
./gradlew assembleDebug
# 输出：android/app/build/outputs/apk/debug/app-debug.apk
```

#### 正式签名的 release APK / AAB

签名配置已经写进 `android/app/build.gradle`，规则是：

- 存在 `android/keystore.properties` → 用正式密钥签名；
- 不存在 → **自动退回 debug 签名**，仍然能出包、能装、能跑，只是不能上架。

所以「先跑起来」什么都不用配：

```bash
cd APP/android
./gradlew assembleRelease        # APK
./gradlew bundleRelease          # AAB，上架 Google Play 用
```

输出位置：

- APK：`android/app/build/outputs/apk/release/app-release.apk`
- AAB：`android/app/build/outputs/bundle/release/app-release.aab`

#### 包体积

`android/gradle.properties` 里有几个直接影响 release 包体积的开关：

| 属性 | 值 | 作用 |
| --- | --- | --- |
| `reactNativeArchitectures` | `armeabi-v7a,arm64-v8a` | 只打真机架构。x86/x86_64 只服务模拟器，会多占约 50MB |
| `android.enableMinifyInReleaseBuilds` | `true` | R8 代码压缩 |
| `android.enableShrinkResourcesInReleaseBuilds` | `true` | 剔除无人引用的资源 |
| `android.enableBundleCompression` | `true` | JS bundle 压进 APK，而不是原样 Stored |
| `expo.gif.enabled` | `false` | 项目里没有 GIF 资源，省掉 Fresco 的 `libgifimage.so` |

实测体积（`arm64-v8a` + `armeabi-v7a`）：release APK 48.5MB，AAB 38.3MB。
AAB 上传 Google Play 后会按架构和屏幕密度再拆，用户实际下载通常在 25–30MB。

**要在模拟器上跑**，用命令行临时覆盖架构，不要改回 gradle.properties：

```bash
./gradlew assembleDebug -PreactNativeArchitectures=x86_64
```

> `expo-camera` 的条码扫描（ML Kit `libbarhopper_v3.so`，每架构约 3–5MB）**不能关**：
> `src/screens/PotScanScreen.tsx` 靠 `barcodeScannerSettings` 扫花盆二维码。
> 注意：Expo SDK 58 把各 expo 模块聚合成 `:expo` 工程编译，`expo-camera/android/build.gradle`
> 里那两个 `expo.camera.*-enabled` 开关**不会生效**（实测加 `-P` 也去不掉依赖），别再试了。
> 真要砍只能改 `node_modules` 或用 patch-package，代价大于收益。

要正式签名时，生成一次密钥（**生成后务必自己备份，丢了就再也无法更新同一个 App**）：

```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore android/app/release.keystore \
  -alias flowerguardian \
  -keyalg RSA -keysize 2048 -validity 10000
```

然后在 `APP/android/keystore.properties`（已被 `.gitignore` 忽略，不会入库）写：

```properties
storeFile=app/release.keystore
storePassword=你的密码
keyAlias=flowerguardian
keyPassword=你的密码
```

再执行一次 `./gradlew assembleRelease` 就是正式签名的包了。

> ⚠️ 不要用 `npx expo run:android --variant release` 当发布流程：它会把 release 包直接装到
> 已连接设备并尝试启动，属于「本机试跑」，不是「产出可分发文件」。

#### release 包连的是哪个后端

`EXPO_PUBLIC_API_BASE_URL` 在**构建时**就被打进 JS bundle，运行期改不了。
所以打 release 包之前先确认 `APP/.env`（或优先级更高的 `APP/.env.local`）里写的是真实服务器地址：

```bash
cd APP/android
./gradlew clean                # 换过 env 建议 clean，避免用到旧 bundle
./gradlew assembleRelease
```

> ⚠️ `APP/.env` 被 `APP/.gitignore:45` 忽略。换一台机器 clone 下来直接打包时，这个文件不存在，
> 会退回 `APP/src/services/config.ts` 的兜底地址（`http://124.223.106.111`，即部署机的 80 端口）。
> 之所以不再用开发机局域网 IP 兜底：release 包没有 Metro 的 hostUri，局域网 IP 在别人手机上连不通，
> 包能装但一联网就报错、推送也全部静默失效。要指向别的服务器，仍在构建机上放好 `.env`。

> ⚠️ `versionCode` / `versionName` 写死在 `android/app/build.gradle:95-96`。每次发新包必须把
> `versionCode` 加一，否则手机上会提示「应用未安装」（同版本号不能覆盖安装）。

#### release 包闪退，debug 正常

`android/gradle.properties:32` 开了 `android.enableMinifyInReleaseBuilds=true`（R8 代码压缩），
而 `android/app/proguard-rules.pro` 只 keep 了 reanimated 和 turbomodule。若 release 一启动就闪退，
先排除压缩因素：

```bash
cd APP/android
./gradlew assembleRelease -Pandroid.enableMinifyInReleaseBuilds=false
```

确认是 R8 剥掉了反射调用的类后，再往 `proguard-rules.pro` 补规则，不要直接把开关永久关掉。

#### 安装到手机

```bash
# USB 安装
adb install -r android/app/build/outputs/apk/release/app-release.apk

# 或把 APK 发到手机上直接点开安装（需允许「安装未知来源应用」）
```

#### 常见失败

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `SDK location not found` | 没配 `ANDROID_HOME` / `local.properties` | 见上面「前置条件」 |
| `Could not resolve com.android.tools.build:gradle` | 访问不到 `dl.google.com`（公司网络/代理） | 挂代理，或改用国内 Maven 镜像 |
| `Gradle wrapper ... Operation not permitted` | 沙箱/权限限制写 `~/.gradle` | 指定 `GRADLE_USER_HOME` 到可写目录 |
| 首次构建极慢 | 要下载 Gradle 发行版 + 全部依赖（数 GB） | 耐心等一次，之后走缓存 |
| release 一启动就闪退 | R8 压缩剥掉了反射调用的类 | 见上一节「release 包闪退」 |
| 提示「应用未安装」 | `versionCode` 没加一，与已装版本冲突 | 改 `android/app/build.gradle:95` |
| 装好后连不上后端 | 构建机上没有 `.env`，打进了兜底局域网地址 | 放好 `.env` 后 `./gradlew clean` 重打 |

### iOS 打包

和 Android 不同，**iOS 必须签名，而签名只能由 Apple 签**——所以 iOS 没有「完全脱离账号」的
打包方式。免费 Apple ID 可以出真机包，但证书 7 天过期、不能上架；要长期/上架就必须有付费开发者账号。

#### 方案对比

| 方案 | 需要账号 | 产物 | 适合 |
| --- | --- | --- | --- |
| Debug 构建 + Metro | 免费 Apple ID | `.app`（连电脑的 Metro） | 自己开发调试 |
| Release 构建 | 免费 Apple ID | `.app`（JS 已内嵌，离线可跑） | 给朋友装、自己演示 |
| Archive → IPA (Ad Hoc) | **付费**开发者账号 | `.ipa` | 内测分发 |
| EAS Build | 付费 + Expo 账号 | `.ipa` | 不想碰 Xcode |

#### 一、Release 构建（离线包，免费账号可做）

Debug 包依赖 Metro，Release 包把 JS 打进 `main.jsbundle`，断网也能跑：

```bash
cd APP

# 模拟器 Release（不需要签名）
xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Release -sdk iphonesimulator \
  -derivedDataPath .derived/release build
# 产物：.derived/release/Build/Products/Release-iphonesimulator/app.app

# 真机 Release（需要签名）
xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Release \
  -destination 'platform=iOS,id=<设备UDID>' \
  -allowProvisioningUpdates \
  -derivedDataPath .derived/release-device build
```

> 沙箱/受限环境下 `xcodebuild` 会因为没有权限写 `~/Library/Developer/Xcode/DerivedData` 和
> SwiftPM 缓存而失败，报错可能是 `Error saving log: NSPOSIXErrorDomain Code=1` 甚至看起来像
> 「宏插件找不到」。用 `-derivedDataPath` 指到工程目录里，或给终端完全磁盘访问权限。

#### 二、Archive 出 IPA（需要付费账号）

```bash
cd APP

xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Release \
  -archivePath ./build/app.xcarchive \
  -allowProvisioningUpdates \
  archive

xcodebuild -exportArchive \
  -archivePath ./build/app.xcarchive \
  -exportOptionsPlist ios/ExportOptions.plist \
  -exportPath ./build
```

`ExportOptions.plist` 里的 `method` 决定分发方式：`app-store` / `ad-hoc` / `enterprise` / `development`。
**仓库里目前没有这个文件**，需要自己建，最少长这样：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>ad-hoc</string>
  <key>teamID</key><string>A8Z45RZG7L</string>
  <key>signingStyle</key><string>automatic</string>
</dict>
</plist>
```

也可以走 GUI：Product → Archive → Organizer → Distribute App。

### Expo EAS Build（云端打包，可选）

只有在**不想在本地装 Xcode/SDK**、或要给非开发者出包时才需要。它需要 Expo 账号并登录，
和上面的本地构建是两条独立路线——本项目两条都支持，本地构建不需要 EAS。

```bash
npm install -g eas-cli
eas login                    # 这一步才需要账号
eas build:configure

eas build --platform ios --profile preview
eas build --platform android --profile preview
```

`eas.json` 里已配好三个 profile：`development`（developmentClient，需要先
`npx expo install expo-dev-client`）、`preview`（内部分发）、`production`（自动递增版本号）。

详细文档：https://docs.expo.dev/build/setup/

## 推送通知

### 配置

#### Expo Push

APP 已集成 expo-notifications，登录后会把 Expo Push Token 注册到后端（`/api/users/push-token`）。SDK 53+ 的 Android 远程推送**无法在 Expo Go 中工作**，必须满足：

| 平台 | 必需条件 |
| --- | --- |
| Android | 开发构建（Development Build）+ `android/app/google-services.json`（FCM），或在 EAS 上传 FCM V1 凭证 |
| iOS | 开发构建 / 正式包 + APNs 凭证（EAS 构建时上传 Push Key） |

未配置时 APP 仍可使用**本地通知**（浇水提醒等），只是收不到服务端推送；代码中已对 Expo Go 做降级处理。

#### 通知上的「今日不再提醒」按钮

- 按钮由 expo-notifications 的通知分类 `alert_actions` 提供，action id 为 `mute_today`，注册在 `notificationService.initialize()` 里（`Platform.OS !== "web"` 时）；分类字段用的是 `buttonTitle`（expo-notifications 58 的类型里没有 `title`）。
- 只有告警类通知（`device_alert` / `plant_dryness` / `plant_environment`）会挂这个分类；浇水、施肥等提醒永远不带按钮，也不会被静音。
- 点击后 `alertMute.muteAlertsToday()` 先把「本地当天 23:59:59」写进 AsyncStorage，再 `POST /api/users/alert-mute` 同步给后端；网络失败只 warn，本机静音照样生效。
- `opensAppToForeground: true` 是刻意的：App 被杀时后台动作不会执行 JS，只有回到前台才能写静音。冷启动那一次点击由 `getLastNotificationResponseAsync()` 回收，处理完 `clearLastNotificationResponseAsync()`，不会重复触发。
- 远程推送上的按钮同样生效，依赖后端把 Expo payload 的 `categoryId` 设为 `alert_actions`。

#### Android 打包后收不到通知：三个必查项

打包（`npm run build:android:apk` / EAS）不同于开发构建，下面任何一项缺失都会导致「后台收不到推送」：

1. **FCM 配置 (`google-services.json`)**
   - 在 [Firebase 控制台](https://console.firebase.google.com/) 新建项目 → 添加 Android 应用，包名必须是 `com.flowerguardian.app`；
   - 下载 `google-services.json`，放到 `APP/android/app/google-services.json`（该文件含项目密钥，**不要入库**）；
   - `app.config.ts` 与 `android/{,app/}build.gradle` 已做**存在性判断**：有文件才注入
     `googleServicesFile` / `com.google.gms.google-services` 插件，没有文件照常构建（只是没有远程推送）。
   - 注意 `npx expo prebuild` 会重写 `android/` 目录（上面的 gradle 判断会被覆盖），
     但 `app.config.ts` 的条件注入仍然生效，重新 prebuild 后照样只会"有文件才启用"。
   - 缺文件时的典型报错：`Unable to get Firebase Messaging instance. Did you configure googleServicesFile path in app config?`
     —— 现在 `notificationService` 会识别这句话并一次性关闭远程推送（`console.warn`），不再每次回前台刷 ERROR。
   - **还有一步容易漏**：后端发的是 Expo Push API，Expo 自己还要有 FCM V1 凭证才能把消息转给 Google。
     用 `eas credentials -p android` → 选项目 → `Push Notifications: Manage your FCM V1 service account key`，
     上传 Firebase 项目设置里「服务账号 → 生成新的私钥」下载的 JSON。没上传时 App 能拿到 token、
     后端也显示发送成功，但 Expo 侧会回 `MismatchSenderId` / `InvalidCredentials`，通知照样不弹。

2. **API 地址必须是生产地址**
   - release 包没有 Metro `hostUri`，地址只来自 `EXPO_PUBLIC_API_BASE_URL` 或 `src/services/config.ts` 的 `fallback`；
   - 部署机只有 **80 端口**对外开放，`:8000` 不映射到宿主机，所以必须写 `http://124.223.106.111`（不带端口、不带 `/api`）；
   - 开发机的局域网 IP（如 `172.20.10.6`）在别人手机上连不通，会导致 WS 与 REST 全部失败，看起来就像「推送坏了」。

3. **重新打包**
   - 改完上述配置必须重新执行 `npm run build:android:apk`；旧的 APK 里已经固化了旧地址与旧配置。

验证方法：安装后在 App 内登录，后端 `users.expo_push_token` 应更新为 `ExponentPushToken[...]`；
再在管理后台 / 设备详情触发一次告警，真机锁屏应收到通知。

> iOS 模拟器不支持 APNs，Android 模拟器不支持 FCM；**远程推送只能在真机验证**。
> 前台弹窗（WebSocket → 本地通知）在模拟器上可验证，不依赖上述任何配置。

#### JPush（极光推送）

1. 在 [极光控制台](https://www.jiguang.cn/) 创建应用
2. 获取 App Key 和 Master Secret
3. 配置到后端 `.env`

### 测试推送

```bash
cd ../backend

# 发送每日提醒
python3 -c "from app.tasks.reminder_tasks import send_daily_reminders; import asyncio; asyncio.run(send_daily_reminders())"

# 发送逾期提醒
python3 -c "from app.tasks.reminder_tasks import send_overdue_reminders; import asyncio; asyncio.run(send_overdue_reminders())"
```

## 常见问题

### Metro 缓存问题

```bash
# 清除缓存
npx react-native start --reset-cache

# 或删除 node_modules 后重新安装
rm -rf node_modules
npm install
```

### iOS 构建失败

#### A. `No profiles for 'com.flowerguardian.app' were found`（签名问题，最常见）

完整报错：

```
❌  No profiles for 'com.flowerguardian.app' were found: Xcode couldn't find any iOS App
Development provisioning profiles matching 'com.flowerguardian.app'. Automatic signing is
disabled and unable to generate a profile. To enable automatic signing, pass
-allowProvisioningUpdates to xcodebuild. (in target 'app' from project 'app')
```

**这句话包含两个独立的问题，必须两个都解决**，只解决一个还是会报同样的错：

| 问题 | 含义 | 解决 |
| --- | --- | --- |
| `Automatic signing is disabled` | 工程的 build settings 里没有 `CODE_SIGN_STYLE = Automatic`，Xcode 认为你只想手动签名 | 给 target 加 `CODE_SIGN_STYLE = Automatic` |
| 没传 `-allowProvisioningUpdates` | 命令行构建默认**不允许联网**去 Apple 那边创建/下载 profile | 命令里加这个参数 |

**为什么会出现**：`npx expo prebuild` 生成的工程里，Debug/Release 两个配置都没有写
`CODE_SIGN_STYLE`。GUI 里勾一下「Automatically manage signing」Xcode 会替你写进
`project.pbxproj`，但纯命令行构建不会，于是就撞上这个报错。

**本项目的修法（已提交，`ios/app.xcodeproj/project.pbxproj`）**：

```
// Debug 配置（13B07F94）与 Release 配置（13B07F95）各加一行
CODE_SIGN_STYLE = Automatic;
```

命令行里则始终带上 `-allowProvisioningUpdates`：

```bash
xcodebuild -workspace ios/app.xcworkspace -scheme app \
  -configuration Debug \
  -destination 'platform=iOS,id=<设备UDID>' \
  -allowProvisioningUpdates \
  -derivedDataPath .derived/device build
```

用 `npx expo run:ios --device` 时它内部已经带了这个参数，不用自己加。

**检查现状**：

```bash
grep -n "CODE_SIGN_STYLE\|PRODUCT_BUNDLE_IDENTIFIER" ios/app.xcodeproj/project.pbxproj
security find-identity -v -p codesigning     # 至少要有 1 个 Apple Development 身份
```

#### B. `Personal development teams ... do not support the Push Notifications capability`

免费个人团队没有推送能力，而 `ios/app/app.entitlements` 里有 `aps-environment`。
本项目把 Debug 配置的 entitlements 换成了空的 `ios/app/app.debug.entitlements`，
Release 才用带推送的原文件。自己新建 target 时注意别把两者搞混。

#### C. `Failed Registering Bundle Identifier ... is not available`

`com.flowerguardian.app` 这个 App ID 已经绑在别人的团队上，你的团队注册不了。
本项目 Debug 配置改用 `com.flowerguardian.a8z45rzg7l`（团队 ID 后缀）绕开，
Release 保持原 ID。换团队时把后缀改成你自己的 Team ID 即可：

```bash
# 查自己的 Team ID
security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject
```

#### D. `xcrun simctl ... exited with non-zero code: 69`

**不是 xcode-select 的问题**（Expo 的报错提示会误导你）。真实原因几乎总是
**Xcode 升级后许可协议没接受**：

```bash
xcodebuild -checkFirstLaunchStatus      # 返回 69 = 没接受
defaults read /Library/Preferences/com.apple.dt.Xcode | grep -i agreed
```

`IDEXcodeVersionForAgreedToGMLicense` 的版本号和当前 Xcode 对不上就是没接受。解决：

```bash
sudo xcodebuild -license accept        # 或直接 open -a Xcode 点 Agree
```

接受之后所有 `xcrun` / `simctl` / `xcodebuild` 立刻恢复。

#### E. CocoaPods 相关

```bash
cd ios

pod install                            # 常规
rm -rf Pods Podfile.lock && pod install  # 彻底重装

# Ruby 3.4 下可能报 cannot load such file -- kconv
# 项目 Gemfile 里已加 gem 'nkf'；也可以用系统 pod：
CP_HOME_DIR=$(pwd)/../.cocoapods /usr/bin/pod install
```

#### F. `sending 'slot' risks causing data races`（expo-modules-jsi）

Xcode 26+/Swift 6.2+ 编译 `expo-modules-jsi` 会失败，这是上游包的并发标注问题。
项目已用 `APP/scripts/patch-ios-node-modules.mjs` 在 `npm install` 后自动打补丁
（`postinstall` 钩子）。**不要**把 `Package.swift` 的 `swiftLanguageModes` 降到 `.v5`，
那样只会换出别的错误。细节见 `docs/ios-native-build.md`。

### Android 构建失败

```bash
cd android

# 清理并重新构建
./gradlew clean
./gradlew assembleDebug
```

常见原因见上面「Android 打包」的失败对照表：SDK 路径没配、`dl.google.com` 不可达、
`~/.gradle` 不可写、首次构建要下几 GB 依赖。

### 网络请求失败

1. 检查 API_BASE_URL 配置是否正确
2. 确保后端服务已启动
3. 检查手机和电脑网络是否互通
4. iOS 真机需要使用 HTTPS 或配置 HTTP 白名单

## 主要功能页面

| 页面 | 功能描述 |
|------|----------|
| 首页 | AI 植物识别、病虫害诊断、天气小贴士 |
| 花园 | 管理我的植物、养护提醒 |
| 百科 | 植物知识库 |
| 商城 | 商品浏览购买 |
| 我的 | 个人中心、设置 |

## 许可证

MIT License

---

*文档最后更新：2026-12-03*
