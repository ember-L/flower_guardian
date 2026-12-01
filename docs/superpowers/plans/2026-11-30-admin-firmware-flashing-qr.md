# 管理后台固件烧录与二维码生成实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 在 Web 管理后台完成“选通用固件 → 烧录 ESP32-S3 → 串口写入唯一设备编号 → 生成二维码贴纸”的闭环，并复用现有后端签名与 App 扫码逻辑。

**Architecture:** 固件新增 NVS 设备身份模块，一份 0.6.0 镜像可烧任意多块板，烧录后通过串口 setcode 写号；打包脚本把 bootloader、分区表、boot_app0、application 合并为 0x0 镜像并生成 manifest；FastAPI 只向 admin 提供固件下载和二维码接口；React 后台用 Web Serial + esptool-js 烧录，再用 115200 串口等待 OK SETCODE 后才展示二维码。

**Tech Stack:** ESP32-S3 Arduino / PlatformIO 6.2、Python 3.13 + pytest、FastAPI + SQLAlchemy + Pydantic v2、React 18 + Vite 6 + TypeScript 5.7 + vitest 2.1、esptool-js + Web Serial、qrcode[pil]。

**Spec:** docs/superpowers/specs/2026-11-30-admin-firmware-flashing-qr-design.md（已批准）

## Global Constraints

- 不修改 App、不修改二维码 payload 格式、不修改 HMAC 算法、不修改现有 /api/devices/claim 和 /api/devices/{code}/pot 行为。
- 设备编号唯一规范：先 trim、再转大写，必须匹配 ^[A-Z0-9][A-Z0-9_-]{2,63}$。前端、后端、固件三处必须一致。
- 二维码 payload 只能由 backend/app/core/device_qr.py 的 build_qr_payload 生成；前端和 admin_qr 不得重写 HMAC。
- 固件 bin 不提交仓库；只提交打包脚本、空目录说明和 manifest 结构。backend/firmware_images 不挂静态目录。
- 烧录页只能在安全上下文使用：window.isSecureContext 为 true 且 navigator.serial 存在；http://localhost 或 http://127.0.0.1 之外必须阻断并显示正确地址。
- 编号写入必须以收到精确的 OK SETCODE <CODE> 为成功；没有确认不得进入完成态、不得请求或展示二维码。
- 所有新增后端接口只允许 role=admin；普通用户 403，未登录 401。
- 不 mock Web Serial 做“假烧录成功”。没有 ESP32 硬件时，自动化只覆盖纯函数、API、构建和静态契约，报告必须如实写“未做硬件验证”。
- Python 测试统一用 python3 -m pytest。qrcode/Pillow 若系统环境不可写，使用 PYTHONPATH=/tmp/fg_qr_deps。PlatformIO 使用 PLATFORMIO_CORE_DIR=/tmp/fg-pio-core。
- Web 测试用 cd web && npm run test；类型检查用 npm run typecheck；构建用 npm run build。不要只跑 tsc 而漏掉 vite/prerender。
- 提交步骤只有在用户明确授权 git 时执行；未授权时跳过提交，并在最终报告记录“未提交”和改动文件清单。不得执行 git add -A。

## Review Focus

1. **编号规范化不一致**：前端小写/空格、后端旧接口、固件 setcode 三处若任一处未 trim/uppercase，会生成第二个 Device 或写进错误 NVS 值。Task 1、Task 3、Task 4、Task 5 都必须有边界测试。
2. **setcode 假成功/时序**：设备重启日志里可能残留旧内容；只有精确匹配当前编号的 OK SETCODE 才算成功。行缓冲必须从 64 提到 128，ACK 必须在 restart 前 flush。Task 1、Task 6 必须有测试或可检查断言。
3. **镜像完整性**：manifest 的 version/file/size/sha256 必须与 bin 一致；下载必须防路径穿越、重新计算 SHA、篡改时 503；浏览器必须再校验一次。Task 2、Task 3、Task 6 覆盖。
4. **Web Serial 安全上下文与端口生命周期**：非 localhost 阻断；烧录后必须释放 reader/port，否则写号阶段打不开同一端口；失败不能落到 done。Task 6 的纯函数测试和手工清单覆盖。
5. **路由冲突与批量二维码注入**：/devices/flash 不能被 /devices/:code 吞掉；批量编号必须去重、保序、最多 50，名称必须 escape。Task 4、Task 5、Task 7 覆盖。

---

## Task 1: 固件设备身份模块与串口写号

**Files:**
- Create: firmware/include/device_identity.h
- Create: firmware/src/device_identity.cpp
- Create: firmware/tools/test_firmware_identity.py
- Modify: firmware/src/main.cpp
- Modify: firmware/src/wifi_provision.cpp

**Interfaces:**
- Consumes: wifi_config.h 的 DEVICE_CODE（仅作为兜底）、Preferences、Arduino String。
- Produces:
  - void deviceCodeInit();
  - const String &deviceCode();
  - bool deviceCodeSet(const String &raw, String &error);
  - bool deviceCodeIsProvisioned();
  - 串口命令 setcode <CODE>、getcode。

- [ ] **Step 1: 写静态契约测试（先失败）**

创建 firmware/tools/test_firmware_identity.py：

~~~python
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
main = (ROOT / "src" / "main.cpp").read_text(encoding="utf-8")
wifi = (ROOT / "src" / "wifi_provision.cpp").read_text(encoding="utf-8")
header = (ROOT / "include" / "device_identity.h").read_text(encoding="utf-8")
cpp = (ROOT / "src" / "device_identity.cpp").read_text(encoding="utf-8")


def test_header_contract():
    assert "void deviceCodeInit();" in header
    assert "const String &deviceCode();" in header
    assert "bool deviceCodeSet(const String &raw, String &error);" in header
    assert "bool deviceCodeIsProvisioned();" in header


def test_nvs_identity_contract():
    assert '"fg_device"' in cpp
    assert '"code"' in cpp
    assert "NVS_WRITE_FAILED" in cpp
    assert "DEVICE_CODE" in cpp  # 只允许在身份模块里兜底


def test_all_call_sites_use_identity_module():
    assert "deviceCodeInit();" in main
    assert main.count("deviceCode()") >= 2
    assert wifi.count("deviceCode()") >= 3
    assert "DEVICE_CODE" not in main
    assert "DEVICE_CODE" not in wifi
    assert '#include "device_identity.h"' in wifi


def test_serial_protocol_and_buffer():
    assert "OK SETCODE" in main
    assert "ERR SETCODE INVALID_CODE" in main
    assert "ERR SETCODE MISSING_CODE" in main
    assert "ERR SETCODE NVS_WRITE_FAILED" in main
    assert "line.length() > 128" in main
    assert "OK GETCODE" in main


def test_version_is_060():
    assert 'FIRMWARE_VERSION "0.6.0"' in main
~~~

- [ ] **Step 2: 运行测试确认失败**

Run: python3 -m pytest firmware/tools/test_firmware_identity.py -v
Expected: FAIL，device_identity.h 不存在或 main.cpp 仍直接使用 DEVICE_CODE。

- [ ] **Step 3: 实现身份模块、替换 5 处调用、加串口命令**

device_identity.h 使用上面的四个签名。

device_identity.cpp 要求：
- 静态 String g_code、bool g_from_nvs、bool g_ready。
- normalize：raw.trim()，再 toUpperCase()。
- valid：长度 3..64；首字符为 A-Z 或 0-9；其余字符为 A-Z、0-9、_、-。
- deviceCodeInit：Preferences prefs; prefs.begin("fg_device", true)；isKey("code") 时 getString；值合法则 g_code=值、g_from_nvs=true；否则 g_code=DEVICE_CODE、g_from_nvs=false，并打印 [identity] NVS 无有效编号，回退编译期默认。
- deviceCodeSet：normalize 后校验；空值 error="MISSING_CODE"；非法 error="INVALID_CODE"；prefs.begin("fg_device", false)，putString("code", code)，立即 getString 回读并比较；不一致或 putString 返回 0 时 error="NVS_WRITE_FAILED" 并返回 false；成功更新 g_code/g_from_nvs，返回 true。
- deviceCode 返回 g_code 的 const 引用；deviceCodeIsProvisioned 返回 g_from_nvs。

main.cpp：
- 在 includes 中加 #include "device_identity.h"。
- FIRMWARE_VERSION 改为 "0.6.0"。
- setup 在 Serial.begin(115200) 和 delay(500) 之后、任何日志和 provisionConfigLoad 之前调用 deviceCodeInit()。
- 启动日志改为 Serial.printf("设备编号: %s (%s)\n", deviceCode().c_str(), deviceCodeIsProvisioned() ? "NVS" : "编译期默认");。
- postReading 的 URL 用 String("/api/devices/") + deviceCode() + "/readings"。
- handleSerialCommands 的行缓冲上限改为 128。
- 命令解析前生成 String lower = line; lower.toLowerCase()；getcode 与 setcode 前缀都基于 lower 判断，但参数从原始 line 取，保留大小写后再由 deviceCodeSet 转大写。
- setcode 必须恰好一个参数：arg=line.substring(8); arg.trim(); arg.length()==0 时打印 ERR SETCODE MISSING_CODE；arg.indexOf(' ')>=0 或 arg.indexOf('\t')>=0 时打印 ERR SETCODE INVALID_CODE；否则调用 deviceCodeSet；成功打印 OK SETCODE <CODE>，Serial.flush()，delay(500)，ESP.restart()。
- help 追加 setcode 与 getcode 两行说明。

wifi_provision.cpp：
- include device_identity.h。
- /api/ping 的 device 字段、配网 HTML 的设备编号、SoftAP SSID 全部改用 deviceCode()；SSID 仍截断到 32。
- 若文件里有 kFirmwareVersion 常量，改为 "0.6.0"。

- [ ] **Step 4: 跑测试与编译**

Run: python3 -m pytest firmware/tools/test_firmware_identity.py -v
Expected: 5 passed。

Run: cd firmware && PLATFORMIO_CORE_DIR=/tmp/fg-pio-core pio run
Expected: SUCCESS；记录 RAM/Flash。不能把编译成功写成硬件验证成功。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add firmware/include/device_identity.h firmware/src/device_identity.cpp firmware/src/main.cpp firmware/src/wifi_provision.cpp firmware/tools/test_firmware_identity.py
git commit -m "feat(firmware): add NVS device identity and setcode command"

---

## Task 2: 固件合并镜像与 manifest 打包脚本

**Files:**
- Create: firmware/tools/package_firmware.py
- Create: firmware/tools/test_package_firmware.py
- Create: firmware/dist/.gitkeep
- Create: firmware/dist/.gitignore
- Create: backend/firmware_images/.gitkeep
- Create: backend/firmware_images/.gitignore

**Interfaces:**
- Consumes: firmware/.pio/build/flower_guardian/{bootloader.bin,partitions.bin,firmware.bin}；PlatformIO 的 tool-esptool。
- Produces:
  - parse_version(main_cpp: Path) -> str
  - resolve_esptool(explicit: str | None, core_dir: Path | None) -> list[str]
  - build_merge_command(esptool: list[str], build_dir: Path, boot_app0: Path, output: Path) -> list[str]
  - sha256_file(path: Path) -> str
  - install_artifacts(dist_dir: Path, backend_dir: Path) -> dict
  - CLI: --version、--skip-build、--boot-app0、--out-dir、--install、--backend-dir、--esptool。

- [ ] **Step 1: 写失败测试**

创建 firmware/tools/test_package_firmware.py，覆盖：
- parse_version 从临时 main.cpp 读出 0.6.0；缺失时抛 ValueError。
- build_merge_command 包含 merge_bin、--chip esp32s3、--flash_mode qio、--flash_freq 80m、--flash_size 16MB，以及 0x0、0x8000、0xe000、0x10000 四个偏移和对应路径。
- install_artifacts 把 bin 与 manifest 复制到 backend 目录，manifest 的 size/sha256 与文件一致；重复安装同一版本不产生重复条目。
- 缺 firmware-0.6.0.bin 时 install_artifacts 抛 FileNotFoundError。

测试使用 tmp_path 和最小 manifest，不调用真实 esptool。

- [ ] **Step 2: 运行测试确认失败**

Run: python3 -m pytest firmware/tools/test_package_firmware.py -v
Expected: FAIL，package_firmware 模块不存在。

- [ ] **Step 3: 实现脚本**

parse_version：正则 #define\s+FIRMWARE_VERSION\s+"([^"]+)"；版本必须匹配 ^[0-9A-Za-z._-]{1,32}$。

resolve_esptool：
- 显式 --esptool 优先，返回 [该路径]。
- 否则在 core_dir/packages/tool-esptool/esptool 存在时返回 [sys.executable, 该文件]。
- 否则 shutil.which("esptool")。
- 都没有时返回 [sys.executable, "-m", "esptool"]，让子进程报清晰错误。

build_merge_command 返回 esptool + ["--chip", "esp32s3", "merge_bin", "--flash_mode", "qio", "--flash_freq", "80m", "--flash_size", "16MB", "-o", output, "0x0", bootloader, "0x8000", partitions, "0xe000", boot_app0, "0x10000", firmware]。
esptool 是 resolve_esptool 返回的列表；当它是 [python, "-m", "esptool"] 时，列表已经包含模块参数，直接拼在 --chip 之前即可。

main：
- 默认执行 pio run（--skip-build 跳过），cwd=firmware。
- 定位 boot_app0：--boot-app0 优先；否则 core_dir 或 ~/.platformio 下的 packages/framework-arduinoespressif32/tools/partitions/boot_app0.bin；找不到报错。
- 版本：--version 与 parse_version 必须一致；未传则用 parse_version。
- 调 merge 生成 dist/firmware-<version>.bin。
- 写 dist/manifest.json，items 每项含 version/file/size/sha256/built_at/chip/flash_size/notes；built_at 用 UTC ISO8601。
- --install 时复制 bin 和合并后的 manifest 到 backend/firmware_images；先写 .tmp 再 os.replace；同版本替换、不同版本保留，按 built_at 降序。
- 脚本不修改仓库外全局配置。

.gitignore 内容：firmware/dist/.gitignore 忽略 * 但保留 .gitkeep 和 .gitignore；backend/firmware_images/.gitignore 忽略 *.bin，保留 .gitkeep、.gitignore、README.md。

- [ ] **Step 4: 跑测试与真实打包**

Run: python3 -m pytest firmware/tools/test_package_firmware.py -v
Expected: 4 passed。

Run: python3 firmware/tools/package_firmware.py --version 0.6.0 --install
Expected: 生成合并镜像、manifest；打印 SHA-256 与大小。若本机没有真实 build 产物或 esptool 不可用，报告 BLOCKED，不伪造文件。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add firmware/tools/package_firmware.py firmware/tools/test_package_firmware.py firmware/dist/.gitkeep firmware/dist/.gitignore backend/firmware_images/.gitkeep backend/firmware_images/.gitignore
git commit -m "feat(firmware): package merged image and manifest"

---

## Task 3: 后端 admin 依赖与固件接口

**Files:**
- Create: backend/app/api/deps.py
- Create: backend/app/schemas/admin_firmware.py
- Create: backend/app/api/endpoints/admin_firmware.py
- Create: backend/tests/test_admin_firmware.py
- Modify: backend/app/api/router.py

**Interfaces:**
- Consumes: backend/firmware_images/manifest.json 与 bin；get_current_user、get_db。
- Produces:
  - get_current_admin_user(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User
  - AdminFirmwareItem、AdminFirmwareList
  - GET /api/admin/firmware -> {"items": [...]}
  - GET /api/admin/firmware/{version}/download -> FileResponse

- [ ] **Step 1: 写失败测试**

创建 backend/tests/test_admin_firmware.py。fixture 用 SessionLocal 建唯一 admin 与普通用户，create_access_token({"sub": username})，yield 后清理 User。用 monkeypatch 把 admin_firmware.FIRMWARE_DIR 指向 tmp_path。

测试至少包含：
- 未登录 GET /api/admin/firmware 返回 401。
- 普通用户返回 403；admin 返回 200。
- 无 manifest 时返回 {"items": []}。
- manifest 损坏（写 "not json"）时返回 200 且 items=[]，不 500。
- 写 firmware-0.6.0.bin 和合法 manifest，下载返回相同字节，X-Firmware-Sha256 等于 sha256，Cache-Control 含 no-store。
- 版本不存在返回 404；版本含 ../ 返回 404。
- 下载前篡改 bin 返回 503。

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && python3 -m pytest tests/test_admin_firmware.py -v
Expected: FAIL，路由 404 或模块不存在。

- [ ] **Step 3: 实现**

deps.py：只放 get_current_admin_user，逻辑与 devices.py:68 相同，非 admin 抛 HTTPException(403, "Admin access required")。

schemas/admin_firmware.py：按设计 8.4 定义 AdminFirmwareItem、AdminFirmwareList；sha256 用 pattern 校验 64 位小写 hex，size 必须 >= 0。

admin_firmware.py：
- FIRMWARE_DIR = Path(__file__).resolve().parents[3] / "firmware_images"
- _load_manifest() 每次用 FIRMWARE_DIR / "manifest.json" 派生路径（不要用模块级 MANIFEST 常量，否则测试 monkeypatch FIRMWARE_DIR 不生效）；缺失/JSON 损坏/校验失败返回 [] 并 logging.warning；逐项校验 file 必须等于 firmware-<version>.bin、version 正则、sha256 64 hex、size 非负；非法项跳过。
- GET "" response_model=AdminFirmwareList，返回 _load_manifest()。
- GET "/{version}/download"：
  - 先正则校验 version，否则 404「固件版本不存在」。
  - 从 manifest 找到条目，否则 404。
  - candidate=(FIRMWARE_DIR / item.file).resolve()；FIRMWARE_DIR.resolve() 不在 candidate.parents 时 404。
  - 文件不存在、大小不符、sha256 不符 -> 503「固件文件不可用，请重新打包」。
  - FileResponse(media_type="application/octet-stream", filename=item.file, headers={"Cache-Control":"no-store","X-Firmware-Sha256":item.sha256})。
  - logging.info 记录 admin.id、version、结果，不记录 token。

router.py：from app.api.endpoints import admin_firmware；api_router.include_router(admin_firmware.router)。注意 include 顺序放在 devices_admin_router 之后即可。

- [ ] **Step 4: 跑测试**

Run: cd backend && python3 -m pytest tests/test_admin_firmware.py -v
Expected: 全部通过。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add backend/app/api/deps.py backend/app/schemas/admin_firmware.py backend/app/api/endpoints/admin_firmware.py backend/tests/test_admin_firmware.py backend/app/api/router.py
git commit -m "feat(admin): serve firmware manifest and downloads"

---

## Task 4: 后端单张与批量二维码接口

**Files:**
- Create: backend/app/schemas/admin_qr.py
- Create: backend/app/api/endpoints/admin_qr.py
- Create: backend/tests/test_admin_qr.py
- Modify: backend/app/api/router.py

**Interfaces:**
- Consumes: build_qr_payload、normalize_device_code、is_valid_device_code、scripts.generate_qr_sheet.render_sheet、Device。
- Produces:
  - GET /api/admin/devices/{code}/qr -> AdminDeviceQrResponse
  - POST /api/admin/qr-sheet body {"codes": [...]} -> HTMLResponse

- [ ] **Step 1: 写失败测试**

创建 backend/tests/test_admin_qr.py，fixture 建 admin、普通用户、一个 Device(code, name, plant_name="客厅<绿萝>", plant_style="pothos")，yield 后清理 DeviceAlert/SensorReading/Device/User。

测试至少包含：
- 未登录 401、普通用户 403、admin 200。
- GET .../qr 返回 code、payload 等于 build_qr_payload(code)、png_data_uri 以 data:image/png;base64, 开头、plant_name/plant_style 正确。
- 未知但合法编号返回 200，plant_name/plant_style 为 null。
- 非法编号返回 400，detail 含 设备编号格式不正确。
- POST /api/admin/qr-sheet 对 [code, code.lower(), code] 去重后只出现一个 class="sticker cut-line"。
- 名称含 <script> 时响应包含 &lt;script&gt;，不包含原始 <script>。
- codes 长度 51 返回 422；codes 为空返回 422。
- 响应文本不包含 SECRET_KEY 的值。

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && python3 -m pytest tests/test_admin_qr.py -v
Expected: FAIL，路由 404。

- [ ] **Step 3: 实现**

schemas/admin_qr.py：AdminDeviceQrResponse（code/payload/png_data_uri/plant_name/plant_style）与 AdminQrSheetRequest（codes: list[str] = Field(min_length=1, max_length=50)）。

admin_qr.py：
- router = APIRouter(prefix="/api/admin", tags=["admin-qr"])，所有路由 Depends(get_current_admin_user)。
- _png_data_uri(payload)：qrcode.QRCode(box_size=10, border=2)，add_data，make(fit=True)，PNG 写 BytesIO，base64，返回 data:image/png;base64,...。
- GET /devices/{code}/qr：normalize + is_valid；非法 400；查 Device；payload=build_qr_payload(code)；返回可空 plant_name/plant_style。
- POST /qr-sheet：先对每个 code normalize+校验，记录第几个非法，任一非法 400；按首次出现顺序去重；查这些 code 的 Device，cards=[{"code": code, "name": plant_name or ""}]；html=render_sheet(cards, title="护花使者花盆二维码")；HTMLResponse(html, headers={"Content-Disposition": 'inline; filename="pot-qr-sheet.html"'}).
- logging.info 记录 admin.id、动作、数量/编号，不记录 token。
- 不返回 SECRET_KEY/HMAC 中间值。

router.py：新增 import 与 api_router.include_router(admin_qr.router)。

- [ ] **Step 4: 跑测试**

Run: cd backend && python3 -m pytest tests/test_admin_qr.py -v
Expected: 全部通过。若 qrcode 未装，PYTHONPATH=/tmp/fg_qr_deps python3 -m pytest tests/test_admin_qr.py -v。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add backend/app/schemas/admin_qr.py backend/app/api/endpoints/admin_qr.py backend/tests/test_admin_qr.py backend/app/api/router.py
git commit -m "feat(admin): add single and batch QR endpoints"

---

## Task 5: Web 路由、API 客户端与纯函数基础

**Files:**
- Modify: web/src/admin/routes.ts
- Modify: web/src/admin/data/types.ts
- Modify: web/src/admin/data/api.ts
- Modify: web/package.json
- Modify: web/package-lock.json
- Create: web/src/admin/routes.test.ts
- Create: web/src/admin/flash/format.ts
- Create: web/src/admin/flash/format.test.ts
- Create: web/src/admin/data/api.firmware.test.ts

**Interfaces:**
- Consumes: 后端 Task 3/4 的接口。
- Produces:
  - RouteKey 增加 "deviceFlash"；pathForRoute("deviceFlash") === "/devices/flash"；routeKeyFromPath("/devices/flash") === "deviceFlash"。
  - type AdminFirmware、AdminDeviceQr。
  - api.firmware()、api.downloadFirmware(version)、api.deviceQr(code)、api.qrSheet(codes)。
  - normalizeDeviceCode、isValidDeviceCode、apSsid、parseCodesInput、newestFirmware、formatBytes。

- [ ] **Step 1: 写失败测试**

routes.test.ts 断言：
- routeKeyFromPath("/devices/flash") === "deviceFlash"
- routeKeyFromPath("/devices/FG-ESP32-001") === "deviceDetail"
- pathForRoute("deviceFlash") === "/devices/flash"
- routeTitle("deviceFlash") === "固件烧录"

format.test.ts 断言：
- normalizeDeviceCode(" fg-esp32-002 ") === "FG-ESP32-002"
- isValidDeviceCode 对 3/64 字符为 true，对 2/65/小写/中文/空格为 false
- apSsid("FG-" + "A".repeat(40)) 长度为 32
- parseCodesInput("b, a\nb; b，c") 返回 ["B","A","C"]，保序去重
- newestFirmware 选 built_at 最新；空数组返回 null
- formatBytes(0) 和 formatBytes(1234567) 有稳定输出

api.firmware.test.ts 用 vi.stubGlobal("fetch", ...) 断言：
- firmware() GET /api/admin/firmware
- deviceQr("FG/1") URL 编码为 FG%2F1
- qrSheet(["A","B"]) POST JSON，返回 Blob
- downloadFirmware 返回 blob 和 X-Firmware-Sha256，Authorization Bearer

- [ ] **Step 2: 运行测试确认失败**

Run: cd web && npm run test
Expected: FAIL，deviceFlash/format/api 方法不存在。

- [ ] **Step 3: 实现**

routes.ts：
- RouteKey 加 "deviceFlash"。
- ROUTES.deviceFlash = { title: "固件烧录", group: "传感器", iconName: "cpu" }。
- NAV_GROUPS 传感器 keys 改为 ["devices", "deviceFlash", "alerts"]。
- SIDEBAR_NAV 在 devices 后插入 { kind: "route", key: "deviceFlash" }。
- pathForRoute 加 case "deviceFlash": return "/devices/flash"。
- routeKeyFromPath 在 devices/:code 判断之前加 if (parts[0] === "devices" && parts[1] === "flash") return "deviceFlash"。

types.ts：按设计 8.4/8.3 加 AdminFirmware 与 AdminDeviceQr；字段与后端响应完全一致。

api.ts：
- firmware() 用 request("/api/admin/firmware")。
- deviceQr(code) 用 request("/api/admin/devices/" + encodeURIComponent(code) + "/qr")。
- downloadFirmware(version)：直接 fetch(apiBase()+...)，带 Authorization，AbortController 60s；!ok 时解析 detail 并抛 ApiError；返回 { blob, sha256: response.headers.get("X-Firmware-Sha256") || "" }。
- qrSheet(codes)：POST JSON { codes }，Accept text/html；!ok 解析 detail；返回 await response.blob()。
- 错误只暴露 ApiError.message，不返回堆栈。

format.ts：实现上面的纯函数；正则常量 DEVICE_CODE_RE 与后端一致；parseCodesInput 用 /[\s,，;；]+/ 分割，过滤空值，normalize 后去重保序。

package.json：npm install esptool-js；npm install -D @types/w3c-web-serial；更新 lockfile。若网络失败，报告 BLOCKED，不手写假 lock。

- [ ] **Step 4: 跑测试与类型检查**

Run: cd web && npm run test
Expected: 新增测试全部通过，既有测试不回归。

Run: cd web && npm run typecheck
Expected: 新增文件 0 错误；记录既有错误数。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add web/src/admin/routes.ts web/src/admin/routes.test.ts web/src/admin/data/types.ts web/src/admin/data/api.ts web/src/admin/data/api.firmware.test.ts web/src/admin/flash/format.ts web/src/admin/flash/format.test.ts web/package.json web/package-lock.json
git commit -m "feat(admin): add flash route, firmware api and format helpers"

---

## Task 6: 烧录页、Web Serial 与写号串口

**Files:**
- Create: web/src/admin/views/DeviceFlash.tsx
- Create: web/src/admin/flash/serial.ts
- Create: web/src/admin/flash/identity.ts
- Create: web/src/admin/flash/protocol.ts
- Create: web/src/admin/flash/protocol.test.ts
- Modify: web/src/admin/router.tsx

**Interfaces:**
- Consumes: Task 5 的 api.firmware/downloadFirmware/deviceQr/qrSheet、format 纯函数；esptool-js。
- Produces:
  - type FlashProgress = { percent: number; stage: string }
  - flashMergedImage(port: SerialPort, image: ArrayBuffer, onProgress: (p: FlashProgress) => void): Promise<void>
  - writeDeviceCode(port: SerialPort, code: string, timeoutMs?: number): Promise<void>
  - classifySetcodeLine(line: string, code: string): "ok" | "error" | "pending"
  - DeviceFlash 页面（路由 /devices/flash）。

- [ ] **Step 1: 写失败测试**

创建 protocol.test.ts：
- classifySetcodeLine("OK SETCODE FG-ESP32-002", "FG-ESP32-002") === "ok"
- 同一行但编号不同 === "pending"
- "ERR SETCODE NVS_WRITE_FAILED" === "error"
- 启动日志 "设备编号: FG-ESP32-001" === "pending"
- 空白/空行 === "pending"

- [ ] **Step 2: 运行测试确认失败**

Run: cd web && npm run test
Expected: FAIL，protocol 模块不存在。

- [ ] **Step 3: 实现协议、串口与页面**

protocol.ts：只做纯字符串判断；OK 必须前缀精确匹配 "OK SETCODE " + code，且 code 后不能再有非空白字符；ERR 前缀 "ERR SETCODE" 判 error。

serial.ts：
- 文件首行加 `/// <reference types="w3c-web-serial" />`。web/tsconfig.json 的 types 只有 vite/client，不加这一行 SerialPort/Serial 全局类型不可见，typecheck 会报 TS2304/TS2339；三斜线只写一次即可对整个 program 生效，不必改 tsconfig。
- 动态 import("esptool-js")。
- 已核实 esptool-js 0.7.1 类型：new Transport(port, true)；new ESPLoader({ transport, baudrate: 921600, terminal: { clean() {}, write(line) { console.debug(line); }, writeLine(line) { console.debug(line); } } })；await loader.main()；await loader.writeFlash({...})；await loader.after("hard_reset")（0.7.1 没有 hardReset 方法）；finally 必须 await transport.disconnect() 释放端口。
- writeFlash 参数：fileArray=[{data:new Uint8Array(image), address:0x0}]，flashSize:"16MB"，flashMode:"qio"，flashFreq:"80m"，eraseAll:true，compress:true，reportProgress 转 percent/stage。
- 以实际安装版本的 node_modules/esptool-js 类型为准调整字段；不把设计里的字段名当不可变契约。

identity.ts：
- port.open({ baudRate: 115200 })；writer 写 TextEncoder().encode("setcode " + code + "\n")；reader 循环读取并用 TextDecoder 累积；每读到一行先 trim() 去掉末尾 \r，再调用 classifySetcodeLine。
- OK 立即 resolve；ERR 抛 Error("设备拒绝编号：" + line)；8 秒超时抛 Error("编号写入超时")。
- finally cancel reader、releaseLock、writer.close、port.close，确保异常也能释放端口。
- 重试由页面负责，每次重试前等待 1 秒。

DeviceFlash.tsx：
- 状态机 env/firmware/code/port/flashing/identity/done/error；页面按设计 9.2 的七段渲染。
- 初始化检查 window.isSecureContext 和 "serial" in navigator；不满足显示阻断卡片、当前 URL、http://localhost:8000/admin/#/devices/flash 与 Chrome/Edge 提示，不显示选择串口。
- 挂载时 api.firmware()；空列表显示 python3 firmware/tools/package_firmware.py --version 0.6.0 --install，不显示下一步；默认选 newestFirmware。
- 编号输入 onChange 立即 normalize；显示 apSsid；点检查编号调 api.device(code)，404 显示“新设备，首次上报后自动建档”；200 显示 name/location/plant_name 与“档案已存在”。R10：管理端 AdminDeviceResponse 没有 user_id/has_plant，无法判断账号绑定；不臆造状态，始终显示黄色提示“重新烧录会清空设备本地 WiFi；若该编号已绑定账号，账号绑定保留，烧录后请用 App 重新配网”。
- 选择串口：getPorts() 列已授权端口；requestPort() 只能由点击触发；显示 getInfo() 的 vendor/product 十六进制。
- 开始烧录：await api.downloadFirmware(version)；crypto.subtle.digest("SHA-256") 必须与 api.firmware() 返回的该版本 manifest sha256 比较（优先 manifest，响应头只作参考），不一致直接失败；flashMergedImage；成功后关闭端口，等待 2 秒，进 identity。
- 写编号：最多 3 次尝试（首次 + 2 次重试）；每次新开端口、写 setcode、8 秒超时；成功才进 done；失败显示“固件已烧录，编号未确认”，提供重试写编号/重新烧录，绝不请求二维码。
- done：api.device(code)，404 则 api.createDevice({ code, name: "花盆 " + code, location: "" })；后端重复编号实际返回 400「设备编号已存在」，捕获 ApiError.status===400 后重读，不当作失败；其他错误提示“设备档案未创建，首次上报会自动创建”但不阻断二维码；然后 api.deviceQr(code) 显示 PNG、编号、AP 热点名。
- Ruling: 设计 9.2 写 409，但 backend/app/api/endpoints/devices.py:1101-1102 对重复编号返回 400「设备编号已存在」；实现按 400 处理。
- 打印贴纸：必须在点击事件同步 window.open("", "_blank") 占位，再 await api.qrSheet([code])；拿到 Blob 后 URL.createObjectURL 并写 popup.location.href；popup 被拦截时提示改用“下载 HTML”。不要在 await 之后才 window.open，浏览器会拦截。URL 延迟 60 秒 revoke。
- 烧录/写号期间挂 beforeunload；禁止重复点击；错误只显示摘要。
- 从 ?code= 预填编号（useSearchParams）。

router.tsx：import DeviceFlash；在 devices/:code 之前加 { path: "devices/flash", element: <DeviceFlash /> }。

- [ ] **Step 4: 跑测试、类型检查、构建**

Run: cd web && npm run test
Expected: protocol 测试通过（82 passed / 1 个既有失败 web/src/admin/data/api.test.ts:190，不得新增失败）。

Run: cd web && npm run typecheck
Expected: 新增文件 0 错误。

Run: cd web && npm run build
Expected: 成功，dist/admin 产出。无硬件时不得声称烧录验证。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add web/src/admin/views/DeviceFlash.tsx web/src/admin/flash/serial.ts web/src/admin/flash/identity.ts web/src/admin/flash/protocol.ts web/src/admin/flash/protocol.test.ts web/src/admin/router.tsx
git commit -m "feat(admin): add Web Serial firmware flashing page"

---

## Task 7: 二维码弹窗与设备页入口

**Files:**
- Create: web/src/admin/components/DeviceQrModal.tsx
- Create: web/src/admin/components/QrSheetModal.tsx
- Modify: web/src/admin/views/Devices.tsx
- Modify: web/src/admin/views/DeviceDetail.tsx

**Interfaces:**
- Consumes: api.deviceQr、api.qrSheet、parseCodesInput、Modal。
- Produces:
  - DeviceQrModal({ open, code, plantName?, onClose })
  - QrSheetModal({ open, onClose, initialCodes? })
  - 设备列表“烧录固件”“二维码贴纸”；设备详情“二维码”“重新烧录”。

- [ ] **Step 1: 先写可检查的交互契约**

本任务没有 jsdom 配置，不新增组件测试；把可测逻辑继续放在 Task 5 的 format.ts。先在 Devices.tsx / DeviceDetail.tsx 写出会失败的引用（组件不存在），运行类型检查确认失败：

Run: cd web && npm run typecheck
Expected: FAIL，找不到 DeviceQrModal/QrSheetModal。

- [ ] **Step 2: 实现弹窗**

DeviceQrModal：
- props 如上；code 为空时不发请求，显示“设备编号不可用”；open 且 code 非空时递增 requestIdRef，清空 payload/error，调 api.deviceQr(code)。
- then/catch 用 mountedRef 与 requestId 守卫，旧请求不能覆盖新编号。
- 显示 img src=png_data_uri、编号、plant_name 或“空花盆”；加载中转圈；失败显示“二维码加载失败，请重试”和重试按钮。
- 打印贴纸调 api.qrSheet([code])，Blob URL 打开新窗口，延迟 60 秒再 revoke（避免新窗口尚未加载就被回收）。
- 关闭时递增 requestId 并清状态。

QrSheetModal：
- textarea 每行/逗号/空格输入；onChange 用 parseCodesInput；实时显示数量；超过 50 截断并提示“一次最多生成 50 张二维码”。
- 生成并打印：api.qrSheet(codes) -> Blob -> URL.createObjectURL -> window.open；弹窗被拦截时显示当前页下载链接。
- 空列表禁用按钮。

- [ ] **Step 3: 接入入口**

Devices.tsx：
- import Link 与两个 Modal。
- 页头 actions 在“刷新读数”和“接入设备”之间加 Link className="btn btn--ghost" to="/devices/flash"（文案“烧录固件”，图标 cpu）。
- 加按钮“二维码贴纸”打开 QrSheetModal；状态 sheetOpen。
- 在页面根部渲染 QrSheetModal。

DeviceDetail.tsx：
- 页头 actions 加“二维码”按钮（打开 DeviceQrModal，code=device.code）和 Link “重新烧录” to={"/devices/flash?code=" + encodeURIComponent(device.code)}。
- 在页面根部渲染 DeviceQrModal。
- 不改变现有编辑/导出/刷新逻辑。

- [ ] **Step 4: 类型检查、测试、构建**

Run: cd web && npm run typecheck
Expected: 新增文件 0 错误。

Run: cd web && npm run test
Expected: 既有与新增纯函数测试全部通过。

Run: cd web && npm run build
Expected: 成功。

- [ ] **Step 5: 提交（仅当用户授权 git）**

git add web/src/admin/components/DeviceQrModal.tsx web/src/admin/components/QrSheetModal.tsx web/src/admin/views/Devices.tsx web/src/admin/views/DeviceDetail.tsx
git commit -m "feat(admin): add QR modals and device entry points"

---

## Task 8: 端到端验证、部署说明与收尾

**Files:**
- Create: docs/管理后台固件烧录与二维码.md
- Create: backend/firmware_images/README.md
- Modify: docs/superpowers/specs/2026-11-30-admin-firmware-flashing-qr-design.md（状态改为已批准）

**Interfaces:**
- Consumes: 前七个 Task 的全部产物。
- Produces: 可复现的构建/打包/验证命令；操作员 runbook；未验证项清单。

- [ ] **Step 1: 确认设计状态**

检查 docs/superpowers/specs/2026-11-30-admin-firmware-flashing-qr-design.md 第 4 行；若仍为“状态：待评审”，改为“状态：已批准”。

- [ ] **Step 2: 写操作员文档**

docs/管理后台固件烧录与二维码.md 至少包含：
- 前置条件：Chrome/Edge 桌面版、后端本机、http://localhost:8000/admin/#/devices/flash、USB 数据线、CH340/CP210x 驱动。
- 构建与安装：cd web && npm run build；复制 dist/admin 到 backend/admin_ui/admin；cd firmware && pio run；python3 firmware/tools/package_firmware.py --version 0.6.0 --install。
- 首次烧录七步：选固件、输编号、检查、选串口、烧录、写号、二维码。
- 重烧已绑定设备：绑定保留，本地 WiFi 清空，App 重新配网。
- 只打印二维码：设备详情/设备列表。
- 故障排查：非 localhost、Safari/Firefox、串口被占用、板子未进下载模式、编号未确认、manifest 503。
- 明确写出“未做真实硬件验证”的边界。

backend/firmware_images/README.md 说明：该目录只放部署时生成的 bin 与 manifest，不提交 bin；缺失时后台显示暂无固件。

- [ ] **Step 3: 全量自动化验证**

Run: cd backend && python3 -m pytest tests/test_admin_firmware.py tests/test_admin_qr.py -v
Expected: 全部通过。

Run: cd backend && python3 -m pytest
Expected: 新增 0 失败；既有 recognition 相关失败单独记录，不算本分支回归。

Run: cd web && npm run test
Expected: 全部通过。

Run: cd web && npm run typecheck
Expected: 新增文件 0 错误；记录既有错误数。

Run: cd web && npm run build
Expected: 成功。

Run: cd firmware && PLATFORMIO_CORE_DIR=/tmp/fg-pio-core pio run
Expected: SUCCESS，记录 RAM/Flash。

Run: python3 firmware/tools/package_firmware.py --version 0.6.0 --install
Expected: backend/firmware_images/firmware-0.6.0.bin 与 manifest 存在；sha256 可用 sha256sum 复算一致。

- [ ] **Step 4: API 级冒烟**

在后端启动的前提下，用 admin 登录 token 依次验证：
- GET /api/admin/firmware 返回 0.6.0 条目。
- GET /api/admin/firmware/0.6.0/download 返回非空二进制，X-Firmware-Sha256 与 manifest 一致。
- GET /api/admin/devices/FG-ESP32-001/qr 返回 payload 与 png_data_uri。
- POST /api/admin/qr-sheet {"codes":["FG-ESP32-001","FG-ESP32-002"]} 返回 HTML，包含两张贴纸。
- 普通用户 token 调以上接口返回 403。

若后端未启动，用 backend/tests 中的 TestClient 覆盖，不把未执行写成通过。

- [ ] **Step 5: 手工验收清单（无硬件时只记录，不勾选）**

- [ ] 空白 ESP32-S3：烧录 → 写号 → 二维码 → App 扫码认领 → 配网 → 首条读数。
- [ ] 两块板连续烧录编号不同，二维码分别指向各自编号。
- [ ] 非法编号前端阻断，直接调后端也 400。
- [ ] 烧录中断/写号超时：不显示二维码；重试可恢复。
- [ ] 已绑定设备重烧：绑定保留，App 重新配网后数据回原设备。
- [ ] 局域网 IP 打开：烧录页阻断，二维码仍可生成。
- [ ] A4 打印：尺寸、边距、二维码可扫。

- [ ] **Step 6: 提交（仅当用户授权 git）**

git add docs/管理后台固件烧录与二维码.md backend/firmware_images/README.md docs/superpowers/specs/2026-11-30-admin-firmware-flashing-qr-design.md
git commit -m "docs: add firmware flashing and QR runbook"

---

## 执行交接

计划完成后先请用户 review。执行方式二选一：
- subagent-driven-development：适合本计划 8 个任务跨固件/后端/前端，边界清晰，可并行审查。
- executing-plans：适合单人顺序执行、希望每步都在当前会话可见。

用户未授权 git 时，所有 Task 的 Step 5 跳过，最终报告列出未提交文件与所有验证命令的真实输出。
