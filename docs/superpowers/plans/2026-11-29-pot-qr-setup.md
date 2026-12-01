# 花盆二维码配网与植物样式闭环实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 让用户扫花盆二维码即可认领设备、在 App 内完成 ESP32 配网、录入花盆与植物信息，并让首页用六类矢量插画展示该植物；每个花盆都能再次出示二维码，且可打印 A4 贴纸。

**Architecture:** 后端继续以 Device 作为花盆身份，新增 plant_style，并用 device_code 把花园里的 UserPlant 关联到设备；二维码是带 HMAC 的设备身份码，不是 WiFi 配置。固件新增 SoftAP + 局域网 HTTP 配网模块，把 WiFi 配置保存到 NVS；App 新增扫码页与三步配网页，扫码后先 claim，再配网、填信息、选样式或拍照识别，最后一次性写入 Device 与 UserPlant。首页插画优先读 plant_style，旧数据按名称关键词兜底。

**Tech Stack:** FastAPI + SQLAlchemy + PostgreSQL + pytest；Expo 58 / React Native 0.88 / TypeScript / react-native-svg / expo-camera / react-native-qrcode-svg；ESP32-S3 Arduino + PlatformIO + WebServer + Preferences；Python qrcode[pil] 生成贴纸。

**Spec:** **docs/superpowers/specs/2026-11-29-pot-qr-setup-design.md**

## Global Constraints

- 后端不引入 Alembic；新库走 Base.metadata.create_all，旧库在 **backend/app/main.py** 的启动迁移里补列。
- Device.plant_style 只允许六个值：fig、pothos、snake、succulent、flower、fern；空值表示老数据或空盆。
- UserPlant.device_code 可为 NULL；同一设备最多关联一条 UserPlant，唯一索引名固定为 ix_user_plants_device_code。
- 设备编号规范化：strip + upper；正则 ^[A-Z0-9][A-Z0-9_-]{2,63}$。
- 二维码格式固定为 FG1:<DEVICE_CODE>:<SIG>；SIG = HMAC-SHA256(SECRET_KEY, "FG1:<DEVICE_CODE>").hexdigest()[:8]；App 不持有密钥，只校验格式。
- 配网 AP SSID 为 DEVICE_CODE（WiFi SSID 上限 32；编号超过 32 时固件与 App 都取前 32 个字符；现有编号已带 FG- 前缀，禁止再叠加成 FG-FG-...），开放热点，地址 192.168.4.1/255.255.255.0，WebServer 端口 80；NVS namespace 为 fg_wifi，键为 ssid、pass、host、port、force_ap。
- 设备离线时允许先保存花盆信息；保存接口不得因为 last_seen 为空而拒绝。
- 删除设备关联植物时同时解绑设备；解绑不得删除 UserPlant、SensorReading、提醒、日记或生长记录。
- App 不新增状态管理库；相机用 expo-camera，二维码展示用 react-native-qrcode-svg。
- App 纯函数测试用 Node 24 的 node --test --experimental-strip-types，不引入 Jest；测试文件放 **APP/tests/**。
- 固件不引入 ArduinoJson 或 WiFiManager；配网表单用 application/x-www-form-urlencoded。
- 首页不得把名称为“花盆 FG-...”的预建档设备画成植物；没有 plant_name 且没有 plant_style 时必须显示空盆。
- 所有用户可见错误使用中文，且可继续操作：扫码失败可重扫/手输，验签失败可仅用编号继续，配网超时可稍后配网。
- 每个 Task 只提交本 Task 列出的文件；仓库里有用户未提交改动，禁止 git add -A 或 git add .。

## Review Focus

1. **伪造或损坏的二维码、手输编号**：不能崩溃、不能绑定他人花盆、不能把任意字符串当设备号；错误后用户仍能重扫或手输。由 Task 1 的解析/验签测试、Task 3 的 400/403 测试、Task 8 的 App 解析测试覆盖。
2. **设备不在线、热点连不上、后端不可达**：App 不能把“没上线”当成功，不能无限转圈；超时、返回、稍后配网三个出口必须存在。由 Task 11 的超时/离线手工验证和 Task 14 的端到端步骤覆盖。
3. **预建档空花盆、旧设备无 plant_style、非法 style**：不能画出错误植物，不能抛异常；空盆点击应进入补全流程。由 Task 8 的 potViewFromDevice/normalizeStyle 测试和 Task 9 的渲染检查覆盖。
4. **删除植物/解绑/并发认领**：删除植物不能留下仍绑定账号的设备，解绑不能删历史读数；同一设备被两个账号先后 claim 时只能一个成功。由 Task 3 的他人 403 测试、Task 4 的解绑保留读数测试覆盖。
5. **贴纸与密钥轮换**：贴纸二维码必须与后端 build_qr_payload 完全一致；更换 SECRET_KEY 后旧贴纸必须明确验签失败，不能静默绑定。由 Task 1 的确定性签名测试、Task 5 的 payload 一致性测试覆盖。

---

## File Structure

后端：

- Create **backend/app/core/device_qr.py**：编号规范化、HMAC 签名、payload 构造/解析、验签。
- Create **backend/tests/test_device_qr.py**：签名与解析纯函数测试。
- Create **backend/tests/test_device_schema.py**：模型列与 Pydantic 约束测试。
- Create **backend/tests/test_device_claim.py**：claim/get/qr/pot/unbind/list 的 API 测试与清理 fixture。
- Create **backend/scripts/__init__.py**：让 python -m scripts.generate_qr_sheet 可用。
- Create **backend/scripts/generate_qr_sheet.py**：A4 三列二维码贴纸 HTML。
- Create **backend/tests/test_qr_sheet.py**：贴纸 HTML 内容测试。
- Modify **backend/app/models/device.py**：Device 增加 plant_style。
- Modify **backend/app/models/plant.py**：UserPlant 增加 device_code。
- Modify **backend/app/schemas/device.py**：PlantStyle、claim/pot/qr 响应模型、DeviceResponse 新字段。
- Modify **backend/app/schemas/plant.py**：UserPlantResponse 增加 device_code。
- Modify **backend/app/main.py**：启动补列与唯一索引。
- Modify **backend/app/api/endpoints/devices.py**：claim、GET 单设备、qr、pot、unbind，并给列表补字段。
- Modify **backend/requirements.txt**：qrcode[pil]>=7.4。
- Modify **docs/superpowers/specs/2026-11-29-pot-qr-setup-design.md:4**：状态改为“已批准”。

App：

- Create **APP/src/utils/deviceQr.ts**：二维码格式解析与构造。
- Create **APP/src/utils/potStyle.ts**：六类样式、normalizeStyle、kindFor。
- Create **APP/src/utils/potView.ts**：Device 到 PotView 的纯函数映射。
- Create **APP/src/utils/provision.ts**：从 API_BASE_URL 解析配网目标 host/port。
- Create **APP/src/components/DeviceQrModal.tsx**：花园里的二维码出示弹窗。
- Create **APP/src/screens/PotScanScreen.tsx**：相机扫码/手输/claim。
- Create **APP/src/screens/PotSetupScreen.tsx**：配网、花盆信息、植物、完成四步。
- Create **APP/tests/deviceQr.test.ts**、**APP/tests/potStyle.test.ts**、**APP/tests/potView.test.ts**、**APP/tests/provision.test.ts**。
- Modify **APP/src/components/PotArt.tsx**：六类插画 + empty。
- Modify **APP/src/components/PotCard.tsx**：接入 potStyle/potView，保留原有导出。
- Modify **APP/src/components/PotAddGuide.tsx**：主按钮扫码、次按钮去花园。
- Modify **APP/src/screens/IdentifyScreen.tsx**：补登录 props、空盆跳 PotSetup、扫码入口。
- Modify **APP/src/screens/GardenScreen.tsx**：添加方式选择、二维码角标/弹窗、删除时解绑。
- Modify **APP/src/navigation/AppNavigator.tsx**：注册 PotScan/PotSetup，给 Identify 传登录 props。
- Modify **APP/src/services/deviceService.ts**：claim/get/qr/pot/unbind 与 Device 新字段。
- Modify **APP/src/services/plantService.ts**：UserPlant 增加 device_code。
- Modify **APP/package.json**、**APP/package-lock.json**：expo-camera、react-native-qrcode-svg、test 脚本。
- Modify **APP/app.json**：expo-camera 插件、NSLocalNetworkUsageDescription、ATS 本地网络。
- Modify **APP/android/app/src/main/AndroidManifest.xml**：application 加 usesCleartextTraffic。

固件：

- Create **firmware/include/wifi_provision.h**：配网模块公开接口。
- Create **firmware/src/wifi_provision.cpp**：NVS 读写、SoftAP、HTTP 配网服务、状态灯。
- Modify **firmware/src/main.cpp**：版本 0.5.0、启动状态机、BOOT 长按、使用 NVS 配置上报。

---

### Task 1: 二维码签名与解析

**Files:**
- Create: **backend/app/core/device_qr.py**
- Create: **backend/tests/test_device_qr.py**
- Modify: **docs/superpowers/specs/2026-11-29-pot-qr-setup-design.md:4**

**Interfaces:**
- Consumes: **backend/app/core/config.py** 的 settings.SECRET_KEY。
- Produces:
  - normalize_device_code(raw: str | None) -> str
  - is_valid_device_code(code: str) -> bool
  - sign_device_code(code: str) -> str
  - build_qr_payload(code: str) -> str
  - verify_device_signature(code: str, sig: str | None) -> bool
  - parse_qr_payload(raw: str | None) -> tuple[str, str | None] | None

- [ ] **Step 1: 写失败测试**

创建 **backend/tests/test_device_qr.py**：

~~~python
import hashlib
import hmac
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings
from app.core.device_qr import (
    build_qr_payload,
    is_valid_device_code,
    normalize_device_code,
    parse_qr_payload,
    sign_device_code,
    verify_device_signature,
)


def expected_sig(code: str) -> str:
    msg = f"FG1:{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()[:8]


def test_normalize_and_validate_code():
    assert normalize_device_code("  fg-esp32-001 ") == "FG-ESP32-001"
    assert is_valid_device_code("FG-ESP32-001") is True
    assert is_valid_device_code("FG") is False
    assert is_valid_device_code("FG ESP32") is False


def test_payload_is_deterministic_and_verifiable():
    payload = build_qr_payload("fg-esp32-001")
    assert payload == f"FG1:FG-ESP32-001:{expected_sig('FG-ESP32-001')}"
    assert verify_device_signature("FG-ESP32-001", payload.rsplit(":", 1)[1]) is True
    assert verify_device_signature("FG-ESP32-001", "deadbeef") is False


def test_parse_payload_and_manual_code():
    payload = build_qr_payload("FG-ESP32-001")
    assert parse_qr_payload(payload) == ("FG-ESP32-001", payload.rsplit(":", 1)[1])
    assert parse_qr_payload(" fg-esp32-001 ") == ("FG-ESP32-001", None)
    assert parse_qr_payload("FG1:FG-ESP32-001:nothex!") is None
    assert parse_qr_payload("") is None


def test_invalid_code_cannot_be_signed():
    with pytest.raises(ValueError):
        build_qr_payload("bad code")
~~~

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && pytest tests/test_device_qr.py -v
Expected: FAIL，ImportError: cannot import name 'build_qr_payload'。

- [ ] **Step 3: 实现 device_qr.py**

用 re 编译 DEVICE_CODE_PATTERN 与 SIG_PATTERN，定义 QR_PREFIX = "FG1"、SIG_LENGTH = 8。sign_device_code 必须用 hmac.new(settings.SECRET_KEY.encode(), f"FG1:{code}".encode(), hashlib.sha256).hexdigest()[:8]。verify_device_signature 先规范化 code，把 sig 去空格转小写，再用 hmac.compare_digest。parse_qr_payload 只接受三段式 FG1:code:sig 或纯编号；前者校验 code 与 8 位十六进制 sig，后者只返回 (code, None)；其他情况返回 None。build_qr_payload 遇到非法编号抛 ValueError。

- [ ] **Step 4: 运行测试确认通过**

Run: cd backend && pytest tests/test_device_qr.py -v
Expected: 4 passed。

- [ ] **Step 5: 同步设计文档**

确认 **docs/superpowers/specs/2026-11-29-pot-qr-setup-design.md:4** 的状态为“已批准”；把设计文档 5.4 的 AP SSID 从 FG-<code> 改为 DEVICE_CODE，并注明现有编号已带 FG- 前缀，避免出现 FG-FG-ESP32-001。

- [ ] **Step 6: 提交**

~~~bash
git add backend/app/core/device_qr.py backend/tests/test_device_qr.py docs/superpowers/specs/2026-11-29-pot-qr-setup-design.md
git commit -m "feat(backend): add signed device QR payload helpers"
~~~

---

### Task 2: 数据模型、Schema 与启动迁移

**Files:**
- Modify: **backend/app/models/device.py:24-61**
- Modify: **backend/app/models/plant.py:35-57**
- Modify: **backend/app/schemas/device.py:1-79**
- Modify: **backend/app/schemas/plant.py:45-51**
- Modify: **backend/app/main.py:71-109**
- Create: **backend/tests/test_device_schema.py**

**Interfaces:**
- Consumes: Task 1 的 PlantStyle 值约定。
- Produces:
  - Device.plant_style: str | None
  - UserPlant.device_code: str | None
  - PlantStyle = Literal["fig", "pothos", "snake", "succulent", "flower", "fern"]
  - DeviceClaimRequest(code: str, sig: str | None = None)
  - PotSetupRequest(name: str | None, location: str | None, plant_name: str = "", plant_style: PlantStyle | None = None, image_url: str | None = None)
  - DeviceQrResponse(code, payload, plant_name, plant_style)
  - DeviceClaimResponse(device: DeviceResponse, claimed: bool)
  - DevicePotResponse(device: DeviceResponse, plant: UserPlantResponse | None)
  - DeviceResponse 增加 plant_style、online、has_plant
  - UserPlantResponse 增加 device_code

- [ ] **Step 1: 写失败测试**

创建 **backend/tests/test_device_schema.py**：

~~~python
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models.device import Device
from app.models.plant import UserPlant
from app.schemas.device import DeviceResponse, PotSetupRequest


def test_new_columns_exist():
    assert "plant_style" in Device.__table__.columns
    assert "device_code" in UserPlant.__table__.columns


def test_device_response_has_new_defaults():
    response = DeviceResponse(
        code="FG-ESP32-001",
        name="花盆 FG-ESP32-001",
        plant_name="",
        location="",
        firmware="",
        ip_address="",
    )
    assert response.plant_style is None
    assert response.online is False
    assert response.has_plant is False


def test_pot_setup_rejects_unknown_style():
    with pytest.raises(ValidationError):
        PotSetupRequest(plant_style="bonsai")
~~~

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && pytest tests/test_device_schema.py -v
Expected: FAIL，Device 没有 plant_style 或 DeviceResponse 不接受新字段。

- [ ] **Step 3: 修改模型**

Device 在 **backend/app/models/device.py** 的 user_id 之后增加：

~~~python
plant_style = Column(String(16), nullable=True)
~~~

UserPlant 在 **backend/app/models/plant.py** 的 plant_id 之后增加：

~~~python
device_code = Column(String(64), unique=True, index=True, nullable=True)
~~~

- [ ] **Step 4: 修改 Schema**

在 **backend/app/schemas/device.py** 顶部从 typing 导入 Literal，并新增：

~~~python
PlantStyle = Literal["fig", "pothos", "snake", "succulent", "flower", "fern"]

class DeviceClaimRequest(BaseModel):
    code: str = Field(..., max_length=64)
    sig: Optional[str] = Field(None, max_length=16)

class PotSetupRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=64)
    location: Optional[str] = Field(None, max_length=64)
    plant_name: str = Field("", max_length=100)
    plant_style: Optional[PlantStyle] = None
    image_url: Optional[str] = Field(None, max_length=255)

class DeviceQrResponse(BaseModel):
    code: str
    payload: str
    plant_name: Optional[str] = None
    plant_style: Optional[PlantStyle] = None
~~~

DeviceResponse 增加 plant_style: Optional[PlantStyle] = None、online: bool = False、has_plant: bool = False。**backend/app/schemas/device.py** 需要 from app.schemas.plant import UserPlantResponse。UserPlantResponse 增加 device_code: Optional[str] = None。

DeviceResponse 定义之后追加（直接引用类型，不要用字符串前向引用）：

~~~python
class DeviceClaimResponse(BaseModel):
    device: DeviceResponse
    claimed: bool

class DevicePotResponse(BaseModel):
    device: DeviceResponse
    plant: Optional[UserPlantResponse] = None
~~~

- [ ] **Step 5: 修改启动迁移**

在 **backend/app/main.py** 的 _DEVICE_COLUMNS 中加入 ("plant_style", "VARCHAR(16)")。在设备补列之后新增独立 try 块执行：

~~~python
try:
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE user_plants ADD COLUMN IF NOT EXISTS device_code VARCHAR(64)"))
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_user_plants_device_code ON user_plants (device_code)"))
    logger.info("user_plants 表 device_code 列与唯一索引已就绪")
except Exception as e:
    logger.warning(f"user_plants 表迁移失败（新库首次 create_all 后列已存在）: {e}")
~~~

异常只记录 warning，不阻止启动。

- [ ] **Step 6: 运行测试与导入检查**

Run: cd backend && pytest tests/test_device_schema.py -v
Expected: 3 passed。

Run: cd backend && python -c "from app.main import app; print('ok')"
Expected: 输出 ok，且数据库实际出现 device_code/plant_style 列。

- [ ] **Step 7: 提交**

~~~bash
git add backend/app/models/device.py backend/app/models/plant.py backend/app/schemas/device.py backend/app/schemas/plant.py backend/app/main.py backend/tests/test_device_schema.py
git commit -m "feat(backend): add pot style and device link columns"
~~~

---

### Task 3: claim、单设备查询与二维码接口

**Files:**
- Modify: **backend/app/api/endpoints/devices.py:1-260**
- Create: **backend/tests/test_device_claim.py**

**Interfaces:**
- Consumes: Task 1 的 normalize_device_code、is_valid_device_code、verify_device_signature、build_qr_payload；Task 2 的模型与 Schema。
- Produces:
  - POST /api/devices/claim -> DeviceClaimResponse
  - GET /api/devices/{code} -> DeviceResponse
  - GET /api/devices/{code}/qr -> DeviceQrResponse
  - 内部函数 _is_online(device: Device) -> bool
  - 内部函数 _has_plant(device: Device) -> bool
  - 内部函数 _device_response(db: Session, device: Device) -> DeviceResponse

- [ ] **Step 1: 写失败测试**

创建 **backend/tests/test_device_claim.py**，包含 fixture 与以下断言：

~~~python
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.core.database import SessionLocal
from app.core.device_qr import build_qr_payload
from app.core.security import create_access_token
from app.models.device import Device, SensorReading
from app.models.plant import UserPlant
from app.models.user import User

client = TestClient(app)


@pytest.fixture()
def ctx():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8].upper()
    code = f"FG-TEST-{suffix}"
    u1 = User(username=f"qr_u1_{suffix}", email=f"qr_u1_{suffix}@test.local", password_hash="x")
    u2 = User(username=f"qr_u2_{suffix}", email=f"qr_u2_{suffix}@test.local", password_hash="x")
    db.add_all([u1, u2])
    db.commit()
    db.refresh(u1)
    db.refresh(u2)
    data = SimpleNamespace(
        db=db, code=code, u1=u1, u2=u2,
        t1=create_access_token({"sub": u1.username}),
        t2=create_access_token({"sub": u2.username}),
    )
    yield data
    db.rollback()
    db.query(UserPlant).filter(UserPlant.user_id.in_([u1.id, u2.id])).delete(synchronize_session=False)
    db.query(SensorReading).filter(SensorReading.device_code == code).delete()
    db.query(Device).filter(Device.code == code).delete()
    db.query(User).filter(User.id.in_([u1.id, u2.id])).delete()
    db.commit()
    db.close()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_claim_creates_unbound_pot(ctx):
    response = client.post("/api/devices/claim", json={"code": ctx.code.lower()}, headers=auth(ctx.t1))
    assert response.status_code == 200
    body = response.json()
    assert body["claimed"] is True
    assert body["device"]["code"] == ctx.code
    assert body["device"]["name"] == f"花盆 {ctx.code}"
    assert body["device"]["last_seen"] is None
    assert body["device"]["online"] is False
    assert body["device"]["has_plant"] is False


def test_claim_is_idempotent(ctx):
    first = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    second = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    assert first.status_code == 200 and second.status_code == 200
    assert second.json()["claimed"] is False
    assert ctx.db.query(Device).filter(Device.code == ctx.code).count() == 1


def test_claim_rejects_other_user_and_bad_signature(ctx):
    assert client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1)).status_code == 200
    other = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t2))
    assert other.status_code == 403
    assert "其他账号" in other.json()["detail"]

    bad = client.post("/api/devices/claim", json={"code": ctx.code, "sig": "deadbeef"}, headers=auth(ctx.t1))
    assert bad.status_code == 400


def test_claim_accepts_manual_code_and_get_hides_other_user(ctx):
    manual = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    assert manual.status_code == 200

    own = client.get(f"/api/devices/{ctx.code}", headers=auth(ctx.t1))
    assert own.status_code == 200 and own.json()["code"] == ctx.code

    other = client.get(f"/api/devices/{ctx.code}", headers=auth(ctx.t2))
    assert other.status_code == 403

    missing = client.get("/api/devices/FG-NOT-EXIST", headers=auth(ctx.t1))
    assert missing.status_code == 404


def test_qr_payload_matches_builder(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    response = client.get(f"/api/devices/{ctx.code}/qr", headers=auth(ctx.t1))
    assert response.status_code == 200
    assert response.json()["payload"] == build_qr_payload(ctx.code)
~~~

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && pytest tests/test_device_claim.py -v
Expected: FAIL，/api/devices/claim 返回 404 或 422。

- [ ] **Step 3: 实现内部辅助函数与 claim**

在 **backend/app/api/endpoints/devices.py** 顶部导入 Task 1 的四个函数，以及 Task 2 的新 Schema。_is_online 使用 ONLINE_WINDOW_SECONDS=60 和 datetime.utcnow()；last_seen 为空返回 False。_has_plant 返回 bool((device.plant_name or "").strip()) or bool(device.plant_style)。_device_response 查询最新 SensorReading，按现有列表逻辑构造 DeviceResponse，并填 online、plant_style、has_plant。

claim 必须放在 GET /{code} 之前：

~~~python
@router.post("/claim", response_model=DeviceClaimResponse)
def claim_device(payload: DeviceClaimRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
~~~

逻辑顺序：规范化 code → 正则校验，失败 400“设备编号格式不正确” → 若 payload.sig 非空则 verify_device_signature，失败 400“二维码校验失败，请手动输入设备编号” → 查询 Device。不存在则 new Device(code=code, name=f"花盆 {code}", plant_name="", plant_style=None, user_id=current_user.id, created_at=datetime.utcnow())，add + flush 后强制 device.last_seen = None 再 commit，claimed=True。已存在且 user_id 为空则绑定并 claimed=True；已是本人则 claimed=False；是他人则 403“该花盆已绑定到其他账号”。创建时捕获 IntegrityError，rollback 后重查并按上述规则处理。返回 DeviceClaimResponse(device=_device_response(db, device), claimed=claimed)。

- [ ] **Step 4: 运行 claim 测试**

Run: cd backend && pytest tests/test_device_claim.py -k "claim_creates or claim_is_idempotent or claim_rejects" -v
Expected: 3 passed。

- [ ] **Step 5: 添加 GET 单设备与 QR 路由**

GET /{code} 和 GET /{code}/qr 都必须放在 GET /mobile 之后，且用 get_current_user。设备不存在 404“设备不存在”；device.user_id != current_user.id 时 403“无权查看该花盆”。qr 返回 build_qr_payload(device.code)、device.plant_name 或 None、device.plant_style。

- [ ] **Step 6: 运行全部新测试**

Run: cd backend && pytest tests/test_device_qr.py tests/test_device_schema.py tests/test_device_claim.py -v
Expected: 12 passed。

- [ ] **Step 7: 提交**

~~~bash
git add backend/app/api/endpoints/devices.py backend/tests/test_device_claim.py
git commit -m "feat(backend): add device claim, detail and QR endpoints"
~~~

---

### Task 4: 花盆保存、解绑与列表字段

**Files:**
- Modify: **backend/app/api/endpoints/devices.py**（Task 3 之后）
- Modify: **backend/tests/test_device_claim.py**

**Interfaces:**
- Consumes: Task 3 的 _device_response、_has_plant；Task 2 的 PotSetupRequest、DevicePotResponse。
- Produces:
  - POST /api/devices/{code}/pot -> DevicePotResponse
  - DELETE /api/devices/{code}/bind -> {"ok": true}
  - GET /api/devices 每项包含 online/plant_style/has_plant

- [ ] **Step 1: 追加失败测试**

在 **backend/tests/test_device_claim.py** 追加：

~~~python
def test_pot_creates_then_updates_single_user_plant(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    first = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台绿萝", "location": "阳台", "plant_name": "绿萝", "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    assert first.status_code == 200
    assert first.json()["device"]["plant_name"] == "绿萝"
    assert first.json()["device"]["plant_style"] == "pothos"
    assert first.json()["plant"]["device_code"] == ctx.code
    assert first.json()["plant"]["acquired_from"] == "device"

    second = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台龟背竹", "location": "客厅", "plant_name": "龟背竹", "plant_style": "fig"},
        headers=auth(ctx.t1),
    )
    assert second.status_code == 200
    plants = ctx.db.query(UserPlant).filter(UserPlant.device_code == ctx.code).all()
    assert len(plants) == 1 and plants[0].plant_name == "龟背竹"


def test_empty_plant_name_deletes_only_linked_plant(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台", "location": "阳台", "plant_name": "绿萝", "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    empty = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台", "location": "阳台", "plant_name": "", "plant_style": None},
        headers=auth(ctx.t1),
    )
    assert empty.status_code == 200
    assert empty.json()["plant"] is None
    assert empty.json()["device"]["has_plant"] is False
    assert ctx.db.query(UserPlant).filter(UserPlant.device_code == ctx.code).count() == 0


def test_unbind_keeps_plant_and_readings(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台", "location": "阳台", "plant_name": "绿萝", "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    client.post(f"/api/devices/{ctx.code}/readings", json={"soil_moisture": 42, "soil_temp": 21})
    response = client.delete(f"/api/devices/{ctx.code}/bind", headers=auth(ctx.t1))
    assert response.status_code == 200
    plant = ctx.db.query(UserPlant).filter(UserPlant.plant_name == "绿萝", UserPlant.user_id == ctx.u1.id).first()
    assert plant is not None and plant.device_code is None
    assert ctx.db.query(Device).filter(Device.code == ctx.code).first().user_id is None
    assert ctx.db.query(SensorReading).filter(SensorReading.device_code == ctx.code).count() == 1


def test_list_includes_new_fields(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    response = client.get("/api/devices", headers=auth(ctx.t1))
    item = next(d for d in response.json() if d["code"] == ctx.code)
    assert item["online"] is False
    assert item["has_plant"] is False
    assert item["plant_style"] is None
~~~

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && pytest tests/test_device_claim.py -k "pot or unbind or list" -v
Expected: FAIL，/pot 或 /bind 返回 405/404。

- [ ] **Step 3: 实现 POST /{code}/pot**

在 **backend/app/api/endpoints/devices.py** 顶部补 `from app.models.plant import UserPlant, Plant`（func 已由现有 import 提供）。先校验设备存在与归属（404/403）。name 不为 None 时更新 Device.name；location 不为 None 时更新 Device.location。plant_name 取 payload.plant_name.strip()；plant_style=payload.plant_style。

plant_name 为空：把 Device.plant_name 置空、plant_style 置 None，并删除本设备关联的 UserPlant（db.delete），commit 后返回 plant=None。

plant_name 非空：更新 Device.plant_name 与 plant_style；按 device_code == code 且 user_id == current_user.id 查询 UserPlant。没有则创建 UserPlant(user_id, plant_name, plant_type=None, nickname=Device.name, image_url, location, acquired_from="device", device_code=code)；有则更新 plant_name、nickname、location、acquired_from="device"，image_url 仅在 payload.image_url 非 None 时更新（避免二次保存清掉识别图），保留 id 与历史关联。用 func.lower(Plant.name) == plant_name.lower() 查基础植物，命中则写 plant_id，否则保持 None。commit 时若唯一冲突 IntegrityError，rollback 后重查一次再更新；仍失败则 409“该花盆已被其他植物占用”。返回 DevicePotResponse。

- [ ] **Step 4: 实现 DELETE /{code}/bind**

校验 404/403。把 UserPlant.device_code 置 None（只解除关联，不删记录）；Device.user_id=None、plant_name=""、plant_style=None、name 保留；commit。返回 {"ok": True}。不得删除 SensorReading。

- [ ] **Step 5: 更新列表接口**

list_devices 每台设备都填 online=_is_online(device)、plant_style=device.plant_style、has_plant=_has_plant(device)。保留“登录时本人 + 未绑定，未登录全部”的现有过滤。

- [ ] **Step 6: 运行测试**

Run: cd backend && pytest tests/test_device_claim.py -v
Expected: 9 passed。

- [ ] **Step 7: 提交**

~~~bash
git add backend/app/api/endpoints/devices.py backend/tests/test_device_claim.py
git commit -m "feat(backend): save pot details and unbind devices"
~~~

---

### Task 5: A4 二维码贴纸生成脚本

**Files:**
- Create: **backend/scripts/__init__.py**
- Create: **backend/scripts/generate_qr_sheet.py**
- Create: **backend/tests/test_qr_sheet.py**
- Modify: **backend/requirements.txt**

**Interfaces:**
- Consumes: Task 1 的 build_qr_payload。
- Produces:
  - render_sheet(cards: list[dict], title: str = "护花使者花盆二维码") -> str
  - main() 支持 --codes、--all、--out。

- [ ] **Step 1: 写失败测试**

创建 **backend/tests/test_qr_sheet.py**：

~~~python
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.generate_qr_sheet import render_sheet


def test_render_sheet_embeds_qr_and_code():
    html = render_sheet([{"code": "FG-ESP32-001", "name": "客厅绿萝"}])
    assert "data:image/png;base64," in html
    assert "FG-ESP32-001" in html
    assert "客厅绿萝" in html
    assert "cut-line" in html
~~~

- [ ] **Step 2: 运行测试确认失败**

Run: cd backend && pytest tests/test_qr_sheet.py -v
Expected: FAIL，ModuleNotFoundError: scripts.generate_qr_sheet。

- [ ] **Step 3: 实现脚本**

创建空的 **backend/scripts/__init__.py**。脚本从 app.core.device_qr 导入 build_qr_payload；用 qrcode.QRCode(box_size=10, border=2) 生成 PIL Image，保存到 BytesIO 后 base64 编码为 data:image/png;base64,...。

render_sheet 输出完整 HTML：@page size A4、margin 10mm；.sheet 为三列 grid，gap 4mm；.sticker 约 60mm × 80mm，border 1px dashed #bbb，类名包含 cut-line；每格包含二维码 img、设备编号、名称、底部文案“扫码添加花盆”。所有文本用 html.escape。

argparse：--codes nargs="+"；--all store_true；--out 默认 qr_sheet.html。--all 时从 app.core.database.SessionLocal 查询 Device.code 与 Device.name，按 code 排序；未指定 --codes 且未指定 --all 时 parser.error。生成后打印“已生成 N 个二维码：<out>”。

**backend/requirements.txt** 追加 qrcode[pil]>=7.4。

- [ ] **Step 4: 运行测试与真实生成**

Run: cd backend && pip install "qrcode[pil]>=7.4"
Expected: 安装成功。

Run: cd backend && pytest tests/test_qr_sheet.py -v
Expected: 1 passed。

Run: cd backend && python -m scripts.generate_qr_sheet --codes FG-ESP32-001 FG-ESP32-002 --out /tmp/fg_qr_sheet.html
Expected: 输出“已生成 2 个二维码”，文件存在且包含两个 data URI。

- [ ] **Step 5: 提交**

~~~bash
git add backend/scripts/__init__.py backend/scripts/generate_qr_sheet.py backend/tests/test_qr_sheet.py backend/requirements.txt
git commit -m "feat(backend): generate printable pot QR sheets"
~~~

---

### Task 6: 固件配网模块

**Files:**
- Create: **firmware/include/wifi_provision.h**
- Create: **firmware/src/wifi_provision.cpp**

**Interfaces:**
- Consumes: **firmware/include/wifi_config.h** 的 WIFI_SSID、WIFI_PASSWORD、SERVER_HOST、SERVER_PORT、DEVICE_CODE。
- Produces:
  - struct WifiConfig { String ssid; String password; String host; uint16_t port; bool provisioned; }
  - void provisionConfigLoad()
  - const WifiConfig &provisionConfig()
  - bool provisionConfigSave(const String &ssid, const String &password, const String &host, uint16_t port)
  - void provisionConfigClear()
  - bool provisionTakeForceFlag()
  - void provisionMarkForceAp()
  - bool provisioningBegin()
  - void provisioningLoop()
  - bool provisioningActive()

- [ ] **Step 1: 写头文件**

**firmware/include/wifi_provision.h** 使用 #pragma once，包含 Arduino.h，声明上述结构体与函数。注释说明：配网模式只由 setup/loop 调用，不读传感器。

- [ ] **Step 2: 实现 NVS 配置**

**firmware/src/wifi_provision.cpp** 包含 WiFi.h、WebServer.h、Preferences.h、wifi_config.h、board_pins.h 与头文件；状态灯使用 board_pins.h 的 PIN_BUILTIN_LED，不要另写引脚号。文件内 static WifiConfig g_config、static bool g_active、static WebServer server(80)、static unsigned long g_apStartedAt、g_pendingRestartAt。

provisionConfigLoad：先放编译期默认值 WIFI_SSID/WIFI_PASSWORD/SERVER_HOST/SERVER_PORT，provisioned = ssid.length() > 0；Preferences 以 fg_wifi 只读打开，若 isKey("ssid") 则覆盖四项并把 provisioned 设为 ssid 非空（空串也算存在，用于阻止回落到编译期默认值）；end。

provisionConfigSave：校验由 HTTP handler 做；Preferences 以 fg_wifi 可写打开，putString ssid/pass/host、putUShort port、putBool force_ap false；成功后更新 g_config 并返回 true；begin 失败返回 false。

provisionConfigClear：先 putBool("force_ap", true)，再 putString("ssid", "")、remove pass/host/port，end；把 g_config 置空并把 provisioned 设为 false。ssid 必须写成空串而不是 remove，否则下次启动会回落到编译期默认 WiFi；顺序不能反。

provisionTakeForceFlag：读取 force_ap，若为 true 立即写回 false，返回读取值。provisionMarkForceAp：只写 force_ap=true。

- [ ] **Step 3: 实现 SoftAP 与 HTTP**

provisioningBegin：pinMode(PIN_BUILTIN_LED, OUTPUT)、digitalWrite(PIN_BUILTIN_LED, LOW)、WiFi.disconnect(true)、delay(100)、WiFi.mode(WIFI_AP)；softAPConfig(IPAddress(192,168,4,1), IPAddress(192,168,4,1), IPAddress(255,255,255,0))；SSID 为 String(DEVICE_CODE)，长度超过 32 时截断；WiFi.softAP(ssid.c_str())，开放无密码。失败返回 false。

注册：GET /api/ping、POST /api/provision、OPTIONS /api/provision、GET /、onNotFound。所有响应先 server.sendHeader("Access-Control-Allow-Origin", "*")。

/api/ping 返回 {"device":"<DEVICE_CODE>","firmware":"0.5.0","provisioned":<g_config.provisioned>}。POST /api/provision 读取 server.arg("ssid"/"password"/"host"/"port")：ssid trim 后非空且 ≤32，password ≤63，host trim 后非空，port 转 int 后 1..65535；失败 400，body 为 {"ok":false,"error":"..."}。成功调用 provisionConfigSave，失败 500；成功 200 {"ok":true}，然后 g_pendingRestartAt = millis() + 800，并打印 [provision] saved, restarting。GET / 返回极简 HTML“请使用护花使者 App 配网”和 DEVICE_CODE，不提供表单。

- [ ] **Step 4: 实现循环与状态灯**

provisioningLoop：先 server.handleClient()；若 g_pendingRestartAt 非 0 且 millis() 已到，Serial.flush()、delay(100)、ESP.restart()；若未保存且 millis()-g_apStartedAt > 600000，打印超时并 ESP.restart()；LED 按 100ms 亮、100ms 灭、100ms 亮、700ms 灭循环。provisioningActive 返回 g_active。provisioningBegin 成功后打印 [provision] AP started: FG-... 并把 g_active 置 true。

- [ ] **Step 5: 编译**

Run: cd firmware && pio run
Expected: SUCCESS，无未定义符号。

- [ ] **Step 6: 提交**

~~~bash
git add firmware/include/wifi_provision.h firmware/src/wifi_provision.cpp
git commit -m "feat(firmware): add SoftAP provisioning module"
~~~

---

### Task 7: 固件启动状态机与配网入口

**Files:**
- Modify: **firmware/src/main.cpp:21-31**
- Modify: **firmware/src/main.cpp:101-130**
- Modify: **firmware/src/main.cpp:591-636**
- Modify: **firmware/src/main.cpp:639-687**
- Modify: **firmware/src/main.cpp:900-959**

**Interfaces:**
- Consumes: Task 6 的 provisionConfigLoad、provisionConfig、provisionTakeForceFlag、provisionMarkForceAp、provisionConfigClear、provisioningBegin、provisioningLoop、provisioningActive。
- Produces: 固件 v0.5.0，正常模式上报使用 NVS 的 host/port，BOOT 长按 3 秒重置配网。

- [ ] **Step 1: 接入头文件与常量**

main.cpp 包含 wifi_provision.h。FIRMWARE_VERSION 改为 "0.5.0"。增加 #define BOOT_PIN 0 和全局 bool provisioningMode=false、int wifiFailStreak=0、unsigned long bootPressedAt=0、bool bootClearLatched=false。

- [ ] **Step 2: 改造 connectWiFi 与 postReading**

connectWiFi 不再读 WIFI_SSID/WIFI_PASSWORD，改读 provisionConfig().ssid/password；若 ssid 为空，打印“未配置 WiFi，进入配网”并返回 false。其余断开、模式、超时、日志逻辑保留。

postReading 的 URL 改为 provisionConfig().host 与 provisionConfig().port；DEVICE_CODE 仍用宏。其余 JSON 与上报逻辑不变。

- [ ] **Step 3: 改造 setup 启动顺序**

setup 在串口与芯片体检后立即 provisionConfigLoad()，打印设备编号与 provisionConfig().host/port（替换现有第 655 行直接打印 SERVER_HOST/SERVER_PORT 的语句，改为打印配置值）。若 provisionTakeForceFlag() 为 true 或 !provisionConfig().provisioned：调用 provisioningBegin()，成功则 provisioningMode=true 并 return，失败则 ESP.restart()。

之后才做传感器初始化、WiFi.onEvent。STA 连接改为最多 2 次 connectWiFi(20000)，每次之间 delay(1000)；两次都失败时 provisionMarkForceAp() 并 ESP.restart()（保留已保存凭据，重启后进 AP）。成功才 syncTime()。

- [ ] **Step 4: 改造 loop 与 BOOT 长按**

loop 第一行：if (provisioningMode || provisioningActive()) { provisioningLoop(); return; }。

正常模式 loop 每轮调用 handleProvisionButton()（配网模式已被第一行 return 拦截）。新增 handleProvisionButton()：BOOT_PIN 为 LOW 时记录起始时间；持续 3 秒后若未 latched，则 provisionConfigClear()、打印 [provision] config cleared by BOOT、bootClearLatched=true。若已 latched 且 BOOT_PIN 变高，delay(50)、ESP.restart()；仍为低则直接 return。setup 里 pinMode(BOOT_PIN, INPUT_PULLUP)。

WiFi 断线分支保留手动重连；失败时 wifiFailStreak++，达到 2 次则 provisionMarkForceAp() + ESP.restart()，否则双闪并 delay(15000) return；连接成功把 wifiFailStreak 清零。不要启用 WiFi.setAutoReconnect(true)，因为 main.cpp 顶部 v0.2.1 注释已记录它与手动 WiFi.begin 冲突，现有 loop 已等价实现自动重连。

- [ ] **Step 5: 编译**

Run: cd firmware && pio run
Expected: SUCCESS，固件版本日志为 0.5.0。

- [ ] **Step 6: 真机配网验证**

烧录后断开串口，短按 RST。Expected：串口出现 [provision] AP started: FG-ESP32-001（即实际 DEVICE_CODE），LED 每秒双闪。手机连该热点，浏览器访问 http://192.168.4.1/api/ping，Expected：device 为实际 DEVICE_CODE，firmware 为 0.5.0。用 curl 提交错误 port 99999，Expected：HTTP 400。提交正确 ssid/password/host/port，Expected：返回 {"ok":true}，800ms 后重启并连上家庭 WiFi，串口打印 IP，随后上报 HTTP 200/201。

设备正常运行时按住 BOOT 3 秒再松开，Expected：串口打印配置已清除，设备重启进入 AP。

- [ ] **Step 7: 提交**

~~~bash
git add firmware/src/main.cpp
git commit -m "feat(firmware): provision WiFi from app and persist config"
~~~

---

### Task 8: App 依赖、权限与纯函数工具

**Files:**
- Modify: **APP/package.json**
- Modify: **APP/package-lock.json**
- Modify: **APP/app.json**
- Modify: **APP/android/app/src/main/AndroidManifest.xml**
- Create: **APP/src/utils/deviceQr.ts**
- Create: **APP/src/utils/potStyle.ts**
- Create: **APP/src/utils/potView.ts**
- Create: **APP/src/utils/provision.ts**
- Create: **APP/tests/deviceQr.test.ts**
- Create: **APP/tests/potStyle.test.ts**
- Create: **APP/tests/potView.test.ts**
- Create: **APP/tests/provision.test.ts**

**Interfaces:**
- Consumes: 现有 **APP/src/services/deviceService.ts** 的 Device 类型（只做 type import）。
- Produces:
  - DeviceQr { code: string; sig?: string }
  - normalizeDeviceCode(raw: string) -> string
  - parseDeviceQr(raw: string | null | undefined) -> DeviceQr | null
  - buildDeviceQr(code: string, sig: string) -> string
  - PlantStyle = "fig" | "pothos" | "snake" | "succulent" | "flower" | "fern"
  - STYLE_KINDS: PlantStyle[]
  - STYLE_LABELS: Record<PlantStyle, string>
  - normalizeStyle(value: string | null | undefined) -> PlantStyle | null
  - kindFor(name: string, index?: number) -> PlantStyle
  - PotView 与 potViewFromDevice(device: Device, index: number) -> PotView
  - provisionTargetFromApiBase(base: string) -> { host: string; port: number } | null

- [ ] **Step 1: 安装依赖**

Run: cd APP && npx expo install expo-camera
Run: cd APP && npm install react-native-qrcode-svg
Expected：package.json 出现 expo-camera 与 react-native-qrcode-svg，react-native-svg 保持 15.16.0。

- [ ] **Step 2: 写失败测试**

**APP/tests/deviceQr.test.ts**：

~~~ts
import test from "node:test";
import assert from "node:assert/strict";
import { buildDeviceQr, parseDeviceQr } from "../src/utils/deviceQr.ts";

test("parses signed and manual codes", () => {
  assert.deepEqual(parseDeviceQr(" FG1:fg-esp32-001:0123abcd "), { code: "FG-ESP32-001", sig: "0123abcd" });
  assert.deepEqual(parseDeviceQr("fg-esp32-002"), { code: "FG-ESP32-002" });
});

test("rejects malformed codes", () => {
  assert.equal(parseDeviceQr(""), null);
  assert.equal(parseDeviceQr("FG1:FG-ESP32-001"), null);
  assert.equal(parseDeviceQr("FG1:FG-ESP32-001:xyz"), null);
  assert.equal(parseDeviceQr("bad code"), null);
  assert.equal(buildDeviceQr("FG-ESP32-001", "0123abcd"), "FG1:FG-ESP32-001:0123abcd");
});
~~~

**APP/tests/potStyle.test.ts**：

~~~ts
import test from "node:test";
import assert from "node:assert/strict";
import { STYLE_KINDS, kindFor, normalizeStyle } from "../src/utils/potStyle.ts";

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
~~~

**APP/tests/potView.test.ts**：

~~~ts
import test from "node:test";
import assert from "node:assert/strict";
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

test("style wins over name and invalid style falls back", () => {
  assert.equal(potViewFromDevice({ ...base, plant_name: "绿萝", plant_style: "succulent" } as any, 0).kind, "succulent");
  assert.equal(potViewFromDevice({ ...base, plant_name: "龟背竹" } as any, 0).kind, "fig");
  assert.equal(potViewFromDevice({ ...base, plant_name: "绿萝", plant_style: "bonsai" } as any, 0).kind, "pothos");
});
~~~

**APP/tests/provision.test.ts**：

~~~ts
import test from "node:test";
import assert from "node:assert/strict";
import { provisionTargetFromApiBase } from "../src/utils/provision.ts";

test("parses http target only", () => {
  assert.deepEqual(provisionTargetFromApiBase("http://172.20.10.6:8000"), { host: "172.20.10.6", port: 8000 });
  assert.deepEqual(provisionTargetFromApiBase("http://192.168.1.10"), { host: "192.168.1.10", port: 80 });
  assert.equal(provisionTargetFromApiBase("https://api.example.com"), null);
  assert.equal(provisionTargetFromApiBase("not a url"), null);
});
~~~

- [ ] **Step 3: 运行测试确认失败**

Run: cd APP && node --test --experimental-strip-types tests/*.test.ts
Expected: FAIL，Cannot find module ../src/utils/deviceQr.ts。

- [ ] **Step 4: 实现四个工具文件**

**deviceQr.ts**：CODE_RE 与 SIG_RE 与后端正则一致；parseDeviceQr 去首尾空格，先按冒号分段，前缀用 /^fg1$/i 判断，code 段先 normalizeDeviceCode（strip+upper）再按 CODE_RE 校验，sig 转小写后按 SIG_RE 校验；纯编号先 normalize 再校验，非法返回 null。buildDeviceQr 只接收已规范化的 code 与 8 位 sig，返回 FG1:code:sig。

**potStyle.ts**：STYLE_KINDS 按 fig、pothos、snake、succulent、flower、fern 顺序；STYLE_LABELS 分别为“大叶观叶”“垂吊藤蔓”“直立剑叶”“多肉莲座”“开花植物”“蕨类细叶”。kindFor 按 Review Focus 的顺序匹配：flower 含 花/月季/玫瑰/茉莉/栀子/兰花/蝴蝶兰/君子兰/文心兰/菊/绣球/三角梅/长寿；succulent 含 多肉/玉露/石莲/仙人掌/芦荟/熊童子/桃蛋；fern 含 蕨/文竹/竹芋；snake 含 虎皮兰/虎尾兰/龙血树/剑叶；pothos 含 绿萝/常春藤/吊兰/藤/蔓/垂吊；fig 含 龟背竹/琴叶榕/橡皮树/榕/大叶。无命中时用字符哈希（h = (h * 31 + charCode) >>> 0）对 6 取模；index 参数保留兼容但不再参与兜底。

**potView.ts**：定义并导出 PotView（沿用 PotCard 现有字段）；不导出 EMPTY_POT（EMPTY_POT 仍由 PotCard 提供）。plantName = (device.plant_name ?? "").trim()；style = normalizeStyle(device.plant_style)；hasPlant = Boolean(plantName || style)；kind = hasPlant ? (style ?? kindFor(plantName || device.name, index)) : "empty"。空盆 plantName="空花盆"、nickname="等待种下第一株植物"、status="暂无植物"；有植物时 plantName 为 plantName 或 STYLE_LABELS[style]，nickname 为 plantName。online 用 last_seen 在 5 分钟内；tone = need_water ? "warn" : online ? "ok" : "off"。其余 moisture/soilTemp/light/updated 保留现有格式化逻辑；device.latest 可能为 undefined，全部用可选链并回退 "--"，不得直接读 latest.soil_moisture。kind 的类型写 PlantStyle | "empty"，不要从 PotArt 反向 import，避免循环依赖。只 import type { Device }，避免 Node 测试加载 axios。

**provision.ts**：用 /^http:\/\/([^/:]+)(?::(\d+))?\/?$/ 解析；https 或无法解析返回 null；无端口默认 80；端口必须是 1..65535。

- [ ] **Step 5: 加测试脚本并跑通**

在 **APP/package.json** scripts 中加 "test": "node --test --experimental-strip-types tests/*.test.ts"。

Run: cd APP && npm test
Expected: 7 passed。

- [ ] **Step 6: 配置原生权限**

**APP/app.json**：plugins 增加 ["expo-camera", {"cameraPermission": "允许护花使者使用相机扫描花盆二维码"}]；ios.infoPlist 增加 NSLocalNetworkUsageDescription 为“用于连接花盆的配网热点并完成设置”，并保留现有相机/相册/定位权限；ios.infoPlist.NSAppTransportSecurity 合并 NSAllowsArbitraryLoads=true 与 NSAllowsLocalNetworking=true。

**APP/android/app/src/main/AndroidManifest.xml**：application 标签增加 android:usesCleartextTraffic="true"，保留现有权限与配置。

- [ ] **Step 7: 类型检查**

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

- [ ] **Step 8: 提交**

~~~bash
git add APP/package.json APP/package-lock.json APP/app.json APP/android/app/src/main/AndroidManifest.xml APP/src/utils/deviceQr.ts APP/src/utils/potStyle.ts APP/src/utils/potView.ts APP/src/utils/provision.ts APP/tests/deviceQr.test.ts APP/tests/potStyle.test.ts APP/tests/potView.test.ts APP/tests/provision.test.ts
git commit -m "feat(app): add QR, pot style and provisioning utilities"
~~~

---

### Task 9: 首页六类插画与空盆渲染

**Files:**
- Modify: **APP/src/components/PotArt.tsx:5-202**
- Modify: **APP/src/components/PotCard.tsx:1-170**

**Interfaces:**
- Consumes: Task 8 的 PlantStyle、STYLE_KINDS、STYLE_LABELS、kindFor、normalizeStyle、PotView、potViewFromDevice。
- Produces:
  - PotArtKind = PlantStyle | "empty"
  - SucculentArt、FlowerArt、FernArt 三个组件
  - PotCard 继续导出 PotView、potViewFromDevice、EMPTY_POT、DEMO_POTS，调用方无需改 import。

- [ ] **Step 1: 扩展 PotArt**

从 utils/potStyle 导入 PlantStyle；把 PotArtKind 改为 PlantStyle | "empty"。新增三个 SVG 组件，全部使用 viewBox "0 0 196 268" 与 Frame：SucculentArt 画低矮莲座，5-7 片圆厚叶从中心向外，暖灰绿；FlowerArt 画细茎与 5 片花瓣，珊瑚粉/杏色，花盆沿用现有暖色；FernArt 画 5-7 条从盆沿向外弯的细羽叶，深绿。风格与 FigArt/PothosArt 一致：无渐变、线条干净、浅色背景。switch 增加 succulent/flower/fern 分支，empty 仍走 EmptyArt。

- [ ] **Step 2: 让 PotCard 使用纯函数**

删除 PotCard 内部的 kindFor 与 potViewFromDevice 实现，改为从 utils 导入并 re-export：

~~~ts
export { kindFor, normalizeStyle } from "../utils/potStyle";
export { potViewFromDevice } from "../utils/potView";
export type { PotView } from "../utils/potView";
~~~

POT_ACCENT 与 POT_NAME 增加 succulent、flower、fern 三个 key 和 empty；KINDS 使用 STYLE_KINDS。ArtLayer 的 switch 覆盖 7 种。保留 EMPTY_POT；把 DEMO_POTS 从 3 个扩到 6 个，新增 demo-succulent（多肉桃蛋）、demo-flower（月季）、demo-fern（铁线蕨），保证首页演示能覆盖六类轮廓。

- [ ] **Step 3: 跑测试与类型检查**

Run: cd APP && npm test
Expected: 7 passed。

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

- [ ] **Step 4: 视觉验收**

Run: cd APP && npx expo start --dev-client
Expected：首页示例花盆分别呈现大叶、垂吊、剑叶、多肉、开花、蕨类六种轮廓，切换时不闪白；空盆显示空花盆文案与“如何添加 ›”。

- [ ] **Step 5: 提交**

~~~bash
git add APP/src/components/PotArt.tsx APP/src/components/PotCard.tsx
git commit -m "feat(app): render six pot plant styles"
~~~

---

### Task 10: App API 客户端、导航与扫码页

**Files:**
- Modify: **APP/src/services/deviceService.ts:20-49**
- Modify: **APP/src/services/plantService.ts:49-61**
- Modify: **APP/src/navigation/AppNavigator.tsx:42-60, 186-308, 327-402**
- Create: **APP/src/screens/PotScanScreen.tsx**
- Create: **APP/src/screens/PotSetupScreen.tsx**（最小占位壳，Task 11 扩展）

**Interfaces:**
- Consumes: Task 8 的 parseDeviceQr、DeviceQr；Task 3 的 claim/get；Task 4 的 pot。
- Produces:
  - Device 增加 plant_style?: PlantStyle | null、online?: boolean、has_plant?: boolean
  - DeviceClaimResult { device: Device; claimed: boolean }
  - DeviceQrInfo { code: string; payload: string; plant_name?: string | null; plant_style?: PlantStyle | null }
  - claimDevice(code: string, sig?: string) -> Promise<DeviceClaimResult>
  - getDevice(code: string) -> Promise<Device>
  - getDeviceQr(code: string) -> Promise<DeviceQrInfo>
  - setupPot(code: string, payload: PotSetupPayload) -> Promise<{ device: Device; plant: UserPlant | null }>
  - unbindDevice(code: string) -> Promise<void>
  - PotScanScreen props: { onGoBack, onNavigate, currentTab, onTabChange, isLoggedIn, onRequireLogin }

- [ ] **Step 1: 扩展 service**

**plantService.ts** 的 UserPlant 增加 device_code?: string | null。**deviceService.ts** 增加上述类型与函数，全部复用现有 api 实例（已有 token 拦截器）。claimDevice 发 POST /api/devices/claim，body 为 { code, ...(sig ? { sig } : {}) }；getDevice 发 GET /api/devices/{code}；getDeviceQr 发 GET /api/devices/{code}/qr；setupPot 发 POST /api/devices/{code}/pot；unbindDevice 发 DELETE /api/devices/{code}/bind。

PotSetupPayload：{ name?: string; location?: string; plant_name?: string; plant_style?: PlantStyle | null; image_url?: string }。

- [ ] **Step 2: 写扫码页**

**APP/src/screens/PotScanScreen.tsx**：CameraView 全屏，facing="back"，barcodeScannerSettings={{ barcodeTypes: ["qr"] }}，onBarcodeScanned 用 handledRef 防重复。扫描框四角用 View 画，底部提供“手电筒/相册不可用时的说明/手动输入设备编号”。useCameraPermissions 未授权时显示说明与“允许使用相机”按钮，拒绝后提供“去设置”（Linking.openSettings）。

handleCode(raw)：parseDeviceQr 为 null 时显示轻提示“不是护花使者的花盆码，请重试”并 1.5 秒后解除 handledRef；成功先检查 isLoggedIn：未登录时先 handledRef.current = false，再调用 onRequireLogin 并返回，登录返回后可再次扫码；已登录调用 claimDevice；403 显示“该花盆已绑定到其他账号”；400 且带 sig 时 Alert 提供“仅用编号继续”，点击后 claimDevice(code) 再走成功；网络错误显示“网络不可用，可手动输入编号或稍后再试”。403/400/网络错误处理完以及用户取消“仅用编号继续”时都要把 handledRef.current = false；只有成功 onNavigate("PotSetup", { code, claimed }) 时保持锁定。

手动输入：Modal + TextInput autoCapitalize="characters"，确认时 normalize 后按无 sig 处理。

- [ ] **Step 3: 注册导航**

SubPageName 增加 "PotScan" | "PotSetup"。先创建最小 PotSetupScreen 占位壳：从 route.params 读取 code/claimed，显示标题、缺失编号提示与返回按钮，不包含配网/网络逻辑；Task 11 在此基础上扩展。renderContent 在 Login 之前增加两个 if：PotScanScreen 传 onGoBack/onNavigate/currentTab/onTabChange/isLoggedIn/onRequireLogin；PotSetupScreen 传 route={{ params: navParams || {} }} 与 onGoBack/onNavigate/currentTab/onTabChange。renderPageByHistory 的 switch 增加两个 case，参数与上面一致。IdentifyScreen 的四处渲染都补 isLoggedIn 与 onRequireLogin={() => setCurrentSubPage("Login")}（renderContent 296、renderPageByHistory 390、两个 default 306/400）。

- [ ] **Step 4: 类型检查与手工扫码**

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

Run: cd APP && npx expo start --dev-client
Expected：从首页进入扫码页，相机预览正常；扫 Task 5 生成的贴纸后进入 PotSetup 且 URL 参数含 code；未登录时先跳登录，登录返回后不自动 claim（需再扫一次）；扫普通网页二维码提示不是护花使者码且可继续扫。

- [ ] **Step 5: 提交**

~~~bash
git add APP/src/services/deviceService.ts APP/src/services/plantService.ts APP/src/navigation/AppNavigator.tsx APP/src/screens/PotScanScreen.tsx APP/src/screens/PotSetupScreen.tsx
git commit -m "feat(app): add pot QR scanner and device APIs"
~~~

---

### Task 11: PotSetup 配网步骤

**Files:**
- Modify: **APP/src/screens/PotSetupScreen.tsx**（Task 10 占位壳）

**Interfaces:**
- Consumes: Task 10 的 getDevice、Device、claim 结果；Task 8 的 provisionTargetFromApiBase；Task 7 的固件 /api/provision。
- Produces: PotSetupScreen 外壳与 step 1；props 包含 route、onGoBack、onNavigate、onTabChange。

- [ ] **Step 1: 扩展页面外壳**

**APP/src/screens/PotSetupScreen.tsx**：保留 Task 10 的占位壳并扩展；从 route.params 取 code 与 claimed；state 包含 step: 1|2|3|4、device、loading、provisioning、polling、form、style、styleManuallyPicked、recognition、saving、error。顶部返回、标题“添加花盆”、四步 Stepper（配网→花盆→植物→完成）。code 缺失时显示“缺少设备编号”并返回。

进入页面即 getDevice(code)：online 为 true 显示绿色“设备已在线”，按钮“下一步”进 step2 和“重新配网”；offline 显示离线引导；403 显示“该花盆还未认领或不属于当前账号”与“去扫码”按钮（onNavigate("PotScan")），404 显示“花盆不存在”，网络错误显示“网络不可用，可重试”，都不能卡在 loading。

- [ ] **Step 2: 实现离线引导与配网表单**

离线引导文案：1) 给花盆上电，等待 LED 双闪；2) 手机连接名为 <code 前 32 个字符> 的 WiFi（设备编号就是热点名；超过 32 个字符时固件会截断，本项目编号通常为 FG-ESP32-001）；3) 回到 App 填写家庭 WiFi。提供“去 WiFi 设置”（iOS `Linking.openURL("App-Prefs:root=WIFI")`；Android 用 `Linking.sendIntent("android.settings.WIFI_SETTINGS")`，不要用 openURL 打开 settings://；失败提示手动打开系统设置）。表单字段：WiFi 名称、WiFi 密码（secureTextEntry，可空）、后端地址只读展示、提示“仅支持 2.4GHz WiFi”。

开始配网：provisionTargetFromApiBase(API_BASE_URL) 为 null 时禁止提交并提示“当前后端地址是 HTTPS，无法直接配网，请改用局域网 HTTP 地址”；否则 POST http://192.168.4.1/api/provision，body 用 URLSearchParams 拼 ssid/password/host/port，Content-Type application/x-www-form-urlencoded，AbortController 8 秒超时。失败分三种提示：无法连接（没连 <code> 热点）、400（字段不合法，展示后端 error）、其他（重试）。

- [ ] **Step 3: 实现轮询与稍后配网**

提交成功后显示“已保存，花盆正在重启并连接家庭 WiFi”，并提示“请把手机 WiFi 切回家庭 WiFi，否则 App 连不上后端”；立即每 3 秒 GET /api/devices/{code}，最多 60 秒；online 为 true 时清定时器、更新 device、自动进 step2；超时显示“还没上线”+“重新检测”+“稍后配网，先填信息”。组件卸载/返回必须清定时器与 AbortController。底部始终有“稍后配网，先填信息”，点击直接进 step2，不调用任何接口。

- [ ] **Step 4: 类型检查与离线手工验证**

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

Run: cd APP && npx expo start --dev-client
Expected：未配网设备进入 step1 显示离线引导；手机未连 FG- 热点时点开始配网，8 秒内出现“无法连接热点”且按钮恢复可点；连热点并提交正确信息后 60 秒内自动进 step2；提交错误密码后设备仍离线，App 超时后可选择稍后配网；点“去 WiFi 设置”能打开系统 WiFi 页或给出可理解的失败提示。

- [ ] **Step 5: 提交**

~~~bash
git add APP/src/screens/PotSetupScreen.tsx
git commit -m "feat(app): add pot provisioning step"
~~~

---

### Task 12: PotSetup 花盆信息、植物与完成页

**Files:**
- Modify: **APP/src/screens/PotSetupScreen.tsx**

**Interfaces:**
- Consumes: Task 8 的 STYLE_KINDS、STYLE_LABELS、kindFor、normalizeStyle；现有 **APP/src/services/recognitionService.ts** 的 takePhoto、selectFromGallery、recognizePlant；Task 10 的 setupPot、getDeviceQr。
- Produces: 完整的 step2/step3/step4 与 POST /pot 保存。

- [ ] **Step 1: 实现 step2 花盆信息**

名称输入默认 device.name（若为空则“我的花盆”），maxLength 64；位置 chips 为客厅、卧室、阳台、书房、厨房、办公室、其他，默认 device.location 或“客厅”。“下一步”要求名称 trim 非空，否则行内错误“请给花盆起个名字”。

- [ ] **Step 2: 实现 step3 植物选择**

六张样式卡：大叶观叶/垂吊藤蔓/直立剑叶/多肉莲座/开花植物/蕨类细叶，点击设置 style 并清除 recognition。额外“暂不添加植物（空盆）”把 plant_name 置空、style 置 null。

拍照识别区两个按钮“拍照识别”“从相册选择”，分别调用 takePhoto/selectFromGallery，拿到 uri 后调用 recognizePlant；用 recognition.name 显示识别名称、用 Math.round(recognition.confidence * 100) 显示置信度百分比（后端 confidence 为 0–1）、可编辑名称输入，自动 style = kindFor(name)（仅在 styleManuallyPicked 为 false 时），用户点样式卡时把 styleManuallyPicked 置 true 并可覆盖。识别失败显示“识别失败，可手动输入植物名称并选择类型”，不阻塞保存。提交前若 name 非空且 style 为空，自动 style = kindFor(name)；若 style 非空且 name 为空，name = STYLE_LABELS[style]；若两者都空，plant_name=""、plant_style=null。

- [ ] **Step 3: 保存并进完成页**

调用 setupPot(code, { name, location, plant_name, plant_style, image_url: recognition?.imageUrl || undefined })。成功 setDevice(result.device)、setStep(4)；失败按状态码提示：403“无权操作该花盆”、404“花盆不存在”、409“保存冲突，请重试”、网络错误“网络不可用，信息未保存，可重试”。保存中禁用按钮并显示 ActivityIndicator。

- [ ] **Step 4: 实现完成页**

step4 展示六类对应插画（复用 PotArt）、花盆名、植物名或“空花盆”、在线状态（绿色“在线”/灰色“未上线”）。调用 getDeviceQr(code) 拿 payload，用 QRCode value={payload} size={220} 展示；文案“这是这盆花的身份码，可贴在花盆底部”。两个按钮“回首页”调用 onTabChange("Identify")，“去花园”调用 onTabChange("Garden")。离线保存时显示黄色提示“花盆还没上线，联网后会开始上报；信息已保存”。

- [ ] **Step 5: 类型检查与完整手工验证**

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

Run: cd APP && npx expo start --dev-client
Expected：step2 空名称不能下一步；step3 选“多肉莲座”后完成页显示多肉插画；拍照识别“绿萝”后自动选中垂吊且可改；选“暂不添加植物”完成页显示空花盆、首页该花盆为空盆；离线保存后花园出现植物且 device_code 有值；完成页二维码可被另一台手机扫出 FG1: 开头内容。

- [ ] **Step 6: 提交**

~~~bash
git add APP/src/screens/PotSetupScreen.tsx
git commit -m "feat(app): complete pot setup flow"
~~~

---

### Task 13: 首页/花园入口、二维码出示与解绑

**Files:**
- Create: **APP/src/components/DeviceQrModal.tsx**
- Modify: **APP/src/components/PotAddGuide.tsx:7-59**
- Modify: **APP/src/screens/IdentifyScreen.tsx:64-66, 581-600, 922**
- Modify: **APP/src/screens/GardenScreen.tsx:3-13, 31-47, 145-161, 244-273, 390-395, 398-474**

**Interfaces:**
- Consumes: Task 10 的 getDeviceQr、unbindDevice；UserPlant.device_code；Task 9 的 PotView。
- Produces:
  - DeviceQrModal props: { visible, code, plantName?, onClose }
  - PotAddGuide props: { visible, onClose, onScan, onOpenGarden }
  - 花园删除植物时自动解绑设备。

- [ ] **Step 1: 实现 DeviceQrModal**

**APP/src/components/DeviceQrModal.tsx**：Modal transparent animationType="fade"；visible 且 code 存在时 getDeviceQr(code)，loading 显示 ActivityIndicator，失败显示“二维码加载失败，请重试”。内容：标题“花盆身份码”、QRCode value={payload} size={220}、设备编号、植物名（无则“空花盆”）、“用另一台手机扫码可重新认领；请勿分享给陌生人”、关闭按钮。卸载/关闭清状态，避免把上一盆的二维码显示给下一盆。

- [ ] **Step 2: 改造 PotAddGuide**

props 改为 visible/onClose/onScan/onOpenGarden。步骤文案改为：1) 给花盆上电，LED 双闪；2) 用 App 扫花盆上的二维码；3) 配网并选择植物。主按钮“扫码添加花盆”调用 onScan，次按钮“先看看花园”调用 onOpenGarden。保留“暂不添加”关闭。

- [ ] **Step 3: 改造 IdentifyScreen 入口**

解构 props 增加 isLoggedIn/onRequireLogin/onNavigate。空盆点击：pot.kind === "empty" 且 /^FG-/i.test(pot.key) 时 onNavigate("PotSetup", { code: pot.key })，否则保持 onOpenGarden/去花园逻辑；EMPTY_POT 的 key 是 "empty"，不能当成设备编号。PotAddGuide 传 onScan={() => isLoggedIn ? onNavigate("PotScan") : onRequireLogin?.()} 与 onOpenGarden={() => onTabChange("Garden")}。

- [ ] **Step 4: 改造 GardenScreen 添加入口**

handleAddPlantPress：未登录仍先提示登录；已登录改为 Alert.alert("添加花盆", "推荐扫码，自动识别花盆并配网", [{ text: "扫码添加花盆", onPress: () => onNavigate("PotScan") }, { text: "手动添加植物", onPress: () => setShowAddModal(true) }, { text: "取消", style: "cancel" }])。顶部“添加植物”按钮改文案“添加花盆”，空态按钮同样调用 handleAddPlantPress。

- [ ] **Step 5: 花园二维码角标与删除解绑**

植物卡：plant.device_code 存在时在位置文字旁显示小按钮“二维码”，onPress 打开 setQrPlant(plant)，不触发整卡跳转；渲染 DeviceQrModal visible={!!qrPlant} code={qrPlant?.device_code || ""} plantName={qrPlant?.plant_name}。

handleDeletePlant：确认文案改为“删除后这盆植物的记录会移除，同时解绑花盆设备；历史传感器读数保留。”确认后先若 plant.device_code 存在调用 unbindDevice，成功后再 deleteMyPlant；解绑失败时 Alert“花盆解绑失败，植物未删除，请稍后重试”，不删除植物；删除失败时 Alert“花盆已解绑，但植物删除失败，可重试删除”，仍刷新列表。成功后刷新 plants 与设备列表（若页面已有 loadDevices 则复用）。这样不会出现植物已删、设备仍绑定的孤儿状态。

- [ ] **Step 6: 类型检查与手工验证**

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

Run: cd APP && npx expo start --dev-client
Expected：首页空花盆点击进入 PotSetup 且带 code；PotAddGuide 主按钮进扫码页；花园“添加花盆”弹出三选项；绑定设备的植物卡显示二维码角标，点开显示与贴纸一致的 payload；删除该植物后设备不再属于当前账号（可能以未认领设备出现在列表中），直接查库 user_plants 记录被删除或 device_code 为 NULL（按现有删除语义）、device.user_id 为 NULL、sensor_readings 条数不变。

- [ ] **Step 7: 提交**

~~~bash
git add APP/src/components/DeviceQrModal.tsx APP/src/components/PotAddGuide.tsx APP/src/screens/IdentifyScreen.tsx APP/src/screens/GardenScreen.tsx
git commit -m "feat(app): wire QR entry, display and unbind"
~~~

---

### Task 14: 端到端验收与收尾

**Files:**
- Modify: 无新增业务文件；只允许修复本计划引入的问题。
- Test: 手工端到端清单（不新增自动化测试文件）。

**Interfaces:**
- Consumes: Task 1-13 全部产物。
- Produces: 可演示闭环与验收记录。

- [ ] **Step 1: 启动后端与数据库**

Run: cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000
Expected：启动无异常，日志出现 user_plants.device_code 补列/索引完成或已存在。

Run: curl http://127.0.0.1:8000/health
Expected：{"status":"healthy"}。

- [ ] **Step 2: 生成并打印贴纸**

Run: cd backend && python -m scripts.generate_qr_sheet --codes FG-ESP32-001 --out /tmp/fg_qr_sheet.html
Expected：生成 1 个二维码。浏览器打开 /tmp/fg_qr_sheet.html，A4 三列布局，贴纸包含二维码、编号、名称、裁剪线；打印预览不跨页断裂。

- [ ] **Step 3: 烧录并首次配网**

Run: cd firmware && pio run -t upload && pio device monitor
Expected：v0.5.0 启动。无 NVS 且 wifi_config.h 仍保留默认值时，会先 STA 重试 2×20 秒再进 AP；若 force_ap 或配置为空则立即进 AP。最多等 45 秒，串口应打印 [provision] AP started: FG-ESP32-001（即 DEVICE_CODE）。手机连热点，App 扫码，claim 成功，step1 配网提交家庭 WiFi，60 秒内设备 online，后端出现首条读数。

- [ ] **Step 4: 完成花盆与植物**

在 App 填“客厅绿萝/阳台”，拍照识别绿萝或手选垂吊藤蔓，保存。Expected：完成页显示垂吊插画与二维码；首页该花盆变为垂吊样式；花园出现“客厅绿萝”，卡片显示二维码角标；GET /api/plants/my 中该植物 device_code 等于设备编号。

- [ ] **Step 5: 验证六类样式**

依次把该花盆改成 fig、pothos、snake、succulent、flower、fern 并保存。Expected：首页插画逐一变化，无白屏/闪烁；非法值无法从 App 产生；直接 curl 传 plant_style="bonsai" 返回 422。

- [ ] **Step 6: 验证他人不可认领**

用第二个账号扫同一张贴纸。Expected：HTTP 403，App 提示“该花盆已绑定到其他账号”，不显示花盆名称/植物名/在线状态。

- [ ] **Step 7: 验证删除解绑**

在花园删除“客厅绿萝”。Expected：植物从花园消失；设备不再属于当前账号（可能以未认领设备出现在列表中）；数据库 user_plants 记录被删除或 device_code 为 NULL（按现有删除语义），devices.user_id 为 NULL、plant_name 为空、plant_style 为 NULL，sensor_readings 历史仍在。第二个账号再次扫码可成功 claim。

- [ ] **Step 8: 验证坏码与离线保存**

把二维码内容改成 FG1:FG-ESP32-001:deadbeef 再扫。Expected：400，App 提供“仅用编号继续”，继续后绑定成功。断开设备电源，新 claim 一个花盆后走“稍后配网，先填信息”，Expected：保存成功，完成页提示未上线，首页显示所选样式，花园有记录。

- [ ] **Step 9: 回归与提交**

Run: cd backend && pytest tests/test_device_qr.py tests/test_device_schema.py tests/test_device_claim.py tests/test_qr_sheet.py -v
Expected: 全部 passed。

Run: cd APP && npm test
Expected: 7 passed。

Run: cd APP && npx tsc --noEmit
Expected: 仓库基线 84 个既有错误；本 Task 新增 0。

Run: cd firmware && pio run
Expected: SUCCESS。

把验收中发现的问题只修复在本计划涉及文件内，然后提交：

~~~bash
git add backend/app/core/device_qr.py backend/app/models/device.py backend/app/models/plant.py backend/app/schemas/device.py backend/app/schemas/plant.py backend/app/main.py backend/app/api/endpoints/devices.py backend/tests/test_device_qr.py backend/tests/test_device_schema.py backend/tests/test_device_claim.py backend/scripts/__init__.py backend/scripts/generate_qr_sheet.py backend/tests/test_qr_sheet.py backend/requirements.txt APP/src/utils/deviceQr.ts APP/src/utils/potStyle.ts APP/src/utils/potView.ts APP/src/utils/provision.ts APP/tests/deviceQr.test.ts APP/tests/potStyle.test.ts APP/tests/potView.test.ts APP/tests/provision.test.ts APP/src/components/PotArt.tsx APP/src/components/PotCard.tsx APP/src/components/PotAddGuide.tsx APP/src/components/DeviceQrModal.tsx APP/src/screens/PotScanScreen.tsx APP/src/screens/PotSetupScreen.tsx APP/src/screens/IdentifyScreen.tsx APP/src/screens/GardenScreen.tsx APP/src/navigation/AppNavigator.tsx APP/src/services/deviceService.ts APP/src/services/plantService.ts APP/package.json APP/package-lock.json APP/app.json APP/android/app/src/main/AndroidManifest.xml firmware/include/wifi_provision.h firmware/src/wifi_provision.cpp firmware/src/main.cpp docs/superpowers/specs/2026-11-29-pot-qr-setup-design.md
git commit -m "test: verify pot QR provisioning end to end"
~~~

---

## 验收清单

- 扫贴纸 → claim → 配网 → 设备上线 → 填信息 → 选样式/拍照 → 首页与花园同时出现，全程无需手输编号。
- 坏码/坏签名有明确错误且可用编号继续；他人花盆 403 且不泄露信息。
- 设备离线可先保存；配网超时/连不上热点有可退出路径。
- 六类样式在首页稳定渲染；预建档空花盆不会画出植物。
- 每个已绑定花盆可在花园出示二维码；A4 贴纸可打印且与 App 出示内容一致。
- 删除植物同时解绑设备，历史读数保留；解绑后的花盆可被其他账号重新 claim。
