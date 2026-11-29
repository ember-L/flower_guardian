# ESP32 网页模拟器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 浏览器里模拟 ESP32 花盆向 FastAPI 上报传感器数据，随时新建花盆、触发告警，现有前端零改动即可看到数据。

**Architecture:** 新建 simulator/ 目录：Flask(app.py) 仅托管单文件页面 templates/index.html（内联 CSS/JS）；模拟逻辑全在浏览器，直接 POST 到 FastAPI（CORS 已 allow_origins=["*"]）。数据经现有 POST /api/devices/{code}/readings 入库，mobile 监控页/管理后台自然可见。

**Tech Stack:** Flask 3.0.0（/opt/anaconda3/bin/python 自带，不装依赖）、原生 JS + fetch + localStorage。

**Spec:** docs/superpowers/specs/2026-11-29-esp32-simulator-design.md

## Global Constraints

- 运行解释器固定 /opt/anaconda3/bin/python；不新建 venv、不安装任何依赖。
- Flask 监听 0.0.0.0:5001；只托管页面，不做数据代理。
- 不修改 backend/、APP/、web/、weixin/、firmware/ 任何文件。
- 设备编号统一前缀 FG-SIM-；firmware 字段固定 "0.5.0-sim"。
- 页面为单文件 templates/index.html，内联 CSS/JS，无外部 CDN 依赖。
- 上报报文对齐固件 firmware/src/main.cpp:612-614：soil_moisture、soil_temp（%.1f 一位小数）、light_lux（数值或 null）、firmware、ip_address；air_temp/air_humidity 仅当用户打开可选开关时附带。
- FastAPI 地址默认 `${location.protocol}//${location.hostname}:8000`，页面顶部可改。
- 后端事实：POST /api/devices/{code}/readings 无鉴权、首次自动建档；在线窗口 ONLINE_WINDOW_SECONDS=60；干旱阈值 30、涝阈值 70；光照告警仅本地时间 06:00–20:00。

## Review Focus

1. FastAPI 不可达/地址填错：发送失败要在该盆日志显示错误（网络错误/非2xx），页面不崩，下个周期继续尝试。
2. 刷新页面：花盆从 localStorage 恢复，但自动上报一律默认停止（防无人值守刷数据）。
3. 编号冲突：新建 FG-SIM-xxxx 不得与已有花盆（含 localStorage 里的）重复。
4. 传感器故障场景必须发 light_lux:null（不是 0），后端接受 null 且不产生光照告警。
5. 离线场景停止发送后，约 60 秒后端判定离线（online=false），页面状态区能反映。

---

### Task 1: Flask 托管服务

**Files:**
- Create: `simulator/app.py`
- Create: `simulator/templates/index.html`（占位页，Task 2 整体替换）

**Interfaces:**
- Produces: `GET /` 返回 index.html（200）；`python simulator/app.py` 启动于 0.0.0.0:5001。占位页含文本标记 `ESP32 模拟器`。

- [x] **Step 1: 写 app.py 与占位页**

app.py：`from flask import Flask, render_template`；`app = Flask(__name__)`；`@app.get("/")` 返回 `render_template("index.html")`；`if __name__ == "__main__": app.run(host="0.0.0.0", port=5001)`。占位 index.html 只需 `<title>ESP32 模拟器</title>` 与同名 h1。

- [x] **Step 2: 启动并验证**

Run: `/opt/anaconda3/bin/python simulator/app.py`（后台），然后 `curl -s http://127.0.0.1:5001/ | grep "ESP32 模拟器"`
Expected: 命中标记，HTTP 200。

- [x] **Step 3: Commit**

```bash
git add simulator/app.py simulator/templates/index.html
git commit -m "feat(simulator): flask host for esp32 web simulator"
```

### Task 2: 页面核心——花盆管理、手动发送、日志

**Files:**
- Modify: `simulator/templates/index.html`（整体替换占位页）

**Interfaces:**
- Consumes: Task 1 的 `GET /`。
- Produces（Task 3 依赖的精确名字）:
  - localStorage 键 `fg_sim_pots_v1`，值为盆数组；盆对象 `{code, plantName, location, intervalSec, scenario, values:{soil_moisture, soil_temp, light_lux}, airEnabled, air:{air_temp, air_humidity}}`。
  - `buildPayload(pot) -> object`：一位小数 rounding；scenario==="fault" 时 light_lux=null；airEnabled 时附 air_temp/air_humidity；恒带 firmware:"0.5.0-sim"、ip_address（模拟值，如 "10.0.0."+序号）。
  - `sendReading(pot) -> Promise<void>`：POST `${baseUrl}/api/devices/${pot.code}/readings`，结果（时间/状态码或网络错误）追加到该盆日志（每盆最多保留 50 条）。
  - `baseUrl`：顶部输入框，默认 `${location.protocol}//${location.hostname}:8000`，改动即存 localStorage 键 `fg_sim_base_url`。
  - `newPotCode() -> string`：FG-SIM- + 4 位随机数字/字母，与现有盆查重。

- [x] **Step 1: 实现页面核心**

单文件内联 CSS/JS。顶部：FastAPI 地址输入 + "测试连接"按钮（GET `${baseUrl}/api/devices，显示成功/失败）+ 链接到 `${baseUrl}/api/devices/mobile`。主体：新建表单（植物名/位置，编号自动生成可改）+ 花盆卡片列表。每卡片：编号/植物名/位置、三个滑杆（湿度0-100、土温0-40、光照0-100000）与当前值、空气温湿度可选开关（默认关，打开后显示两个滑杆并随报文附带）、"立即发送"按钮、发送日志区、删除按钮（仅删本地，confirm 提示后端记录保留）。盆状态变化即写 localStorage。视觉风格自定，深色或浅色均可，移动端可用。

- [x] **Step 2: 浏览器验证（用 webapp-testing 技能或等效浏览器工具）**

打开 http://127.0.0.1:5001：新建一盆 → 点"立即发送" → 日志显示 201/200；`curl -s http://127.0.0.1:8000/api/devices | grep FG-SIM-` 命中该编号。刷新页面 → 花盆仍在。把地址改成 http://127.0.0.1:9 （不可达）再发送 → 日志显示网络错误且页面不崩（Review Focus 1）。
Expected: 全部符合。

- [x] **Step 3: Commit**

```bash
git add simulator/templates/index.html
git commit -m "feat(simulator): pot management, manual send, per-pot log"
```

### Task 3: 自动上报引擎、场景预设、后端状态

**Files:**
- Modify: `simulator/templates/index.html`

**Interfaces:**
- Consumes: Task 2 的 `buildPayload`、`sendReading`、盆对象与 localStorage 键。
- Produces:
  - 每盆 `startAuto(pot)`/`stopAuto(pot)`：setInterval 周期 pot.intervalSec（2–60，默认10），tick 内先漂移再 sendReading；定时器句柄存内存 Map（不入 localStorage）。
  - `drift(pot)`：values 向场景目标均值回归 `v += (target-v)*0.15 + (Math.random()-0.5)*jitter`，clamp 湿度0-100/土温5-40/光照0-100000；jitter 湿度2/土温0.4/光照800。
  - 场景目标：normal{湿度45,土温22,光照8000}、dry{湿度18}、overwatered{湿度82}、lowlight{光照200}、fault{light_lux=null}、offline{停止定时器}。光照目标仅在本地时间 06:00–20:00 生效，夜间光照趋 0（与后端告警窗口一致）。
  - 状态轮询：每 5 秒 GET `${baseUrl}/api/devices`，按 code 匹配显示 online 与最新读数（湿度/土温/光照/last_seen）。

- [x] **Step 1: 实现引擎与场景 UI**

每卡片加：场景下拉（正常/干旱/浇多了/光照不足/传感器故障/离线）、周期输入（2-60s）、启动/停止按钮、后端状态区（在线徽标+最新读数）。切换场景立即把 values 拉向目标（干旱/浇多了直接设为目标值以便立刻触发告警）；选"离线"即 stopAuto。刷新后所有盆默认停止（Review Focus 2）。

- [x] **Step 2: 端到端验证**

启动自动上报（周期2s）→ `curl -s http://127.0.0.1:8000/api/devices` 该盆 latest 非 null 且 online=true；切"干旱"→ 数秒内 `curl -s http://127.0.0.1:8000/api/device-alerts`（如需鉴权则用 admin/admin123 登录取 token）出现该盆 dry 告警，或 latest.need_water=true；切"传感器故障"→ 抓包/日志确认 light_lux:null（Review Focus 4）；切"离线"→ 等 60s 后 online=false（Review Focus 5）。打开 `${baseUrl}/api/devices/mobile` 确认模拟盆可见。
Expected: 链路全通。

- [x] **Step 3: Commit**

```bash
git add simulator/templates/index.html
git commit -m "feat(simulator): auto-report engine, scenario presets, backend status"
```
