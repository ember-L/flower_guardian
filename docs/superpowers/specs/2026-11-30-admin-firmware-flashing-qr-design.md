# 管理后台固件烧录与二维码生成设计

- 日期：2026-11-30
- 状态：已批准
- 范围：Web 管理后台（React/Vite）、后端（FastAPI）、固件（ESP32-S3 Arduino）、固件打包脚本
- 相关需求：m03587、m03608、m03622、m03626

## 1. 背景与目标

当前管理后台只能查看设备、创建档案、编辑阈值和导出读数；固件烧录与二维码生成都在后台之外：

1. 烧录要装 PlatformIO，执行 `pio run` 后用 esptool 手工合并镜像，再选串口、偏移和 flash 参数。
2. 固件把设备编号写死在 `firmware/include/wifi_config.h:33` 的 `DEVICE_CODE "FG-ESP32-001"`；同一个 bin 烧多块板，所有板同号。
3. 二维码由 `backend/scripts/generate_qr_sheet.py` 生成，要手工输编号、手工打印。
4. 烧录、写编号、生成二维码之间没有校验，容易把 A 板的贴纸贴到 B 板。

用户要求（m03587）：

> 我需要在后台管理系统就能对固件进行烧录，并且生成二维码可以吗

已确认边界（m03608、m03622、m03626）：

- 方案 A：浏览器 Web Serial 直接烧录，不安装本地助手。
- 现阶段不上 HTTPS；操作员就在运行后端的那台电脑上，通过 `http://localhost` 打开后台。
- 后续会上 HTTPS；上线后同一页面继续可用，不改代码。
- 二维码仍由后端签名；管理端不持有 `SECRET_KEY`。

### 1.1 目标

- 后台「花盆设备 → 固件烧录」完成：选固件 → 输编号 → 选串口 → 烧录 → 写编号 → 显示二维码。
- 使用一份通用固件；每块板的唯一编号烧录后写入 NVS，不重新编译。
- 编号写入必须收到设备确认 `OK SETCODE <CODE>`；没有确认不展示完成二维码。
- 二维码由后端生成，支持单张查看/打印和批量 A4 贴纸；payload 与 App 现有扫码逻辑完全兼容。
- 不破坏已绑定设备、旧固件和现有 App 配网流程。
- 无 HTTPS 时明确限制 localhost，不假装局域网 IP 可用。

### 1.2 成功标准

- 一块空白 ESP32-S3 在后台 2 分钟内完成烧录、写编号、拿到二维码。
- 两块板连续烧录后编号不同，后端分别建档，二维码分别指向各自编号。
- 非法编号（小写、空格、过短、超过 64、含中文）前后端都拒绝，不进入烧录。
- 烧录失败、校验和不匹配、串口断开、编号写入超时都显示明确原因和重试，不显示二维码。
- 已绑定设备用同一编号重烧时，账号绑定保留；页面提示本地 WiFi 会被清空，需重新配网。
- 通过局域网 IP 打开后台时，烧录页显示不可用原因和 localhost 地址；二维码功能仍可用。
- 只有 admin 可调用；二维码接口不泄露其他用户数据。

## 2. 非目标（本期不做）

- 服务器远程烧录、OTA、批量并行烧录、自动发现 USB 设备。
- 在后台给花盆配 WiFi；配网仍由 App 完成。
- 手机/平板、Safari、Firefox 的 Web Serial 支持。
- 固件签名、Secure Boot、Flash Encryption、A/B 回滚；本期只做 SHA-256 和管理员权限。
- 固件托管到对象存储/CDN、灰度发布。
- 修改二维码 payload、HMAC、App 扫码/认领接口。
- 设备换绑账号的完整迁移；仍是解绑后重新认领。
- 后台通用编辑已出厂设备编号（烧录页可重烧，但不是通用编辑功能）。
- 修改 App 首页插画或植物识别。

## 3. 关键约束

### 3.1 Web Serial 只在安全上下文可用

- `navigator.serial` 要求安全上下文。`http://localhost`、`http://127.0.0.1` 被视为可信；`http://192.168.x.x` 不是。
- 本期烧录页只能在“运行后端的这台电脑”上通过 localhost 使用；不能用另一台电脑通过局域网 IP 打开。
- Chrome / Edge 桌面版支持；Safari、Firefox、移动浏览器不支持。
- 未来 HTTPS 后，同一页面在任意受信任域名可用；代码不改，只是限制提示不再出现。

### 3.2 固件不能按设备编号分别编译

- `DEVICE_CODE` 是编译期常量；改它必须重编译，且会把编号编进每个 bin。
- 本期改为“通用固件 + NVS 身份”：一份镜像烧任意多块板，编号烧录后由串口写入。
- NVS 编号优先；编译期 `DEVICE_CODE` 只作兜底，保证旧板、调试板和未写编号的板能启动。

### 3.3 全量烧录会清空 NVS

- Web Serial 烧录用 `eraseAll`，会清空 WiFi 配置和旧设备编号。
- 顺序必须：先烧录，再写编号；写编号后设备进入配网。
- 已绑定设备重烧后，后端绑定仍在，但设备本地 WiFi 没了，App 需要重新配网。

### 3.4 权限与密钥边界

- 烧录页、固件下载、二维码生成都只允许 admin。
- 固件不挂公开静态目录。
- 二维码签名在后端完成；前端只拿到 `FG1:<code>:<sig>` 和 PNG，不接触 `SECRET_KEY`。
- 二维码不是秘密，但它证明编号由本系统签发；签名校验仍由后端做。

## 4. 方案选择

| 方案 | 做法 | 结论 |
| --- | --- | --- |
| A. Web Serial + 通用固件 + NVS 编号 | 后台用 `navigator.serial` 和 esptool-js 写合并镜像；重启后串口发 `setcode`；后端生成二维码 | **采用** |
| B. 后台按编号现编译 | 每次烧录请求后端编译带 `DEVICE_CODE` 的固件 | 不采用：服务器装完整工具链、单次数十秒、并发/缓存复杂 |
| C. 本地烧录助手 | 后台下载桌面工具，由工具调用 esptool | 不采用：多平台打包/签名/升级，操作员多一步安装 |

采用 A 的理由：不增加本地安装；匹配“后端本机 + localhost”场景；镜像、编号、二维码解耦；HTTPS 后方案不变。

代价：无 HTTPS 时只能 localhost；依赖 Web Serial 和 USB 驱动；烧录和写编号是两段串口会话，第二段可能失败。

## 5. 总体架构

```mermaid
sequenceDiagram
    actor Op as 操作员
    participant UI as 后台烧录页
    participant API as FastAPI
    participant Board as ESP32-S3

    Op->>UI: 打开 /admin/#/devices/flash
    UI->>UI: 检查 isSecureContext / navigator.serial
    UI->>API: GET /api/admin/firmware
    API-->>UI: 版本、大小、SHA-256
    Op->>UI: 输入设备编号
    UI->>API: GET /api/admin/devices/{code}（可选查重）
    Op->>UI: 点击选择串口
    UI->>Board: navigator.serial.requestPort()
    UI->>API: GET /api/admin/firmware/{version}/download
    API-->>UI: 合并镜像（Bearer admin）
    UI->>UI: 浏览器 SHA-256 校验
    UI->>Board: esptool-js 写 0x0 合并镜像（eraseAll）
    Board-->>UI: 烧录完成并重启
    UI->>Board: 串口 115200 发送 setcode CODE
    Board-->>UI: OK SETCODE CODE，随后重启
    UI->>API: GET /api/admin/devices/{code}/qr
    API-->>UI: payload + PNG
    Op->>UI: 打印贴纸 / 查看设备
```

### 5.1 组件职责

| 组件 | 职责 |
| --- | --- |
| 固件身份模块 | NVS 读写编号；`deviceCode()` 统一取号；串口 `setcode` 写入并重启 |
| 固件打包脚本 | 合并 bootloader/分区表/boot_app0/application 为 0x0 镜像；生成 manifest 和 SHA-256 |
| 后端固件接口 | 列出可用版本、鉴权下载、校验文件完整性 |
| 后端二维码接口 | 单张 PNG、批量 A4 HTML；复用现有签名与贴纸渲染 |
| 后台烧录页 | 环境检查、编号校验、串口选择、烧录、写编号、完成态 |
| 后台二维码入口 | 设备详情单张查看/打印；设备列表批量贴纸 |
| App | 不修改；继续扫 `FG1:<code>:<sig>`、认领、配网、建花盆 |

## 6. 固件设计

### 6.1 新增设备身份模块

新增：

- `firmware/include/device_identity.h`
- `firmware/src/device_identity.cpp`

头文件契约：

```cpp
#pragma once
#include <Arduino.h>

// 从 NVS 读取编号；没有则回退到编译期 DEVICE_CODE。
void deviceCodeInit();

// 当前编号，永不为空；返回静态对象引用。
const String &deviceCode();

// 校验并写入 NVS，写后回读确认；失败时 error 为英文错误码。
bool deviceCodeSet(const String &raw, String &error);

// 当前编号是否来自 NVS。
bool deviceCodeIsProvisioned();
```

实现要求：

- NVS namespace `fg_device`；key `code`；Preferences 用 `begin("fg_device", false)`。
- 读取时 trim；空串视为未写入；长度必须在 3..64。
- 校验规则与后端一致：`^[A-Z0-9][A-Z0-9_-]{2,63}$`。
- 输入先 trim，再转大写；只接受 ASCII 大写字母、数字、`_`、`-`。
- 写入后立即回读；不一致返回 false，错误码 `NVS_WRITE_FAILED`。
- `deviceCodeInit()` 只读，不写 NVS；找不到就用 `DEVICE_CODE` 并打印警告。
- `deviceCode()` 返回静态 String 引用。
- 不提供“清除编号”命令；清编号只能整片擦除或重新烧录，避免误操作。

### 6.2 替换所有 DEVICE_CODE 使用点

| 文件:行 | 用途 | 修改 |
| --- | --- | --- |
| `firmware/src/main.cpp:615` | 上报 URL | 用 `deviceCode()` 拼 `/api/devices/<code>/readings` |
| `firmware/src/main.cpp:670` | 启动日志 | `Serial.printf("设备编号: %s\n", deviceCode().c_str());` |
| `firmware/src/wifi_provision.cpp:238` | `/api/ping` 的 device | `doc["device"] = deviceCode();` |
| `firmware/src/wifi_provision.cpp:256` | 配网 HTML 显示编号 | `html += deviceCode();` |
| `firmware/src/wifi_provision.cpp:359` | SoftAP SSID | `String ssid = deviceCode(); if (ssid.length() > 32) ssid = ssid.substring(0, 32);` |

注意：

- `wifi_provision.cpp` 加 `#include "device_identity.h"`。
- `main.cpp` 在 `setup()` 最前面调用 `deviceCodeInit()`，早于 `provisionConfigLoad()`、`provisioningBegin()` 和日志。
- 保留 `wifi_config.h` 的 `DEVICE_CODE` 作兜底，不删除。
- AP SSID 最多 32 字符；编号超过 32 时截断。App 的 `AP_SSID = code.slice(0, 32)` 已按同一规则处理，不需要改 App。

### 6.3 串口命令

在 `main.cpp` 的 `handleSerialCommands()` 新增：

| 命令 | 行为 | 成功响应 | 失败响应 |
| --- | --- | --- | --- |
| `setcode <CODE>` | 校验、写 NVS、回读、打印 OK、500ms 后重启 | `OK SETCODE <CODE>` | `ERR SETCODE INVALID_CODE` / `MISSING_CODE` / `NVS_WRITE_FAILED` |
| `getcode` | 打印当前编号 | `OK GETCODE <CODE>` | 无 |
| `help` | 追加说明 | 原有帮助 + 两行 | 无 |

实现细节：

- 命令解析大小写不敏感。
- `setcode` 恰好一个参数；多余 token 返回 `INVALID_CODE`，不猜测。
- 当前行缓冲上限 64（`main.cpp:893-951`）。`setcode ` 前缀 8 + 最长 64 = 72，必须把行缓冲提高到 **128**，否则长编号被截断。
- `OK SETCODE` 必须在 `ESP.restart()` 之前输出并 `Serial.flush()`。
- 重启延迟 500ms；主机仍要容忍重启日志。
- `setcode` 不改 `fg_wifi` 的 WiFi 配置，也不改后端绑定。
- `setcode` 在所有模式下可用：`loop()` 在配网分支之前调用 `handleSerialCommands()`，所以 SoftAP 模式也能写编号。

### 6.4 启动顺序

`setup()` 顺序：

1. `Serial.begin(115200)`（保持现有）。
2. `deviceCodeInit()`。
3. `provisionConfigLoad()`。
4. 打印编号、来源（NVS / 编译期默认）、固件版本、后端 host:port。
5. 原有传感器、WiFi、配网逻辑。

不改变：BOOT 长按 3 秒只清 `fg_wifi`，不清 `fg_device`；连续连接失败进 AP；上报周期、传感器、阈值逻辑。

### 6.5 版本与兼容性

- `FIRMWARE_VERSION` 从 `0.5.0` 升到 `0.6.0`。
- 旧固件（0.5.0 及以前）继续用编译期 `DEVICE_CODE`；二维码和 App 扫码不受影响。
- 新固件未写 NVS 时回退 `FG-ESP32-001`；多板同号，后台必须把“未确认编号”视为失败，不生成完成二维码。
- 不改变分区表、Flash 大小、PSRAM 配置。
- 全量烧录后 NVS 为空，设备首次启动会进配网（如果没有 WiFi 配置）。

## 7. 固件打包

### 7.1 产物目录

```
firmware/
  tools/package_firmware.py
  dist/                         # 本地生成，不提交
    firmware-0.6.0.bin
    manifest.json
backend/
  firmware_images/              # 后端读取，不挂静态目录
    manifest.json
    firmware-0.6.0.bin
```

仓库只提交脚本、目录说明和测试；不提交 1MB 级 bin。部署或演示前运行打包脚本 `--install`。目录为空时后台显示“暂无可用固件，请先运行打包脚本”，不报 500。

### 7.2 打包脚本

`firmware/tools/package_firmware.py`：

1. 可选执行 `pio run`（默认执行；`--skip-build` 跳过）。
2. 检查 `firmware/.pio/build/flower_guardian/{bootloader.bin,partitions.bin,firmware.bin}` 存在。
3. 定位 `boot_app0.bin`：
   - 优先 `--boot-app0`；
   - 否则用 `PLATFORMIO_CORE_DIR` 或 `~/.platformio` 下 `packages/framework-arduinoespressif32/tools/partitions/boot_app0.bin`；
   - 找不到就报错，不猜。
4. 从 `src/main.cpp` 解析 `FIRMWARE_VERSION`；若传 `--version`，两者必须一致。
5. 用 esptool 合并：

```bash
python -m esptool --chip esp32s3 merge_bin \
  --flash_mode qio --flash_freq 80m --flash_size 16MB \
  -o dist/firmware-0.6.0.bin \
  0x0    .pio/build/flower_guardian/bootloader.bin \
  0x8000 .pio/build/flower_guardian/partitions.bin \
  0xe000 <boot_app0.bin> \
  0x10000 .pio/build/flower_guardian/firmware.bin
```

> `pio run -t merge` 在当前 PlatformIO 6.2.0 上不可用，会报 `Do not know how to make File target merge`；脚本必须直接调用 esptool。

6. 计算 SHA-256、文件大小，写 `dist/manifest.json`。
7. `--install` 时把 bin 和 manifest 复制到 `backend/firmware_images/`，先写临时文件再原子替换。

### 7.3 manifest 格式

```json
{
  "items": [
    {
      "version": "0.6.0",
      "file": "firmware-0.6.0.bin",
      "size": 1234567,
      "sha256": "64位小写十六进制",
      "built_at": "2026-11-30T12:00:00Z",
      "chip": "esp32s3",
      "flash_size": "16MB",
      "notes": "通用固件；设备编号烧录后写入 NVS"
    }
  ]
}
```

约束：`file` 必须等于 `firmware-<version>.bin`；`version` 只允许 `^[0-9A-Za-z._-]{1,32}$`；`size`/`sha256` 必须与文件一致；可保留多个版本，后台默认选 `built_at` 最新。

### 7.4 构建命令

```bash
cd firmware
pio run
python3 tools/package_firmware.py --version 0.6.0 --install
```

若当前 shell 没有 `pio`，用 `PLATFORMIO_CORE_DIR=/tmp/fg-pio-core` 等已有环境；脚本不修改仓库外全局配置。

## 8. 后端设计

### 8.1 新增管理员依赖

当前 `get_current_admin_user` 在 `devices.py:68`、`admin_users.py:25`、`orders.py:20`、`products.py:15`、`admin_plants.py:69`、`admin_stats.py:16` 重复定义。

新增 `backend/app/api/deps.py`，只放一份：

```python
def get_current_admin_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
```

新模块从这里导入；存量模块本期不重构，避免无谓跨文件改动。

### 8.2 固件接口

新增 `backend/app/api/endpoints/admin_firmware.py`，prefix `/api/admin/firmware`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/firmware` | 列出 manifest 版本；空目录返回 `{"items": []}` |
| GET | `/api/admin/firmware/{version}/download` | 鉴权下载合并镜像 |

列表响应：

```json
{
  "items": [
    {
      "version": "0.6.0",
      "file": "firmware-0.6.0.bin",
      "size": 1234567,
      "sha256": "...",
      "built_at": "2026-11-30T12:00:00Z",
      "chip": "esp32s3",
      "flash_size": "16MB",
      "notes": "..."
    }
  ]
}
```

下载：

- 只接受 manifest 中存在的 `version`；版本号先做正则校验。
- 文件名必须严格等于 `firmware-<version>.bin`；用 `Path.resolve()` 校验仍在 `firmware_images` 下，防路径穿越。
- 返回 `FileResponse`，`media_type="application/octet-stream"`，`filename` 为文件名。
- 响应头 `Cache-Control: no-store`、`X-Firmware-Sha256: <sha256>`。
- 下载前重新计算文件 SHA-256；与 manifest 不一致返回 503「固件文件校验失败，请重新打包」。
- manifest 缺失/JSON 损坏/条目非法：列表返回空并记录 warning；下载 404/503，不抛未捕获异常。

路径：

```python
FIRMWARE_DIR = Path(__file__).resolve().parents[3] / "firmware_images"
```

### 8.3 二维码接口

新增 `backend/app/api/endpoints/admin_qr.py`，prefix `/api/admin`。独立 prefix，避免和 `/api/admin/devices/{code}` 的静态/动态路由顺序纠缠。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/devices/{code}/qr` | 单台：payload、PNG data URI、设备名/样式（若有） |
| POST | `/api/admin/qr-sheet` | 批量 A4 HTML；body `{"codes": ["..."]}` |

单台响应：

```json
{
  "code": "FG-ESP32-002",
  "payload": "FG1:FG-ESP32-002:1a2b3c4d",
  "png_data_uri": "data:image/png;base64,...",
  "plant_name": "客厅绿萝",
  "plant_style": "pothos"
}
```

规则：

- `code` 先 `normalize_device_code`，再 `is_valid_device_code`；非法 400「设备编号格式不正确」。
- 设备不存在也允许生成；`plant_name`/`plant_style` 为 `null`。新板还没上报时也能先打印贴纸。
- payload 必须调用 `build_qr_payload(code)`，不在前端或本模块重写 HMAC。
- PNG 用 `qrcode.QRCode(box_size=10, border=2)`，`data:image/png;base64,...`。
- 批量 `codes` 长度 1..50；逐个 normalize/校验；重复去重并保持顺序；任一非法 400，指出第几个。
- 批量 HTML 复用 `backend/scripts/generate_qr_sheet.py` 的 `render_sheet(cards, title=...)`；cards 为 `{"code": code, "name": plant_name or ""}`。不要复制模板。
- 返回 `HTMLResponse`，`Content-Disposition: inline; filename="pot-qr-sheet.html"`；文本由 `render_sheet` escape。
- 不返回 `SECRET_KEY`、不返回 HMAC 中间值；payload 本身可返回，因为贴纸要印。

### 8.4 数据模型

新增 `backend/app/schemas/admin_firmware.py`：

```python
class AdminFirmwareItem(BaseModel):
    version: str
    file: str
    size: int
    sha256: str
    built_at: str
    chip: str = "esp32s3"
    flash_size: str = "16MB"
    notes: str = ""

class AdminFirmwareList(BaseModel):
    items: list[AdminFirmwareItem]
```

二维码 schema：

```python
class AdminDeviceQrResponse(BaseModel):
    code: str
    payload: str
    png_data_uri: str
    plant_name: str | None = None
    plant_style: str | None = None

class AdminQrSheetRequest(BaseModel):
    codes: list[str] = Field(min_length=1, max_length=50)
```

### 8.5 错误与审计

| 场景 | 状态码 | detail |
| --- | --- | --- |
| 未登录 | 401 | 现有鉴权文案 |
| 非 admin | 403 | `Admin access required` |
| 编号非法 | 400 | `设备编号格式不正确` |
| 版本不存在 | 404 | `固件版本不存在` |
| 文件不存在/校验失败 | 503 | `固件文件不可用，请重新打包` |
| manifest 为空 | 200 | `{"items": []}` |
| 批量超过 50 | 422/400 | `一次最多生成 50 张二维码` |

审计：`logging.info` 记录 `admin_id`、动作（`firmware.download`/`qr.single`/`qr.sheet`）、`code`/`version`、结果；不新增表，不记录 token。

### 8.6 后端测试

新增 `backend/tests/test_admin_firmware.py`、`backend/tests/test_admin_qr.py`，覆盖：

- 未登录 401、普通用户 403、admin 200。
- manifest 缺失返回空列表；损坏 manifest 不 500。
- 下载内容与 fixture 字节一致；`X-Firmware-Sha256` 正确；路径穿越/非法版本 404。
- 文件被篡改时下载 503。
- QR 合法编号返回 payload 与 PNG；payload 与 `build_qr_payload` 一致。
- QR 非法编号 400；未知但合法编号返回 null 名称。
- 批量去重、顺序、50 上限、HTML escape（名称含 `<script>`）。
- 响应中不出现 `SECRET_KEY` 值。

命令：`cd backend && python3 -m pytest`；qrcode 若未装系统环境，沿用 `PYTHONPATH=/tmp/fg_qr_deps`。

## 9. 管理后台设计

### 9.1 路由与导航

修改：

- `web/src/admin/routes.ts`
  - `RouteKey` 加 `"deviceFlash"`。
  - `ROUTES.deviceFlash = { title: "固件烧录", group: "传感器", iconName: "cpu" }`。
  - `NAV_GROUPS` 的「传感器」变为 `["devices", "deviceFlash", "alerts"]`。
  - `SIDEBAR_NAV` 在 `devices` 后插入 `{ kind: "route", key: "deviceFlash" }`。
  - `pathForRoute("deviceFlash")` 返回 `"/devices/flash"`。
  - `routeKeyFromPath` 必须先判断 `parts[0] === "devices" && parts[1] === "flash"` 返回 `"deviceFlash"`，再走 `devices/:code`；否则 `/devices/flash` 会被当成设备详情。
- `web/src/admin/router.tsx`
  - 在 `devices/:code` 之前注册 `{ path: "devices/flash", element: <DeviceFlash /> }`。
- `web/src/admin/views/Devices.tsx`
  - 页头加「烧录固件」链接；加「二维码贴纸」按钮，打开批量弹窗。
- `web/src/admin/views/DeviceDetail.tsx`
  - 页头加「二维码」按钮；加「重新烧录」链接到 `/devices/flash?code=<code>`。

不新增侧边栏体系；沿用 `SIDEBAR_NAV` 和图标名。

### 9.2 烧录页状态机

新增 `web/src/admin/views/DeviceFlash.tsx`。状态：

```ts
type FlashStep =
  | "env"        // 检查浏览器/安全上下文
  | "firmware"   // 选择版本
  | "code"       // 输入并校验编号
  | "port"       // 选择串口
  | "flashing"   // 写镜像
  | "identity"   // 写编号
  | "done"       // 二维码
  | "error";
```

页面从上到下：

1. **环境检查**
   - `window.isSecureContext === true` 且 `"serial" in navigator`。
   - 不满足时显示阻断卡片：原因、当前 URL、正确地址 `http://localhost:8000/admin/#/devices/flash`、Chrome/Edge 提示。不显示“选择串口”。
   - 通过时显示绿色「当前浏览器支持 Web Serial」。
2. **固件选择**
   - `GET /api/admin/firmware`；空列表显示打包命令，不显示下一步。
   - 默认选 `built_at` 最新；下拉可切换。
   - 显示版本、大小、SHA-256 前 12 位、构建时间。
3. **设备编号**
   - 输入自动转大写、去首尾空格；前端校验 `^[A-Z0-9][A-Z0-9_-]{2,63}$`。
   - 显示最终 AP 热点名 `code.slice(0, 32)`；超过 32 字符提示“热点名会截断，App 会按同一规则连接”。
   - 点「检查编号」调 `GET /api/admin/devices/{code}`：
     - 404：显示“新设备，首次上报后自动建档”；
     - 200：显示名称、位置、是否绑定；
     - 已绑定：黄色警告“该编号已绑定账号。重新烧录会清空设备本地 WiFi，账号绑定保留；烧录后需要用 App 重新配网”。
   - 合法编号才允许下一步。
4. **选择串口**
   - 显示 `navigator.serial.getPorts()` 已授权端口；按钮「选择串口」调 `requestPort()`（必须用户点击）。
   - 显示 `getInfo()` 的 `usbVendorId`/`usbProductId`（十六进制）；没有就不显示。
   - 提示：USB 数据线；CH340/CP210x 需驱动；不要选错调试串口。
5. **烧录**
   - 点击「开始烧录」后：下载 bin（Bearer，60s）→ 浏览器 `crypto.subtle.digest("SHA-256")` 校验 → 动态 `import("esptool-js")` → 打开端口 → `writeFlash`。
   - 进度条显示百分比和阶段；禁止重复点击；`beforeunload` 提示。
   - `eraseAll: true`、`compress: true`、`flashSize: "16MB"`、`flashMode: "qio"`、`flashFreq: "80m"`。
   - 成功后关闭 loader/port，等待 2 秒，进 identity；失败显示 esptool 错误摘要和「重新烧录」。
6. **写编号**
   - 重新打开串口 `baudRate: 115200`；发送 `setcode <CODE>` 加换行。
   - 读行最多 8 秒；成功条件是收到以 `OK SETCODE <CODE>` 开头的行；收到 `ERR SETCODE ...` 立即失败。
   - 8 秒无响应重试最多 2 次（每次重新打开/等待 1 秒）；仍失败显示“固件已烧录，编号未确认”，提供「重试写编号」和「重新烧录」，**不显示完成二维码**。
   - 成功后关闭串口，进 done。
7. **完成**
   - 调 `GET /api/admin/devices/{code}`；404 则 `POST /api/admin/devices` 建默认档案 `{code, name: "花盆 " + code, location: ""}`；409 忽略并重读；其他错误只提示“设备档案未创建，首次上报会自动创建”，不阻断二维码。
   - 调 `GET /api/admin/devices/{code}/qr`，显示 PNG、编号、AP 热点名。
   - 按钮：`打印贴纸`（批量接口，单张）、`查看设备`（跳 `/devices/<code>`）、`再烧一块`（回 code 步骤，保留固件版本）。

### 9.3 esptool-js 集成

新增 `web/src/admin/flash/serial.ts`，封装：

```ts
export type FlashProgress = { percent: number; stage: string };

export async function flashMergedImage(
  port: SerialPort,
  image: ArrayBuffer,
  onProgress: (p: FlashProgress) => void,
): Promise<void>;
```

实现要点：

- 动态 `import("esptool-js")`，避免不支持 Web Serial 的浏览器首屏报错。
- 参考 API（以实际安装版本的类型定义为准）：

```ts
const { ESPLoader, Transport } = await import("esptool-js");
const transport = new Transport(port, true);
const loader = new ESPLoader({
  transport,
  baudrate: 921600,
  terminal: {
    clean() {},
    write(line: string) { console.debug(line); },
    writeLine(line: string) { console.debug(line); },
  },
});
await loader.main();
await loader.writeFlash({
  fileArray: [{ data: new Uint8Array(image), address: 0x0 }],
  flashSize: "16MB",
  flashMode: "qio",
  flashFreq: "80m",
  eraseAll: true,
  compress: true,
  reportProgress: (fileIndex, written, total) => {
    onProgress({ percent: Math.round((written / total) * 100), stage: "写入" });
  },
});
await loader.after("hard_reset"); // esptool-js 0.7.1 没有 hardReset()
```

- 若安装版本参数名/结构不同，以 `node_modules/esptool-js/lib` 类型为准；设计不把字段名当不可变契约。
- 连接失败、端口占用、用户取消、设备未进下载模式，都归一为可读错误。
- 结束必须 `transport.disconnect()` / 释放 reader，否则写编号阶段打不开同一端口。

### 9.4 写编号串口

新增 `web/src/admin/flash/identity.ts`：

```ts
export async function writeDeviceCode(
  port: SerialPort,
  code: string,
  timeoutMs = 8000,
): Promise<void>;
```

实现要点：

- 打开 `{ baudRate: 115200 }`；写 `setcode <CODE>` 加换行，UTF-8。
- 用 `port.readable` 的 reader 按行累积；允许前面有启动日志。
- 匹配 `OK SETCODE <CODE>`（精确编号）；收到 `ERR SETCODE` 抛错。
- 超时/断开时 cancel + releaseLock + `port.close()`。
- 失败后页面可重试；重试前等待 1 秒，避免设备还在重启。

### 9.5 二维码入口

新增 `web/src/admin/components/DeviceQrModal.tsx`：

- props：`open`、`code`、`plantName?`、`onClose`。
- `open` 时调 `GET /api/admin/devices/{code}/qr`；加载/失败/重试。
- 显示 `<img src={png_data_uri}>`、编号、名称；「打印贴纸」调批量接口并打开打印页。
- 关闭时清空状态；旧请求回来不能覆盖新编号（`requestId` 或 `AbortController`）。

新增 `web/src/admin/components/QrSheetModal.tsx`：

- 文本域：每行一个编号，也接受逗号/空格；最多 50；实时去重、转大写、显示数量。
- 「生成并打印」`POST /api/admin/qr-sheet`，拿 `Blob` → `URL.createObjectURL` → `window.open`；打印后 `revokeObjectURL`。
- 错误提示：编号非法、超过 50、后端不可用。
- 弹窗被拦截时，改为当前页显示下载链接/提示。

### 9.6 API 客户端

在 `web/src/admin/data/api.ts` 增加：

```ts
firmware: (): Promise<{ items: AdminFirmware[] }> =>
  request("/api/admin/firmware"),

downloadFirmware: async (version: string): Promise<{ blob: Blob; sha256: string }> => {
  // 不能用 request()：它按文本解析；这里要 ArrayBuffer/Blob
  // fetch(apiBase() + "/api/admin/firmware/" + encodeURIComponent(version) + "/download",
  //       { headers: { Authorization: "Bearer " + getToken() }, signal })
},

deviceQr: (code: string): Promise<AdminDeviceQr> =>
  request("/api/admin/devices/" + encodeURIComponent(code) + "/qr"),

qrSheet: async (codes: string[]): Promise<Blob> => {
  // POST /api/admin/qr-sheet，body { codes }，返回 Blob
},
```

要求：

- 下载超时 60s（现有 `request` 默认 12s 不够）。
- `downloadFirmware` 从 manifest 返回的 `sha256` 或响应头取校验值；两者都有时以 manifest 为准。
- 新类型放 `web/src/admin/data/types.ts`：`AdminFirmware`、`AdminDeviceQr`。
- 错误继续用 `ApiError`，页面只展示 `message`，不展示堆栈。

### 9.7 前端依赖

- 运行时：`esptool-js`（仅烧录页动态加载）。
- 开发类型：`@types/w3c-web-serial`（或本地 `serial.d.ts`，二选一）。
- 不引入二维码库：PNG/HTML 都由后端生成。
- 构建：`npm install` 后更新 `package-lock.json`；网络不可用必须报告 BLOCKED，不能伪造安装结果。

### 9.8 前端测试

新增 `web/src/admin/flash/format.test.ts`、`web/src/admin/routes.test.ts` 等纯函数测试：

- 编号 trim/大写/正则；`setcode` 长度边界 3/64/65。
- `apSsid(code)` 截断到 32。
- `routeKeyFromPath("/devices/flash") === "deviceFlash"`；`"/devices/FG-ESP32-001"` 仍是 `deviceDetail`。
- manifest 选择最新版本；空列表。
- `QrSheetModal` 的编号解析/去重/50 上限（纯函数部分）。
- 不 mock Web Serial 做“假烧录成功”；真实烧录只能硬件验证。

## 10. 端到端流程

### 10.1 首次烧录

1. 运行后端；确认 admin 静态资源已构建并复制到 `backend/admin_ui/admin`。
2. 运行打包脚本，生成 `backend/firmware_images/firmware-0.6.0.bin` 和 manifest。
3. 操作员在**后端这台电脑**打开 `http://localhost:8000/admin/#/devices/flash`，登录 admin。
4. 选择 0.6.0；输入 `FG-ESP32-002`；检查编号。
5. USB 连接板子，选择串口；开始烧录。
6. 烧录成功；页面自动写 `setcode FG-ESP32-002`；收到 `OK SETCODE`。
7. 页面建/查设备档案，显示二维码；打印贴纸。
8. 贴纸贴到对应花盆；App 扫码 → 认领 → 配网 → 建花盆。

### 10.2 重烧已绑定设备

1. 同一编号重烧；页面提示“账号绑定保留，本地 WiFi 清空”。
2. 烧录 + 写编号。
3. 设备重启后没有 WiFi，进 AP；App 重新配网。
4. 后端绑定和植物记录不变；不需要重新认领。

### 10.3 只打印二维码

1. 设备详情 → 二维码 → 打印贴纸；或设备列表 → 二维码贴纸 → 输入多个编号。
2. 后端签名生成；浏览器打印 A4。
3. 不需要烧录，不需要串口。

### 10.4 未来 HTTPS

1. 后台部署到 HTTPS 域名。
2. 同一烧录页可用；`isSecureContext` 为 true，`navigator.serial` 可用。
3. 不再要求 localhost；仍要求 Chrome/Edge 桌面版和 USB 线。
4. 不需要改前端烧录代码；只需确认 HTTPS 证书、CORS 和反向代理允许 1MB 级响应。

## 11. 测试与验收

### 11.1 自动化

| 层 | 命令 | 通过标准 |
| --- | --- | --- |
| 后端 | `cd backend && python3 -m pytest tests/test_admin_firmware.py tests/test_admin_qr.py -v` | 全部通过 |
| 后端回归 | `cd backend && python3 -m pytest` | 本分支新增 0 失败；既有 recognition 失败单独记录 |
| Web | `cd web && npm run test` | 新增纯函数测试通过，既有不回归 |
| Web 类型 | `cd web && npm run typecheck` | 新增文件 0 错误；既有错误不增加 |
| Web 构建 | `cd web && npm run build` | 成功，`dist/admin` 产出 |
| 固件 | `cd firmware && PLATFORMIO_CORE_DIR=/tmp/fg-pio-core pio run` | SUCCESS；记录 RAM/Flash |
| 打包 | `python3 firmware/tools/package_firmware.py --version 0.6.0 --install` | bin + manifest 生成，SHA-256 一致 |

### 11.2 手工验收（需要硬件）

- 空白 ESP32-S3：烧录 → 写编号 → QR → App 扫码认领 → 配网 → 首条读数。
- 两块板连续烧录：编号不同；后端两条设备；二维码分别可扫。
- 非法编号：前端阻断；直接调后端也 400。
- 烧录中断（拔线/关页面）：页面失败；重新插线可重烧；不显示二维码。
- 写编号超时：页面显示“编号未确认”；重试成功；二维码只在成功后出现。
- 已绑定设备重烧：绑定保留；App 重新配网后数据回到原设备。
- 局域网 IP 打开后台：烧录页阻断；二维码仍可生成。
- 打印 A4：尺寸、边距、二维码可扫；至少手机扫一张。

### 11.3 当前环境无法验证

- 真实 USB 串口、Web Serial 权限弹窗、esptool-js 与具体板子的握手。
- ESP32-S3 的 USB-JTAG/UART 两个接口差异、CH340/CP210x 驱动。
- 烧录后重启时序、`setcode` 确认在真实 USB 串口上的稳定性。
- iOS/Android App 扫码与配网完整闭环。
- 打印机边距和贴纸实际尺寸。

实现报告必须如实标注；不能把“编译通过”写成“硬件验证通过”。

## 12. 上线与运维

### 12.1 部署步骤

```bash
# 1. 构建后台
cd web
npm run build

# 2. 复制到后端静态目录（按现有部署方式）
#    dist/admin -> backend/admin_ui/admin
#    dist/*     -> backend/admin_ui/

# 3. 构建并安装固件
cd ../firmware
pio run
python3 tools/package_firmware.py --version 0.6.0 --install

# 4. 静态资源有变更时重启后端
```

后端每次请求读 `firmware_images/manifest.json`，新增固件不需要重启；替换 admin 静态资源后要刷新/重启静态服务。

### 12.2 操作员前置条件

- Chrome 或 Edge 桌面版（建议最新稳定版）。
- 后端运行在本机；用 `http://localhost:8000/admin/#/devices/flash` 打开。
- USB 数据线（能传数据，不是只充电线）。
- 系统已识别串口；Windows 可能需要 CH340/CP210x 驱动。
- 板子进入下载模式；若自动复位失败，按住 BOOT 再点 RESET。

### 12.3 回滚

- 后台代码回滚不影响已烧录设备；设备仍用 NVS 编号。
- 固件回滚到 0.5.0 时，编号回编译期 `DEVICE_CODE`；同批板会同号，不建议。
- 已打印二维码不因后台回滚失效；只要 `SECRET_KEY` 不变，签名仍可验。
- 换 `SECRET_KEY` 会使旧贴纸全部失效；上线前固定密钥。

## 13. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 通过局域网 IP 打开 | `navigator.serial` 不存在 | 页面检测 `isSecureContext`，给出 localhost 地址；文档写明 |
| 浏览器不支持 | Safari/Firefox/手机无法烧录 | 明确提示 Chrome/Edge 桌面版 |
| USB 线/驱动问题 | 找不到串口或连接失败 | 文档列驱动、数据线、换口；显示 `getInfo()` |
| 板子未进下载模式 | esptool 连接失败 | 提示按 BOOT+RESET；保留重试 |
| 烧录中断/页面关闭 | 板子可能停在半成品 | `beforeunload` 警告；失败后必须重烧；不显示二维码 |
| 写编号失败 | 回退默认 `FG-ESP32-001`，多板同号 | 不显示完成二维码；重试；页面明确“编号未确认” |
| 编号超过 32 字符 | AP SSID 截断，操作员困惑 | 显示截断后的热点名；App 已按 slice(0,32) 兼容 |
| 已绑定设备重烧 | 本地 WiFi 清空，设备离线 | 页面警告；App 重新配网；绑定保留 |
| 固件文件被替换 | 烧录不可信镜像 | manifest SHA-256 + 浏览器校验 + 后端下载前校验；仅 admin 可下载 |
| manifest 与 bin 不一致 | 下载 503 | 打包脚本原子安装；后端校验；页面提示重新打包 |
| 二维码密钥轮换 | 旧贴纸失效 | 上线前固定 `SECRET_KEY`；文档标注 |
| 批量二维码含特殊字符 | HTML 注入 | 复用 `render_sheet` 的 `html.escape`；测试覆盖 |
| `setcode` 行缓冲 64 截断 | 长编号写入失败 | 行缓冲提高到 128；编号上限 64；测试边界 |
| 串口被其他工具占用 | 打不开/写失败 | 关闭 PlatformIO monitor/串口助手；重插 USB |
| 后台 CORS/下载超时 | 下载失败 | 下载单独 60s；同源部署优先；错误可重试 |
| 无硬件验证 | 真实时序未知 | 验收清单列手工项；报告如实标注 |

## 14. 默认决策（评审时请确认）

1. **允许重烧已绑定设备**，保留账号绑定，但清空本地 WiFi；页面强警告并要求 App 重新配网。
2. **编号上限 64 字符**，与后端/固件一致；超过 32 字符提示 AP SSID 会截断，不禁止。
3. **固件 bin 不提交仓库**，只提交打包脚本和 manifest 结构；部署时 `--install` 生成。
4. **批量二维码上限 50 张**，一次 A4；超过分两批。
5. **烧录页放「传感器」导航组**，路径 `/devices/flash`；不新建顶级菜单。
6. **二维码由后端生成**，管理端不引入二维码库，不接触 `SECRET_KEY`。
7. **本期不做 HTTPS 兼容层**；只做 localhost 检测和提示，HTTPS 上线后自然可用。

## 15. 验收清单

- [ ] 固件新增 `device_identity`，`deviceCode()` 在 5 处替换完成，NVS 优先、编译期兜底。
- [ ] `setcode`/`getcode` 可用，行缓冲 128，`OK SETCODE` 在重启前输出。
- [ ] `FIRMWARE_VERSION` 为 `0.6.0`，`pio run` 成功。
- [ ] 打包脚本生成合并镜像和 manifest，SHA-256 可复算。
- [ ] 后端固件列表/下载鉴权、校验、路径安全通过测试。
- [ ] 后端单张/批量二维码接口复用现有签名与贴纸渲染，escape 测试通过。
- [ ] 后台新增 `/devices/flash` 路由，`routeKeyFromPath` 不再误判。
- [ ] 烧录页有安全上下文/浏览器检测、编号校验、串口选择、进度、失败重试。
- [ ] 烧录成功但编号未确认时不显示二维码。
- [ ] 设备详情可看/打印单张二维码；设备列表可批量打印贴纸。
- [ ] 已绑定设备重烧提示完整；App 重新配网后绑定保留。
- [ ] 局域网 IP 打开时烧录页阻断，二维码仍可用。
- [ ] 自动化测试、类型检查、构建、固件编译全部通过；未验证硬件项如实记录。
