# 花盆二维码配网与植物样式闭环设计

- 日期：2026-11-29
- 状态：已批准
- 范围：App（Expo/React Native）、后端（FastAPI）、固件（ESP32-S3 Arduino）、二维码贴纸工具
- 相关需求：m00001、m00063、m00088

## 1. 背景与目标

当前“添加花盆”有三个断点：

1. 首页空花盆的“去花园添加植物”只打开手动表单，不能把真实 ESP32 花盆接入账号。
2. 设备没有配网入口：固件把 WiFi 账号密码写死在 `firmware/include/wifi_config.h`，只会连开发者的手机热点；换一个环境就离线。
3. 首页花盆插画只按 `plant_name` 关键词粗分 3 类，拍照识别的结果没有落到花盆样式上。

本期要形成一条可演示、可复现的闭环：

> 扫花盆上的二维码 → App 认出设备 → 给花盆配网 → 设备上线 → 填花盆信息 → 选植物类型或拍照识别 → 首页出现对应植物样式、花园出现这盆植物 → 花盆可再次出示二维码。

### 1.1 成功标准

- 一块刚烧录、从未联网的 ESP32，能在 3 分钟内通过 App 连上家庭 WiFi，并向后端上报第一条数据。
- 扫码后不需要手动输入设备编号；二维码损坏时可手动输入编号兜底。
- 配网成功后，首页花盆立即使用用户选择的 6 类矢量样式之一；拍照识别的植物名能自动选中对应样式。
- 每个已绑定花盆都能在 App 内出示二维码；同一二维码可生成可打印贴纸。
- 设备被其他账号绑定时明确拒绝，不泄露他人花盆信息。

## 2. 非目标（本期不做）

- BLE 配网、手机自动切换 WiFi（Expo 无原生 WiFi 模块，系统不允许）。
- AI 生成植物插画或直接把识别照片裁成花盆图。
- 设备级 token / mTLS / OTA；上报接口仍按现有内网方案。
- 多设备批量配网、设备间 Mesh。
- 花盆换绑到另一个账号的完整迁移流程（仅提供解绑后重新认领）。
- 二维码贴纸的工厂印刷对接；本期用脚本生成 A4 打印页。

## 3. 总体方案

```
[花盆贴纸 QR: FG1:<code>:<sig>]
        │ 扫码
        ▼
[App PotScan] ──claim(code,sig)──▶ [Backend]
        │                              │ 设备不存在则预建档并绑定
        │                              │ 返回 device(online/has_plant)
        ▼                              ▼
[App PotSetup 1/3 配网] ◀──── GET /api/devices/{code} 轮询
        │
        ├─ 设备已在线 ────────────────▶ 下一步
        │
        └─ 设备离线：手机连热点 DEVICE_CODE
                │
                ▼
        POST http://192.168.4.1/api/provision
                │  ssid/password/host/port
                ▼
        ESP32 保存 NVS → 重启 → 连家庭 WiFi → 上报 /api/devices/{code}/readings
                │
                ▼
[App PotSetup 2/3 花盆信息] → [3/3 植物]
        │  选 6 类之一，或拍照识别得到名称
        ▼
POST /api/devices/{code}/pot
        │ 更新 Device + upsert 一条 UserPlant
        ▼
[首页 PotCard 用 plant_style 选插画] [花园出现植物] [二维码可再次出示]
```

### 3.1 关键决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 花盆身份 | 复用 `Device` 作为花盆身份，新增 `plant_style` | 首页本来就按设备列表渲染；避免新建 Pot 表和大迁移 |
| 花园数据 | 保存时按 `device_code` upsert 一条 `UserPlant` | 花园的提醒、日记、生长记录都挂在 UserPlant 上，不破坏现有功能 |
| 配网方式 | SoftAP + 局域网 HTTP（方案 A） | 只用 ESP32 内置 WiFi/WebServer；无 ArduinoJson/WiFiManager 依赖；比 BLE 固件与原生依赖成本低 |
| 二维码 | `FG1:<code>:<8位HMAC>` | 防止只凭编号猜设备；手动输入编号仍作为兜底 |
| 入口 | 扫码优先，保留手动添加 | 扫码是主路径；老用户和无贴纸时仍可用 |
| 首页样式 | 6 类矢量插画，`plant_style` 优先，名称关键词兜底 | 确定性、离线可用、风格统一；符合已选方案 A |
| 贴纸 | 后端脚本生成 A4 HTML（内嵌 PNG） | 没有贴纸就无法首次扫码；脚本成本最低 |

## 4. 二维码与设备身份

### 4.1 内容格式

```
FG1:<DEVICE_CODE>:<SIG>
SIG = HMAC-SHA256(SECRET_KEY, "FG1:<DEVICE_CODE>").hexdigest()[:8]
```

- `DEVICE_CODE` 与固件 `DEVICE_CODE` 宏一致，例如 `FG-ESP32-001`。
- 签名由后端生成；App 只做格式校验，不持有密钥。
- 二维码内容不是 WiFi 配网信息，不含密码；它只是“花盆身份码”。
- 扫码后 App 调用 `POST /api/devices/claim`，由后端验签并绑定当前账号。

### 4.2 编号规范

- 后端统一转大写并去除首尾空格。
- 允许 `^[A-Z0-9][A-Z0-9_-]{2,63}$`。
- 固件仍使用编译期 `DEVICE_CODE`；每块板烧录对应编号，贴纸必须与固件一致。
- 本期不做“扫码写入设备编号”；批量生产时再考虑 NVS 写入或产线工具。

### 4.3 贴纸生成

新增 `backend/scripts/generate_qr_sheet.py`：

```bash
cd backend
python -m scripts.generate_qr_sheet --codes FG-ESP32-001 FG-ESP32-002 --out qr_sheet.html
# 或从数据库读取已登记设备
python -m scripts.generate_qr_sheet --all --out qr_sheet.html
```

- 使用 `qrcode[pil]` 生成 PNG，再以 data URI 内嵌到单文件 HTML。
- 每格包含二维码、设备编号、花盆图标占位、裁剪线；A4 三列布局，浏览器直接打印。
- 与 App 使用同一个 `build_qr_payload(code)` 函数，保证内容一致。
- `backend/requirements.txt` 增加 `qrcode[pil]>=7.4`。

## 5. 固件设计（v0.5.0）

### 5.1 现状与改动点

- `firmware/include/wifi_config.h` 目前硬编码 `WIFI_SSID`、`WIFI_PASSWORD`、`SERVER_HOST`、`SERVER_PORT`。
- `firmware/src/main.cpp` 的 `connectWiFi()` 只做 `WiFi.mode(WIFI_STA) + WiFi.begin(SSID, PASSWORD)`，失败后继续跑上报循环。
- 无 WebServer、无 NVS WiFi 配置、无配网状态机。
- 已有 `Preferences` 使用经验（土壤标定），可复用。

新增：

- `firmware/include/wifi_provision.h`
- `firmware/src/wifi_provision.cpp`

职责：

```cpp
struct WifiConfig { String ssid, password, host; uint16_t port; };

bool loadWifiConfig(WifiConfig &cfg);      // NVS 优先，其次编译期默认
void saveWifiConfig(const WifiConfig &cfg);
void clearWifiConfig();
bool startProvisioning();                   // 开 AP + WebServer
void provisioningLoop();                    // 处理请求、延时重启
bool provisioningActive();
bool inProvisioningMode();
void requestProvisioningOnNextBoot();       // 置 force_ap
```

### 5.2 NVS 键

namespace：`fg_wifi`

| key | 类型 | 说明 |
|---|---|---|
| `ssid` | string | 家庭 WiFi 名称 |
| `pass` | string | 家庭 WiFi 密码，可为空（开放网络） |
| `host` | string | 后端主机/IP，例如 `192.168.1.10` |
| `port` | uint16 | 后端端口，默认 8000 |
| `force_ap` | bool | 下次启动强制进配网；重置时置 true |

读取顺序：

1. `force_ap == true` → 直接进配网。
2. NVS 有 `ssid` → 使用 NVS。
3. 否则使用 `wifi_config.h` 编译期默认值（保留开发者现有习惯）。
4. 都没有 → 进配网。

> 注意：重置时不能只清空 NVS，否则会回落到编译期默认值。必须先置 `force_ap=true` 再清空其他键。

### 5.3 启动状态机

```
setup()
  ├─ 读配置
  ├─ force_ap？ ────────────────是──▶ 进配网
  ├─ 有可用配置？ ──────────────否──▶ 进配网
  └─ STA 连接（2 次 × 20s）
          ├─ 成功 ──▶ 正常上报
          └─ 失败 ──▶ 进配网（保留已保存凭据，10 分钟后重启重试）
```

- 配网模式下 `loop()` 只调用 `provisioningLoop()`，不读传感器、不上报。
- 正常模式下检测 BOOT(GPIO0) 长按 3 秒：置 `force_ap`、清 WiFi 配置、`ESP.restart()`。
- 不在 `setup()` 里直接判断上电时 BOOT 是否按住：ESP32-S3 上电按住 BOOT 可能进入 ROM 下载模式，导致应用根本不启动。
- 配网成功：保存 NVS，返回 `{"ok":true}`，800ms 后 `ESP.restart()`。
- 网络断开：`WiFi.setAutoReconnect(true)`；连续 2 次重连失败后重启进配网。

### 5.4 热点与 HTTP 接口

- AP SSID：`DEVICE_CODE`（如 `FG-ESP32-001`），超过 32 字节截断；开放热点（无密码）。现有编号已自带 `FG-` 前缀，直接使用编号本身，避免出现 `FG-FG-ESP32-001`。
- AP 地址：`192.168.4.1`，子网 `255.255.255.0`。
- `WiFi.mode(WIFI_AP)` + `WiFi.softAPConfig(...)` + `WiFi.softAP(ssid)`。
- `WebServer server(80)`。
- 所有响应加 `Access-Control-Allow-Origin: *`，便于浏览器兜底调试。

`GET /api/ping`

```json
{"device":"FG-ESP32-001","firmware":"0.5.0","provisioned":false}
```

`POST /api/provision`

- Content-Type：`application/x-www-form-urlencoded`（避免引入 ArduinoJson）。
- 表单字段：`ssid`、`password`、`host`、`port`。
- 校验：ssid 非空且 ≤32；password ≤63；host 非空；port 1–65535。
- 成功：`{"ok":true}`，保存后 800ms 重启。
- 失败：HTTP 400 + `{"ok":false,"error":"..."}`。

`GET /`

- 极简 HTML：“请使用护花使者 App 配网”，并显示设备编号；不提供网页配网表单，避免与 App 流程分叉。

### 5.5 状态灯与日志

- 配网模式：板载 LED 每 1 秒双闪（100ms 亮、100ms 灭、100ms 亮）。
- STA 已连接：常亮或现有心跳行为。
- 连接失败：慢闪。
- 串口始终输出 `[provision] AP started: FG-...`、`[provision] saved, restarting`，便于现场排障。
- 若板子没有可用 LED，保留串口日志即可，不阻塞功能。

### 5.6 上报改动

- `postReading()` 使用 `WifiConfig.host/port`，不再直接读宏。
- `REPORT_INTERVAL` 仍为编译期 10s。
- 固件版本改为 `0.5.0`。
- 设备首次上报时后端仍按现有逻辑自动建档；但本流程会先 claim 预建档，所以上报只需更新 `last_seen`。

## 6. 后端设计

### 6.1 数据模型

`Device` 新增：

| 字段 | 类型 | 说明 |
|---|---|---|
| `plant_style` | `VARCHAR(16) NULL` | `fig/pothos/snake/succulent/flower/fern`；NULL 表示尚未选 |

`UserPlant` 新增：

| 字段 | 类型 | 说明 |
|---|---|---|
| `device_code` | `VARCHAR(64) NULL` | 关联设备；唯一索引（允许多个 NULL） |

- `Device.plant_name` 继续表示“这盆植物叫什么”。
- `Device.plant_style` 只负责首页插画选择，不参与业务计算。
- 一个 `device_code` 最多对应一条 `UserPlant`；删除植物后由 App 调用解绑接口，解绑本身不删除植物数据。

### 6.2 迁移

项目没有 Alembic，继续使用 `backend/app/main.py` 的启动补列模式：

```python
_DEVICE_COLUMNS += [
    ("plant_style", "VARCHAR(16)"),
]
# user_plants 单独补列
conn.execute(text("ALTER TABLE user_plants ADD COLUMN IF NOT EXISTS device_code VARCHAR(64)"))
conn.execute(text(
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_user_plants_device_code "
    "ON user_plants (device_code)"
))
```

- 新库由 `Base.metadata.create_all` 直接建出；已有库由上述语句补齐。
- `UserPlant.device_code` 在模型上加 `unique=True, index=True`；PostgreSQL 的唯一索引允许多个 NULL，因此无需部分索引。迁移索引名与 SQLAlchemy 默认名保持一致。

### 6.3 Schema 变更

`backend/app/schemas/device.py`：

```python
PlantStyle = Literal["fig", "pothos", "snake", "succulent", "flower", "fern"]

class DeviceClaimRequest(BaseModel):
    code: str
    sig: Optional[str] = None

class DeviceResponse(BaseModel):
    ...
    plant_style: Optional[PlantStyle] = None
    online: bool = False
    has_plant: bool = False

class PotSetupRequest(BaseModel):
    name: Optional[str] = Field(None, max_length=64)
    location: Optional[str] = Field(None, max_length=64)
    plant_name: Optional[str] = Field(None, max_length=100)
    plant_style: Optional[PlantStyle] = None
    image_url: Optional[str] = Field(None, max_length=255)

class DeviceQrResponse(BaseModel):
    code: str
    payload: str
    plant_name: Optional[str]
    plant_style: Optional[PlantStyle]
```

`backend/app/schemas/plant.py` 的 `UserPlantResponse` 增加 `device_code: Optional[str] = None`。

### 6.4 接口

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/devices/claim` | 登录 | 扫码认领：验签、预建档、绑定 |
| GET | `/api/devices/{code}` | 登录，本人 | 单设备详情（配网页轮询） |
| GET | `/api/devices/{code}/qr` | 登录，本人 | 返回二维码 payload |
| POST | `/api/devices/{code}/pot` | 登录，本人 | 保存花盆信息 + upsert UserPlant |
| DELETE | `/api/devices/{code}/bind` | 登录，本人 | 解绑设备；关联植物保留为手动植物 |

> 路由顺序：`/claim` 必须声明在 `/{code}` 之前，否则会被路径参数吞掉。

#### POST /api/devices/claim

请求：

```json
{"code": "FG-ESP32-001", "sig": "a1b2c3d4"}
```

逻辑：

1. 规范化 `code`（去空格、转大写），校验正则。
2. 若带 `sig`，与 `build_qr_payload(code)` 的签名做 `hmac.compare_digest`；不匹配返回 400「二维码校验失败，请手动输入设备编号」。
3. 查 `Device`：
   - 不存在：创建 `Device(code=code, name=f"花盆 {code}", plant_name="", last_seen=None)`。**必须保证 `last_seen` 为空**，否则刚认领的设备会被误判在线；若 ORM 仍套用列默认值，创建后立即再置 `None` 并 flush。
   - 存在且 `user_id is None`：绑定到当前用户。
   - 存在且 `user_id == current_user.id`：幂等，直接返回。
   - 存在且属于他人：403「该花盆已绑定到其他账号」。
4. 唯一键竞争：捕获 `IntegrityError`，回滚后重新查询，再按上述规则处理。
5. 返回：

```json
{
  "device": { "...": "...", "online": false, "has_plant": false },
  "claimed": true
}
```

安全说明：

- 不带 `sig` 的纯编号认领是故意保留的兜底；编号即 bearer secret。内网/答辩场景可接受，生产应加登录限流与设备出厂 token。
- 二维码签名使用 `settings.SECRET_KEY`；若仍是默认值，启动日志打印警告。更换 SECRET_KEY 会导致旧贴纸全部失效。

#### GET /api/devices/{code}

- 找不到 404「设备不存在」。
- 非本人 403；管理员可选放行。
- 返回 `DeviceResponse`，包含 `online`、`plant_style`、`has_plant`、`latest`。
- 配网页每 3 秒轮询，最多 60 秒。

#### GET /api/devices/{code}/qr

```json
{
  "code": "FG-ESP32-001",
  "payload": "FG1:FG-ESP32-001:a1b2c3d4",
  "plant_name": "龟背竹",
  "plant_style": "fig"
}
```

- 仅本人可读；用于 App 内展示和贴纸脚本。
- payload 确定性生成，同一设备每次都一样。

#### POST /api/devices/{code}/pot

请求：

```json
{
  "name": "客厅的龟背竹",
  "location": "客厅",
  "plant_name": "龟背竹",
  "plant_style": "fig",
  "image_url": "https://.../recognized.jpg"
}
```

逻辑：

1. 校验设备存在且属于当前用户。
2. 更新 `Device.name/location/plant_name/plant_style`；空字符串归一为 `None`。
3. `plant_name` 为空：删除该设备关联的 `UserPlant`（空盆状态），返回 `plant=null`。
4. `plant_name` 非空：
   - 按 `device_code` 查当前用户的 `UserPlant`。
   - 存在则更新；不存在则创建。
   - `nickname=name`、`location=location`、`image_url=image_url`、`acquired_from="device"`。
   - 若 `plants` 表存在同名植物（不区分大小写），写入 `plant_id`；否则为 NULL。
5. 返回 `{"device": DeviceResponse, "plant": UserPlantResponse | null}`。
6. 事务提交；唯一键冲突时回滚并重试一次。

#### DELETE /api/devices/{code}/bind

- 仅本人。
- 将关联 `UserPlant.device_code` 置为 NULL（保留植物、提醒、日记等数据，之后作为手动植物存在）。
- `Device.user_id=None`、`plant_name=""`、`plant_style=None`、`name` 保留。
- 不删除历史 `SensorReading`，便于重新认领后仍有曲线。
- 返回 `{"ok": true}`。

### 6.5 列表接口调整

`GET /api/devices`：

- `DeviceResponse` 增加 `online`、`plant_style`、`has_plant`。
- 现有“登录返回本人 + 未绑定设备”的逻辑不变。
- 未绑定设备仍可能出现在列表里（历史行为）；扫码认领会立即绑定，不影响主流程。

`GET /api/plants/my`：

- `UserPlantResponse` 带 `device_code`，花园据此显示二维码入口。

### 6.6 样式与名称的关系

- 后端不根据 `plant_name` 强制推导 `plant_style`；App 负责推荐，用户可以覆盖。
- 允许 `plant_name` 有值而 `plant_style` 为空（老数据/手动添加）；首页回退关键词映射。
- 允许 `plant_style` 有值而 `plant_name` 为空（只有插画、无名称）——不建议，但 schema 不阻止。

## 7. App 设计

### 7.1 依赖与原生配置

新增：

- `expo-camera`（扫码；原生模块，需要重建 dev client / `expo run:ios`、`expo run:android`）。
- `react-native-qrcode-svg`（出示二维码；纯 JS，复用已有 `react-native-svg`）。

配置：

- `APP/app.json`：
  - `plugins` 增加 `["expo-camera", {"cameraPermission": "允许护花使者使用相机扫描花盆二维码"}]`。
  - `ios.infoPlist.NSLocalNetworkUsageDescription`：说明需要访问局域网内的花盆。
  - 保留现有相机/相册/定位权限文案。
- `APP/android/app/src/main/AndroidManifest.xml`：
  - `<application android:usesCleartextTraffic="true" ...>`。
  - 原因：配网必须访问 `http://192.168.4.1`，后端目前也是 HTTP。生产应改 HTTPS，或使用只允许内网地址的 `network_security_config`。
- iOS 原生 `Info.plist` 已有 `NSAllowsArbitraryLoads` 与 `NSAllowsLocalNetworking`；在 `app.json` 中也补一份，防止 prebuild 覆盖。

### 7.2 导航

`APP/src/navigation/AppNavigator.tsx`：

- `SubPageName` 增加 `'PotScan' | 'PotSetup'`。
- 两处渲染都要加：
  - `renderContent()` 的 if 链（约 186–292 行）。
  - `renderPageByHistory()` 的 switch（约 327 行起）。
- `PotScan` 接收 `onGoBack/onNavigate/isLoggedIn/onRequireLogin`。
- `PotSetup` 接收 `onGoBack/onNavigate/onTabChange/onDone`；`onDone` 里 `handleTabChange('Identify')`，让首页重新挂载并拉设备。
- 登录复用现有 `setCurrentSubPage('Login')`；登录成功后由 `handleLoginSuccess` 返回历史页。若历史为空则回首页，用户重新扫码。
- Tab 切换会清空历史（142–148 行），所以保存成功后不要依赖返回栈，直接 `onTabChange('Identify')`。

### 7.3 入口改造

1. 首页空花盆引导（`IdentifyScreen` 的 `PotAddGuide`）：
   - 主按钮文案改为「扫码添加花盆」→ `onNavigate('PotScan')`。
   - 次按钮「先看看花园」→ `onTabChange('Garden')`。
   - `IdentifyScreen` 需要新增 `isLoggedIn/onRequireLogin` props，未登录时先走登录。
2. 已存在但没有植物的花盆卡：
   - `PotCard.onOpen` 当前无植物时打开引导；改为 `onNavigate('PotSetup', { code, step: 3 })`，直接补植物，不再重复扫码。
3. 花园顶部「添加植物」：
   - 改为 ActionSheet：
     - 「扫码添加花盆（推荐）」→ `onNavigate('PotScan')`
     - 「手动添加植物」→ 现有 Modal
   - 保留现有手动表单，老流程不废。
4. 首页植物卡点击：
   - 有植物 → 花园（保持现状）。
   - 无植物但已有设备 → PotSetup 第 3 步。

### 7.4 PotScanScreen

文件：`APP/src/screens/PotScanScreen.tsx`

结构：

- 顶部返回、标题「扫描花盆二维码」、手电筒开关。
- `CameraView` 全屏预览，`facing="back"`，`barcodeScannerSettings={{ barcodeTypes: ['qr'] }}`。
- 中央扫描框 + 四角标记 + 文案「把花盆底部的二维码放进框内」。
- 底部：
  - 「手动输入设备编号」→ 展开 TextInput + 确认。
  - 提示「二维码在花盆底部/说明书上」。
- 权限：
  - 未授权：说明 + 「允许相机」+「去系统设置」。
  - 使用 `useCameraPermissions()`。
- 扫码处理：
  - `parseDeviceQr(data)` 支持：
    - `FG1:<code>:<sig>`
    - 纯编号 `FG-ESP32-001`（手动输入或旧贴纸）
  - 格式错误：轻提示，不退出相机。
  - 成功：立即锁 `handledRef`，防止连续回调；调用 `claimDevice(code, sig)`。
  - 未登录：先 `onRequireLogin()`，不调用接口。
  - claim 成功：`onNavigate('PotSetup', { code, claimed: true })`。
  - claim 403：Alert「该花盆已绑定到其他账号」。
  - claim 400（验签失败）：Alert 提供「仅用编号继续」→ 再调 `claimDevice(code)`。
- 手动输入同样走 claim。

### 7.5 PotSetupScreen（三步）

文件：`APP/src/screens/PotSetupScreen.tsx`

状态：`step: 1 | 2 | 3 | 4`、`device`、`claim`、表单、识别结果、保存中。

顶部 Stepper：配网 → 花盆 → 植物。

#### 第 1 步：配网

进入时 `GET /api/devices/{code}`：

- `online === true`：显示绿色「设备已联网」，主按钮「下一步」；次按钮「重新配网」。
- `online === false`：
  1. 图文步骤：
     - 给花盆通电，等待指示灯双闪。
     - 打开手机 WiFi，连接以 `FG-` 开头的热点（无需密码）。
     - 回到 App。
  2. 「去 WiFi 设置」按钮：
     - iOS：`Linking.openURL('App-Prefs:root=WIFI')`（可能被系统拒绝，失败则只提示手动路径）。
     - Android：`Linking.sendIntent('android.settings.WIFI_SETTINGS')`。
     - 必须提供手动步骤兜底，不能假设跳转成功。
  3. 表单：
     - WiFi 名称（SSID）
     - WiFi 密码（secureTextEntry，可切换显示）
     - 提示「仅支持 2.4GHz；5GHz 热点设备连不上」
  4. 「开始配网」：
     - 校验 SSID 非空。
     - `POST http://192.168.4.1/api/provision`，`Content-Type: application/x-www-form-urlencoded`，body 为 `ssid/password/host/port`。
     - `host/port` 从 `API_BASE_URL` 解析；如果是 `https` 或解析失败，提示不支持并禁止提交。
     - 超时 8 秒。
     - 成功：显示「设备正在重启并连接…」，提示用户把手机 WiFi 切回家庭 WiFi。
     - 失败：提示检查是否连着 `FG-` 热点、密码是否正确、是否为 2.4GHz。
  5. 轮询：
     - 每 3 秒 `GET /api/devices/{code}`，最多 60 秒。
     - `online` 变 true → 自动进第 2 步 + 轻提示。
     - 超时 → 显示「还没连上」+ 重试/重新配网。
- 底部「稍后配网，先填信息」：允许跳到第 2 步；保存时如果设备仍离线，提示「设备离线，数据会在上线后生效」。
  - 这样用户可以先建花盆，不阻塞演示。

#### 第 2 步：花盆信息

- 花盆名称（`Device.name`，默认「我的花盆」）。
- 摆放位置：横向 chips：客厅 / 卧室 / 阳台 / 书房 / 厨房 / 办公室 / 其他。
- 可选备注？本期不加，避免与 UserPlant.notes 混淆。
- 「下一步」校验名称非空、≤64。

#### 第 3 步：植物

两种方式，互斥切换：

1. 「选类型」：
   - 6 张卡片，每张含迷你插画、名称、示例：
     - 大叶观叶（龟背竹/琴叶榕/橡皮树）
     - 垂吊藤蔓（绿萝/常春藤/吊兰）
     - 直立剑叶（虎皮兰/龙血树）
     - 多肉莲座（玉露/石莲花/仙人掌）
     - 开花植物（月季/茉莉/长寿花）
     - 蕨类细叶（铁线蕨/鸟巢蕨/文竹）
   - 另加「暂不添加植物（空盆）」。
   - 选中即写入 `plant_style`。
2. 「拍照识别」：
   - 复用现有拍照 + `recognizePlant` 服务。
   - 显示识别中的 loading；成功后显示植物名、置信度、可编辑名称。
   - 根据名称调用 `kindFor(name)` 自动选中样式；用户可改。
   - 识别失败：允许手动输入植物名 + 手动选类型。
- 「完成」：
  - 有植物名但未选类型：自动 `kindFor(name)`。
  - 选了类型但没名字：用类型默认名（如「观叶植物」）。
  - 空盆：`plant_name=""`、`plant_style=null`。
  - 调 `POST /api/devices/{code}/pot`。
  - 成功后进第 4 步。

#### 第 4 步：完成

- 成功插画/勾选。
- 显示花盆名、植物名、设备在线状态。
- 二维码预览（`GET /api/devices/{code}/qr` + `QRCode` 组件），文案「这是这盆花的身份码，可贴在花盆底部」。
- 按钮：
  - 「回首页」→ `onTabChange('Identify')`
  - 「去我的花园」→ `onTabChange('Garden')`
- 若保存时设备离线，顶部黄色提示「设备尚未上线，联网后会自动同步」。

### 7.6 花园与二维码出示

- `GardenScreen` 加载 `UserPlant` 后，若 `device_code` 存在：
  - 植物卡片显示一个小二维码角标。
  - 点击角标/详情里的「花盆二维码」→ `DeviceQrModal`。
- `DeviceQrModal`：
  - 拉 `GET /api/devices/{code}/qr`。
  - `<QRCode value={payload} size={220} />`。
  - 显示设备编号、植物名。
  - 文案「用另一台手机扫码可重新认领；请勿分享给陌生人」。
  - 本期不做保存到相册/打印（贴纸由后端脚本生成）。
- 删除设备关联的植物：
  - 现有删除确认框增加说明「同时会解绑花盆设备，历史读数保留」。
  - 先调用现有 `DELETE /api/plants/my/{id}` 删除植物，再调用 `DELETE /api/devices/{code}/bind` 解绑。
  - 解绑接口只清 `UserPlant.device_code`，不删除植物；顺序反过来也不影响最终状态。
- 如果设备已解绑，花园不再显示二维码角标。

### 7.7 首页样式

文件：`APP/src/components/PotCard.tsx`

类型：

```ts
type PotArtKind = 'fig' | 'pothos' | 'snake' | 'succulent' | 'flower' | 'fern' | 'empty';
```

映射：

```ts
const STYLE_KINDS = ['fig', 'pothos', 'snake', 'succulent', 'flower', 'fern'] as const;

function normalizeStyle(style?: string | null): PotArtKind | null {
  return STYLE_KINDS.includes(style as any) ? (style as PotArtKind) : null;
}

function kindFor(name: string, index = 0): PotArtKind {
  const n = (name || '').trim();
  if (!n) return 'empty';
  // 顺序很重要：先匹配更具体的花/多肉/蕨，再匹配叶形
  if (/(花|月季|玫瑰|茉莉|栀子|兰|菊|绣球|三角梅|长寿)/.test(n)) return 'flower';
  if (/(多肉|玉露|石莲|仙人掌|芦荟|熊童子|桃蛋)/.test(n)) return 'succulent';
  if (/(蕨|文竹|竹芋|细叶)/.test(n)) return 'fern';
  if (/(虎皮兰|龙血树|剑叶)/.test(n)) return 'snake';
  if (/(绿萝|常春藤|吊兰|藤|蔓|垂吊)/.test(n)) return 'pothos';
  if (/(龟背竹|琴叶榕|橡皮树|榕|大叶)/.test(n)) return 'fig';
  // 稳定兜底：同名永远同一类
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return STYLE_KINDS[h % STYLE_KINDS.length];
}
```

`potViewFromDevice`：

```ts
const plantName = (device.plant_name || '').trim();
const style = normalizeStyle(device.plant_style);
const hasPlant = !!plantName || !!style;
const kind = hasPlant
  ? (style ?? kindFor(plantName || device.name, index))
  : 'empty';
```

- 注意：不能因为 `device.name` 有值就画植物。claim 预建档的设备默认名是「花盆 FG-...」，此时应显示空盆，等待用户继续设置。
- 新增 3 个 SVG 组件：`SucculentArt`、`FlowerArt`、`FernArt`；`PotArt` 的 switch 补齐。
- `POT_ACCENT`、`POT_NAME` 增加 3 套配色；保持现有暖色/绿色系。
- 空盆：`kind='empty'`，卡片 CTA「添加植物」→ PotSetup 第 3 步。
- 老设备没有 `plant_style`：完全走 `kindFor`，视觉不跳变。
- 首页 30 秒静默刷新（`IdentifyScreen` 现有逻辑）会自动拿到新样式，无需额外事件总线。

### 7.8 API 客户端

`APP/src/services/deviceService.ts` 增加：

```ts
export interface DeviceClaimResult { device: Device; claimed: boolean }
export async function claimDevice(code: string, sig?: string): Promise<DeviceClaimResult>
export async function getDevice(code: string): Promise<Device>
export async function getDeviceQr(code: string): Promise<{
  code: string; payload: string; plant_name?: string; plant_style?: string;
}>
export async function setupPot(code: string, payload: {
  name?: string; location?: string; plant_name?: string;
  plant_style?: string | null; image_url?: string;
}): Promise<{ device: Device; plant: any | null }>
export async function unbindDevice(code: string): Promise<void>
```

- `Device` 类型增加 `plant_style?: string | null`、`online?: boolean`、`has_plant?: boolean`。
- `UserPlant` 类型增加 `device_code?: string | null`。
- 所有请求复用现有 `authFetch`/token 逻辑，不新造请求封装。

### 7.9 二维码解析

`APP/src/utils/deviceQr.ts`：

```ts
export interface DeviceQr { code: string; sig?: string }
export function parseDeviceQr(raw: string): DeviceQr | null;
export function buildDeviceQr(code: string, sig: string): string;
```

- 去空格；`FG1:` 前缀按 `:` 切成 3 段；校验 code 正则与 sig 8 位 hex。
- 纯编号按 code 正则接受，`sig` 为空。
- 非法返回 `null`。
- 与后端正则保持一致；单元测试覆盖大小写、空格、额外字段、空串。

## 8. 错误处理与边界

| 场景 | 行为 |
|---|---|
| 二维码不是本系统的 | 扫描页提示「不是护花使者的花盆二维码」，继续扫 |
| 二维码签名错/旧贴纸 | 后端 400；App 提供「仅用编号继续」兜底 |
| 设备已被他人绑定 | 403，提示联系原主人解绑 |
| 设备不存在 | claim 自动预建档，不报 404 |
| claim 后设备一直离线 | 配网页可「稍后配网，先填信息」；保存成功但首页标离线 |
| 手机没连 `FG-` 热点 | POST 超时；提示先连热点，附手动步骤 |
| WiFi 密码错 | 设备重启后连不上，重进 AP；App 60s 超时后提示重试 |
| 5GHz WiFi | 设备连不上；表单固定提示仅 2.4GHz |
| 后端不在家庭 WiFi | 设备连上 WiFi 也上报失败；配网页提示确认手机与后端同一局域网 |
| 手机切回 WiFi 后 IP 变化 | `API_BASE_URL` 是构建期常量；开发时需保证后端 IP 不变，生产用域名 |
| 重复扫码同一花盆 | claim 幂等，直接进 PotSetup；已有植物时完成页显示「已在花园」 |
| 删除植物 | 先删植物再走 `DELETE /bind`；解绑不删植物，历史读数保留 |
| 二维码贴纸丢失 | 手动输入设备编号 claim；绑定后可在 App 内重新出示 |
| SECRET_KEY 更换 | 旧贴纸验签失败；手动编号仍可用；需重新打印 |
| 并发 claim | 唯一键 + 事务；冲突回滚重查，一人成功，另一人 403 |

## 9. 测试计划

### 9.1 后端 pytest

新增 `backend/tests/test_device_claim.py`：

- claim 新编号：创建 Device、`user_id` 为当前用户、`last_seen is None`、`online is False`。
- 同一用户重复 claim：幂等，不重复建档。
- 第二用户 claim：403。
- 错误签名：400；不带签名：成功。
- `GET /{code}`：本人 200，他人 403，不存在 404。
- `GET /{code}/qr`：payload 与 `build_qr_payload` 一致，且稳定。
- `POST /{code}/pot`：
  - 首次创建 UserPlant，`device_code` 正确。
  - 再次保存更新同一条，不新增。
  - `plant_name=""` 删除关联 UserPlant。
- `DELETE /{code}/bind`：设备解绑、UserPlant 的 `device_code` 置 NULL、植物本身与历史读数保留。
- `GET /api/devices` 返回 `online/plant_style/has_plant`。

### 9.2 App Jest

- `parseDeviceQr`：合法/非法/纯编号/大小写/空格。
- `kindFor`：6 类关键词各一例；同名兜底稳定；空名返回 empty。
- `potViewFromDevice`：`plant_style` 优先于名称；非法 style 回退；无 style 老数据正常。
- `normalizeStyle`：非法值返回 null。

### 9.3 固件

- `pio run` 编译通过（`/Users/ember/.local/bin/pio`）。
- 真机手工：
  1. 首次上电进 AP，SSID 为 `DEVICE_CODE`（如 `FG-ESP32-001`）。
  2. `curl http://192.168.4.1/api/ping` 返回设备号与 0.5.0。
  3. `curl -X POST -d 'ssid=...&password=...&host=...&port=8000' http://192.168.4.1/api/provision` 返回 ok。
  4. 重启后连上家庭 WiFi，后端 `last_seen` 更新。
  5. 长按 BOOT 3 秒重新进 AP。
  6. 断电重启仍使用 NVS 配置。
- 无硬件时用 `simulator/` 造一条 reading 验证后端在线判定；配网固件只能编译验证。

### 9.4 端到端手工验收

1. 后端启动，手机与后端同一 WiFi。
2. 运行贴纸脚本，打印/显示 `FG-ESP32-001` 二维码。
3. App 登录 → 花园「+」→ 扫码 → 进入配网。
4. 手机连 `FG-ESP32-001` → 填家庭 WiFi → 配网成功 → 手机切回家庭 WiFi。
5. 设备上线，进入第 2 步，填「客厅的龟背竹」。
6. 第 3 步拍照识别龟背竹 → 自动选「大叶观叶」→ 完成。
7. 首页出现龟背竹样式；花园出现同一盆植物；花园卡片可出示二维码。
8. 用第二个账号扫同一二维码 → 403。
9. 删除该植物 → 设备解绑 → 首页花盆消失。

## 10. 实施顺序

1. **后端契约**：模型/迁移/schema/claim/get/qr/pot/unbind + pytest。
2. **固件 v0.5**：NVS + SoftAP + WebServer + 状态机 + 编译。
3. **App 基础设施**：依赖、Android/iOS 配置、deviceService、deviceQr、PotCard 6 类样式 + Jest。
4. **App 页面**：PotScan、PotSetup、导航注册、入口改造、QR Modal。
5. **贴纸脚本**：qrcode 依赖、A4 HTML、与后端 payload 对齐。
6. **联调**：真机 E2E、错误分支、录屏/截图。

每步可独立验证；第 3 步的样式映射不依赖固件，可先做。

## 11. 风险与待确认

| 风险 | 影响 | 缓解 |
|---|---|---|
| `expo-camera` 需重建原生包 | 现有 dev client 不能热更 | 提前 `expo run:ios/android`，确认相机权限 |
| Android 明文 HTTP 被拦 | 配网请求直接失败 | manifest 开 `usesCleartextTraffic`，联调先验证 |
| iOS 无法可靠跳 WiFi 设置 | “去设置”按钮可能无效 | 始终展示手动步骤；按钮只是快捷方式 |
| 手机在设备 AP 上无法访问后端 | 配网后轮询超时 | 明确提示切回家庭 WiFi；也可先用「稍后配网」 |
| 2.4GHz/5GHz 双频同名 | 设备连错频段 | 文案提示；失败重试；后续可让设备扫描 AP 列表 |
| 设备编号与贴纸不一致 | 扫到别的花盆 | 产线校验；App 显示设备编号让用户核对 |
| `last_seen` 默认值导致误在线 | 刚认领就显示在线 | claim 显式置空并加测试断言 |
| SECRET_KEY 默认值 | 贴纸可被伪造 | 启动警告；生产必须配置 |
| 删除植物/解绑语义 | 用户误删历史 | 确认框写明“同时解绑设备，历史读数保留” |

需要产品确认的点：

1. 花园「添加植物」是否接受“扫码优先 + 手动兜底”的 ActionSheet？
2. 贴纸是否本期就要可打印 A4？如果只要 App 内出示，可去掉 qrcode 脚本依赖。
3. 设备离线时是否允许先保存花盆信息（本文建议允许）？
4. 删除设备关联植物时是否同时解绑（本文建议同时解绑）？

## 12. 验收清单

- [ ] 扫码能识别 `FG1:<code>:<sig>` 与纯编号。
- [ ] claim 幂等、越权 403、验签失败 400。
- [ ] 新设备 claim 后 `online=false`。
- [ ] 固件能进 AP、保存 NVS、重启连家庭 WiFi、上报。
- [ ] 配网页在线跳过、离线引导、轮询 60 秒。
- [ ] 6 类样式与名称映射正确，老数据不跳变。
- [ ] 拍照识别结果能自动选样式，且可手动覆盖。
- [ ] 保存后首页、花园同时出现；二维码可再次出示。
- [ ] 删除植物并解绑后，首页移除；解绑本身不删除植物数据。
- [ ] 后端 pytest、App tsc/Jest、固件 pio run 全绿。
