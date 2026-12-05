# 护花使者 · 架构与代码风格文档

> 本文档描述 **当前代码的真实形态**，不是理想蓝图。
> 每一条结论都能在仓库里找到对应文件和行号；与代码不符的地方以代码为准，并应提 PR 修正本文。
>
> 适用对象：新加入的前后端 / 固件开发者、代码评审人、以及要在这个仓库里动手的 AI Agent。

---

## 0. 怎么读这份文档

- 只想改一个接口 → 读 §3.2 和 §7.2
- 只想加一个页面 → 读 §4.2 或 §5.2
- 只想改固件逻辑 → 读 §6.2 和 §6.4
- 要评审别人的 PR → 读 §8 速查表
- 想知道"为什么这么分层" → 读 §9

---

## 1. 定名：这个项目到底是什么架构

先对齐术语，避免各说各话。

| 端 | 常见误称 | 实际形态 |
|---|---|---|
| 后端 | "CSD / Controller-Service-DAO" | **功能分包的三层式架构 + Active Record 持久化**。有 Router（=Controller）、有可选的 Service，**没有 DAO/Repository 层**，SQLAlchemy 查询直接写在路由函数里 |
| Web 管理端 | "MVC" | **视图 / 数据仓 / 纯组件三段式**。没有 Controller 概念，状态集中在一个 Context Store，视图只订阅不查询 |
| APP | "MVVM" | **屏幕 / 服务 / 纯工具三段式**。没有 ViewModel，导航是手写状态机（非 react-navigation） |
| 固件 | "面向对象分层" | **单主循环 + 边界模块**。一个 `main.cpp` 承担全部业务，只有"配网"和"设备身份"两件事被切成独立模块 |

一句话总述：

> **按业务功能分包（package-by-feature），而不是按技术层分包（package-by-layer）；每一端只在自己真正需要抽象的地方抽象，其余一律内联。**

这条原则解释了本文档后面所有的"不一致"——它们不是疏漏，是同一原则在不同端的自然结果。

---

## 2. 全局结构

```
┌──────────────────────────────────────────────────────────────────┐
│  表现层                                                           │
│  APP/src/screens (33)   web/src/admin/views (17)   web/src/site  │
│  APP/src/components      web/src/admin/ui + charts                │
└───────────────┬──────────────────────────┬───────────────────────┘
                │ HTTPS / WSS              │ 局域网 HTTP
┌───────────────▼──────────────────────────▼───────────────────────┐
│  接入层  backend/app/api/endpoints (28 模块 / 171 路由)            │
│           api/deps.py（跨模块依赖）  api/router.py（装配点）        │
└───────────────┬──────────────────────────────────────────────────┘
                │
┌───────────────▼──────────────┐   ┌──────────────────────────────┐
│  领域层 backend/app/services  │   │  数据层 models / schemas      │
│  (12 模块，可选)              │   │  SQLAlchemy ORM + Pydantic   │
└───────────────┬──────────────┘   └──────────────┬───────────────┘
                │                                  │
                └──────────► core/database.py ◄────┘
                             SessionLocal / get_db

┌──────────────────────────────────────────────────────────────────┐
│  设备层  firmware/src/main.cpp (1128 行)                          │
│          wifi_provision.cpp（配网）  device_identity.cpp（身份）    │
│          include/board_pins.h（引脚唯一真相源）                     │
└──────────────────────────────────────────────────────────────────┘
```

依赖方向严格单向：**表现层 → 接入层 → 领域层/数据层 → core**。没有任何反向 import。

---

## 3. 后端：功能分包三层 + Active Record

### 3.1 目录即契约

```
backend/app/
├── api/
│   ├── router.py          # 装配点：include_router × 28
│   ├── deps.py            # 跨模块依赖（目前只有管理员鉴权）
│   └── endpoints/         # 28 个功能模块，一个业务一个文件
├── services/              # 12 个领域模块，只在"被多处复用"时才抽
├── models/                # 18 个 SQLAlchemy 实体
├── schemas/               # 17 个 Pydantic DTO
├── core/                  # database.py / config.py / security.py / device_qr.py
├── tasks/                 # APScheduler 定时任务
└── db/                    # seed 脚本（不是迁移）
```

**判断一个新文件该放哪**，只问一个问题：*它是不是"一个业务功能的完整故事"？* 是 → `api/endpoints/`；否 → 往 `services/`、`core/`、`models/` 里找。

### 3.2 一个模块的标准形状

```python
# backend/app/api/endpoints/devices.py:131-132
@router.post("/{code}/readings", response_model=ReadingResponse, status_code=201)
async def post_reading(code: str, request: Request, db: Session = Depends(get_db)):
    """设备上报数据（ESP32 每 10 秒一次，首次上报自动建档）。
    ...
    """
    code = normalize_device_code(code)          # 1. 入参规范化
    if not is_valid_device_code(code):
        raise HTTPException(status_code=400, detail="设备编号格式不正确")   # 2. 校验，中文 detail
    raw = await request.body()
    ...
    db.add(reading)                              # 3. 直接操作 ORM
    _evaluate(db, device, reading)               # 4. 调私有领域函数
    db.commit()                                  # 5. 在路由里提交事务
```

固定五段式，顺序不可换：**规范化 → 校验 → 读写 ORM → 领域计算 → 提交**。

### 3.3 Service 层什么时候才存在

不是"有业务就抽 Service"。实测标准是**跨模块复用**：

```python
# backend/app/services/plant_dryness.py:65   ← 被 devices 上报链路和定时任务同时调用
def reset_dryness(db: Session, device: Device, now: datetime) -> None:

# backend/app/services/reminder_service.py:15  ← 纯计算，不碰数据库
def get_season_factor() -> float:
    """根据当前月份返回季节系数"""
```

Service 有两种合法形态，**都必须无状态**：

| 形态 | 签名 | 例子 |
|---|---|---|
| 领域函数 | `f(db, 实体, ...) -> 结果` | `reset_dryness(db, device, now)` |
| 纯函数 | `f(输入) -> 结果`，不 import Session | `get_season_factor()`、`get_weather_factor(...)` |

**禁止**：Service 里自己 `SessionLocal()` 开新会话。现状里 `services/email_service.py:26` 和 `services/sms_service.py:16` 是反例（历史遗留，新代码不要模仿）。

### 3.4 分层纪律

```python
# backend/app/api/deps.py:1-5
"""API 公共依赖。

目前只放后台管理员鉴权：非 admin 一律 403。
新增模块从这里导入；存量 modules 本期不重构。
"""
```

这段注释是**整个后端的分层宪法**：新代码走规范路径，老代码保持内联，不做无收益的大重构。

### 3.5 一个功能拆多个 Router

```python
# backend/app/api/router.py:22-26
from app.api.endpoints.devices import (
    router as devices_router,
    admin_router as devices_admin_router,
    alert_router as device_alert_router,
)
```

按**访问者角色**拆 Router，而不是按 CRUD 拆。权限用 `dependencies=[Depends(get_current_admin_user)]` 挂在 Router 级，不进函数体。这是本仓库最重要的横切关注点处理方式。

### 3.6 命名与注释

| 类别 | 规则 | 实例 |
|---|---|---|
| 模块私有 | `_` 前缀 | `_evaluate`、`_json`、`_BARE_NULL_TOKEN` |
| 常量 | 全大写下划线 | `DRY_THRESHOLD`、`_SENSOR_RULES`、`WATER_REQUIREMENT_INTERVAL` |
| 函数 / 变量 | snake_case | `post_reading`、`normalize_device_code` |
| docstring | **中文**，写"为什么"不写"是什么" | 见 §3.2 |
| 异常 | `HTTPException(status_code, detail="中文")` | `detail="设备编号格式不正确"` |
| 日志 | `logging.getLogger(__name__)`，中文 + 参数化 | `"设备 %s 上报报文解析失败（前 300 字节）：%r"` |

---

## 4. Web 管理端：视图 / 数据仓 / 纯组件

### 4.1 目录

```
web/src/
├── site/     # 官网落地页（独立入口）
├── admin/    # 运营后台
│   ├── data/     # api.ts（类型化薄封装）+ store.tsx（唯一状态源）+ types.ts
│   ├── views/    # 17 个页面，一个路由一个文件
│   ├── ui/       # 可复用业务组件（Kpi / Badge / DeviceCard / PlantForm）
│   ├── charts/   # 纯 SVG 图表（无图表库依赖）
│   ├── layout/   # AppShell / Sidebar / Topbar / ErrorBoundary
│   ├── flash/    # Web Serial 烧录协议
│   └── simulator/# ESP32 模拟器
└── shared/   # 跨 site 与 admin 的组件和 hooks
```

### 4.2 三条硬规则

**规则一：视图不直接 fetch，只调 `store`。**

```tsx
// web/src/admin/data/store.tsx:1-8
/* Application state for the admin console. Every row comes from the
 * PostgreSQL-backed API; the console has no offline dataset and never falls
 * back to sample rows.
 */
```

这条注释确立了"**失败就报错，绝不造假数据**"的原则。任何 `catch` 里塞假数据的写法都是违规。

**规则二：路由表是唯一真相源。**

```ts
// web/src/admin/routes.ts:25-27
export const ROUTES: Record<RouteKey, RouteMeta> = {
  overview: { title: "概览", group: "工作台", iconName: "layout" },
```

侧边栏、面包屑、文档标题全部从 `ROUTES` 派生。**加页面 = 加一条记录**，不要在三处分别写标题。

**规则三：纯逻辑必须有同目录 `.test.ts`。**

```
data/selectors.ts     ←→  data/selectors.test.ts
data/util.ts          ←→  data/util.test.ts
flash/format.ts       ←→  flash/format.test.ts
simulator/model.ts    ←→  simulator/model.test.ts
routes.ts             ←→  routes.test.ts
```

组件不要求测试，**但任何含分支的函数必须可单测**。

### 4.3 代码风格

| 项 | 规则 |
|---|---|
| 引号 | 双引号（Prettier 默认，`.tsx` 内统一） |
| 注释语言 | 英文写"为什么/迁移来源"，UI 文案中文 |
| 类型 | 集中放 `data/types.ts`，不散落 |
| 样式 | 全局 `styles/admin.css`，不引入 CSS-in-JS |
| 迁移标注 | 从旧代码搬来的模块首行注明 `Ported from legacy/...` |

---

## 5. APP：屏幕 / 服务 / 纯工具

### 5.1 目录

```
APP/src/
├── screens/      # 33 个页面，一个文件一个屏幕
├── components/   # 15 个可复用组件（不含业务状态）
├── services/     # 22 个模块：API 封装 + 设备能力封装
├── utils/        # 11 个模块：**纯函数，可在 node 里直接跑**
├── theme/        # palette（原语）→ tokens（语义）→ index（出口）
├── navigation/   # AppNavigator.tsx：手写导航状态机
├── contexts/     # AuthContext
└── types/ data/ constants/
```

### 5.2 关键约定

**约定一：能用纯函数就别用类。**

```ts
// APP/src/services/apiBase.ts:1-2
// API 地址解析：环境变量 > 开发机 Metro 地址 > 兜底地址。
// 本文件不依赖 React Native / Expo，便于 node --test 直接回归。
```

这是全项目最值得学的注释——它把**"为什么要这样设计"**直接写在了文件头。凡是可以脱离 RN 运行时的地方，一律脱离，以便 `node --test --experimental-strip-types` 直接测。

**约定二：地址与端点集中定义。**

```ts
// APP/src/services/config.ts:10-16
export const API_BASE_URL = resolveApiBaseUrl({
  envBase: process.env.EXPO_PUBLIC_API_BASE_URL,
  devHostUri: Constants.expoConfig?.hostUri,
  fallback: 'http://172.20.10.6:8000',
  platform: Platform.OS,
  port: process.env.EXPO_PUBLIC_API_PORT,
});
```

优先级固定为 **环境变量 > Metro 主机 > 兜底**。业务代码里**禁止**出现裸 URL 字符串，一律从 `API_ENDPOINTS` 取。

**约定三：样式走 token，不写裸色值。**

```ts
// APP/src/utils/tw.ts:5
import { colors, palette, fontWeight } from '../theme/tokens';

// APP/src/theme/tokens.ts:1-7
/**
 * 语义 Token 层：把 `palette` 里的原语组织成可复用的设计语义。
 * - 通用 UI 色 → `colors`（键名与历史版本保持一致，43 个文件无需改动导入）
 */
```

三层：`palette.ts`（十六进制原语）→ `tokens.ts`（语义命名）→ `index.ts`（统一出口）。**禁止**在组件里写 `#ff4466`。

**约定四：导航是显式状态，不是隐式栈。**

```tsx
// APP/src/navigation/AppNavigator.tsx
import { useState, useEffect, useRef } from 'react';
// ... BackHandler / AppState 手写返回栈
```

没有 react-navigation。加页面需要同时改 `AppNavigator.tsx` 的 state 分支和返回处理——**这是有意的**，代价是样板，收益是零黑盒。

### 5.3 代码风格

| 项 | 规则 |
|---|---|
| 缩进/引号/尾逗号 | Prettier：`singleQuote: true`、`trailingComma: 'all'`、`arrowParens: 'avoid'` |
| Lint | `@react-native` 预设（`APP/.eslintrc.js`） |
| 严格模式 | `tsconfig.json` 继承 `expo/tsconfig.base`，**`strict: false`**（历史包袱，新代码仍应按 strict 写） |
| 文件命名 | 组件/屏幕 PascalCase，服务/工具 camelCase |
| 测试 | 只测 `utils/` 与 `services/` 中的纯逻辑，共 10 个文件 |

---

## 6. 固件：单主循环 + 边界模块

### 6.1 结构

```
firmware/
├── platformio.ini           # esp32-s3-devkitc-1 / arduino / qio_opi / 16MB+8MB PSRAM
├── include/
│   ├── board_pins.h         # 引脚唯一真相源
│   ├── wifi_config.h        # 编译期默认配置
│   ├── wifi_provision.h     # 配网模块接口
│   └── device_identity.h    # 设备编号接口
└── src/
    ├── main.cpp             # 1128 行：传感器、上报、LED、串口命令、主循环
    ├── wifi_provision.cpp   # 配网：AP 热点 + HTTP 服务 + NVS 读写
    └── device_identity.cpp  # 设备编号：NVS 持久化 + 校验
```

### 6.2 模块边界怎么切

切分标准只有一条：**"这件事会不会在 setup() 之外被独立调用？"**

- 配网 → 会（`provisioningBegin()` / `provisioningLoop()` / `provisioningActive()`）→ 独立模块
- 设备身份 → 会（`deviceCodeInit()` / `deviceCodeSet()` / `deviceCodeIsProvisioned()`）→ 独立模块
- 读传感器 → 只在主循环里用 → 留在 `main.cpp`

每个模块只暴露**动词短语接口**，不暴露全局结构体变量：

```cpp
// firmware/include/wifi_provision.h:23-39
/** 从 NVS 载入配置；NVS 不可用时保留编译期默认值。setup() 中调用一次。 */
void provisionConfigLoad();
/** 返回当前内存中的配置（provisionConfigLoad() 之后有效）。 */
const WifiConfig &provisionConfig();
bool provisionConfigSave(const String &ssid, const String &password, const String &host, uint16_t port);
void provisionConfigClear();
```

注意每个函数上方都标了**调用时机**和**前置条件**——这是 C++ 里替代类型系统的唯一手段。

### 6.3 引脚与配置的唯一真相源

```cpp
// firmware/src/main.cpp:35-36
// LED 引脚统一从"硬件地图" board_pins.h 取，不要在各文件里各写各的
#define LED_PIN PIN_BUILTIN_LED
```

**禁止**在任何 `.cpp` 里出现裸 GPIO 数字。配置优先级写在头文件里：

```cpp
// firmware/include/wifi_provision.h:6-9
 * 配置来源优先级：
 *   1. NVS（namespace: fg_wifi）里存在 ssid 键 -> 用 NVS 的四项配置；
 *   2. 否则用 wifi_config.h 的编译期默认值 ...
 * NVS 里 ssid 为空串表示"用户主动清空"，必须阻止回落到编译期默认值。
```

### 6.4 踩过的坑必须写进代码

```cpp
// firmware/src/main.cpp:10-15
 * v0.2.1 修复（本次实战踩到的两个坑，都很有教学价值）：
 *   [坑1] SSID 必须逐字节完全匹配。Windows 显示的网络名可能比实际广播的 SSID
 *         多出后缀（本项目就多了个 " 5"），导致"扫描看得见却连不上"（原因码 201）。
 *   [坑2] 不能反复调用 WiFi.begin() 又同时开启 setAutoReconnect(true)，
 *         两者冲突会报 "STA clear config failed / ESP_ERR_WIFI_STATE"。
```

这是本仓库最强的工程习惯。**固件没有单元测试，注释就是回归测试**。

### 6.5 代码风格

| 项 | 规则 | 实例 |
|---|---|---|
| 函数 | camelCase，动词开头 | `readSensors`、`postReading`、`bh1750AutoRetry` |
| 宏 / 常量 | 全大写 | `FIRMWARE_VERSION`、`LED_PIN` |
| 私有函数 | 文件内 `static` 或 `_` 语义 | `sht30CRC` |
| 日志 | `Serial` 中文 + `[模块]` 前缀 | `[provision]`、`[WiFi]` |
| 版本 | `FIRMWARE_VERSION` 宏，每次上报携带 | `"0.6.1"` |

---

## 7. 跨端统一约定

### 7.1 命名对照

| 概念 | 后端 | Web | APP | 固件 |
|---|---|---|---|---|
| 函数 | `snake_case` | `camelCase` | `camelCase` | `camelCase` |
| 类型 | `PascalCase` | `PascalCase` | `PascalCase` | `PascalCase` 结构体 |
| 常量 | `UPPER_SNAKE` | `UPPER_SNAKE` | `UPPER_SNAKE` | `UPPER_SNAKE` |
| 文件 | `snake_case.py` | `PascalCase.tsx` / `camelCase.ts` | 同 Web | `snake_case.cpp` |
| 注释 | 中文 | 英文（迁移说明）+ 中文（业务） | 中文 | 中文 |

### 7.2 错误处理三段式

| 端 | 抛什么 | 兜底 |
|---|---|---|
| 后端 | `HTTPException(status, detail="中文")` | `main.py` 全局异常处理器统一包成 JSON |
| Web | `api.ts` 抛 Error，`store` 捕获后 `toast` | 视图渲染 `EmptyState`，**不塞假数据** |
| APP | Service 返回 `{ok, error}` 或抛错，屏幕层 `Alert` | `utils/resilience.ts` 提供错误分类与兜底格式化 |
| 固件 | 返回 `bool` / 错误码 | LED 闪烁节奏表达状态；`postReading` 返回 HTTP code 记日志 |

### 7.3 提交规范

唯一成文规范在 `CONTRIBUTING.md`：

```
<type>(<scope>): <subject>
type  : feat | fix | docs | style | refactor | perf | test | build | ci | chore | revert
scope : backend | web | app | firmware | infra | docs
subject: 中文动词开头，≤50 字
```

配套：分支 `feat/<scope>-<简述>`，生命周期 ≤2 周；只允许 Squash merge；PR ≤400 行；评审首响 24h 内。

---

## 8. 速查表：Do / Don't

| ✅ 应该 | ❌ 不应该 |
|---|---|
| 新功能新建 `api/endpoints/<功能>.py` | 往 `devices.py`（已 1227 行）继续堆 |
| Router 里 `Depends(get_db)` | Service 里 `SessionLocal()` |
| 权限挂 `dependencies=[...]` | 在函数体里 `if user.role != "admin"` |
| 跨模块复用的逻辑才抽 `services/` | 每个 endpoint 都配一个 service |
| Web 视图从 `store` 取数 | 视图里直接 `fetch` |
| 页面标题改 `routes.ts` | 在 Sidebar 和页面里各写一份标题 |
| 纯函数放 `utils/` 并配 `.test.ts` | 把可测逻辑写进组件里 |
| APP 颜色取 `theme/tokens` | 组件里写 `#ff4466` |
| 固件引脚取 `board_pins.h` | `.cpp` 里写 `digitalWrite(2, ...)` |
| 踩坑写进文件头注释 | 只在 commit message 里说一次 |

---

## 9. 为什么这样设计：优势与代价

### 9.1 优势

**① 改动局部化，PR 天然小。**
一个功能一个文件 → 修一个 bug 只碰一个文件。这与 `CONTRIBUTING.md` 的 "PR ≤400 行" 互相成全：**架构本身在鼓励小 PR**，而不是靠纪律硬压。

**② 删除功能 = 删除文件。**
按功能分包（`endpoints/devices.py`）而不是按技术分包（`controllers/` + `services/` + `daos/` 各加一个文件），下线一个功能不需要全仓库搜索残留。这是 package-by-feature 最被低估的收益。

**③ 零样板税。**
28 个模块、171 个路由、163 处 `Depends(get_db)`——如果加一层 Repository，等于凭空多出 171 个转调方法，且每个方法只做一件事：把参数透传给 `db.query`。**在 CRUD 占 80% 的体量下，仓储层是纯粹的负收益**。Active Record 让"查一次"就是一行。

**④ 可测性优先于对称性。**
项目没有追求"每层都有对应测试"，而是把**纯函数**抽出来单测：APP 的 10 个测试全打在 `utils/` 和 `services/` 的纯逻辑上（`apiBase.test.ts`、`provision.test.ts`、`deviceQr.test.ts`…），Web 的测试全打在 `selectors`/`util`/`format`/`model` 上。**投入产出比最高的地方才写测试**，这是工程判断，不是偷懒。

**⑤ 单一真相源消灭了整类 bug。**
`board_pins.h`（引脚）、`routes.ts`（标题/分组/图标）、`API_ENDPOINTS`（路径）、`theme/tokens`（颜色）、`ROUTES`（导航）——每个跨文件概念都只有一个定义点。这类 bug 的特征是"改了一处忘了另一处"，单一真相源让它无法发生。

**⑥ 显式优于隐式。**
APP 手写导航状态机而非引入 react-navigation，Web 手写 SVG 图表而非引入图表库，固件单文件而非拆十个类——**代价是样板，收益是没有黑盒**。出问题时能顺着代码读到底，不需要理解第三方框架的内部状态。

**⑦ 注释承载决策，而不只是描述。**
`main.cpp` 头部记录了两个真实踩坑，`apiBase.ts` 头注释说明了"为什么要脱离 RN"，`deps.py` 头注释宣告了"存量不重构"。**新人在这些注释里读到的是判断依据，不是 API 说明**——这是代码库能持续演进的真正原因。

### 9.2 代价与适用边界

诚实地说，这套设计不是免费的：

| 代价 | 具体表现 | 何时会反噬 |
|---|---|---|
| **文件膨胀** | `devices.py` 1227 行、`plants.py` 1020 行 | 单文件 >800 行后，IDE 跳转和 review 都变慢 |
| **事务边界散落** | 同一 endpoint 内多次 `db.commit()` | 出现跨表一致性需求时，回滚语义说不清 |
| **Session 来源三种并存** | `Depends(get_db)` / 参数传入 / 自建 `SessionLocal()` | 引入连接池调优或测试替身时踩坑 |
| **类型安全偏弱** | APP `strict: false` | 重构大范围改动时，TS 帮不上忙 |
| **无自动化门禁** | `.github/workflows` 为空 | 靠人肉执行 `npm run build` / `npm test`，容易漏 |

**适用边界**：这套架构适合 **1–3 人维护、业务以 CRUD + 少量领域计算为主、迭代速度快于架构演进**的项目。一旦满足以下任一条件，就该引入更重的抽象：

- 单模块文件 >800 行
- 出现跨模块事务
- 团队 >5 人且并行改动同一模块

### 9.3 演进路径（按收益排序）

不要推倒重来。按这个顺序做，每步都能独立上线：

1. **拆 `devices.py`**（收益最高、风险最低）：按角色已经拆了三个 Router，继续按子域拆成 `devices/readings.py`、`devices/alerts.py`、`devices/admin.py`。
2. **统一 Session 来源**：全部改成 `Depends(get_db)`，把 `email_service.py:26`、`sms_service.py:16` 的自建会话改成参数注入。
3. **把副作用函数改成"返回待写入事件"**：`_evaluate` / `evaluate_dryness` / `evaluate_environment` 改为纯函数返回事件列表，事务由 Router 统一 commit。这一步做完，预警规则才能真正单测。
4. **补 CI**：最小可用集是 `backend: ruff check` + `web: npm run typecheck && npm test` + `app: npm test`。
5. **最后**才考虑引入 Repository——且只对真正复杂的聚合（设备 + 读数 + 告警）引入，不要全局铺开。

---

## 10. 附：一页速记

```
后端  Router → (Service) → Model，SQL 写在 Router 里
Web   View → Store → api.ts，视图不 fetch
APP   Screen → Service → utils，纯逻辑必须可 node 测
固件  main.cpp 单循环，只有配网/身份独立成模块

四端共同点：
  按功能分包   ·  单一真相源   ·  纯函数优先   ·  注释写决策
```
