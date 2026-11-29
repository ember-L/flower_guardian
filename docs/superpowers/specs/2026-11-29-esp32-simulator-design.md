# ESP32 网页模拟器 设计文档（短）
日期: 2026-11-29 · 状态: 待确认

## 意图
没有真实硬件在手时，用网页模拟 ESP32 花盆设备向 FastAPI 上报传感器数据，
随时新建花盆、触发告警/浇水提示，并让现有前端（mobile 监控页、管理后台、App）直接看到数据。
用途: 开发调试与答辩演示。

## 方案取舍（Approaches）
1. **浏览器模拟 + 独立 Flask 托管页面（用户选定）**：新建 simulator/ Flask 服务只负责托管网页；
   模拟逻辑全在浏览器 JS，直接 POST 到 FastAPI（CORS 已 allow_origins=["*"]，无跨域障碍）。
   FastAPI 与现有前端零改动。
2. 嵌入 FastAPI（如 /api/devices/simulator，同 mobile 页模式）：少一个服务，但用户明确要独立 Flask，弃。
3. 后端常驻模拟任务：关页面仍上报，但要给 FastAPI 加任务与启停接口，用户已选浏览器侧，弃。

## 结构（我的决定，可纠正）
- 新目录 `simulator/`：`app.py`（Flask，仅托管页面）+ `templates/index.html`（单文件页面，内联 CSS/JS）。
- 运行: `/opt/anaconda3/bin/python simulator/app.py`（anaconda 已有 flask 3.0.0，**不新建 venv、不装依赖**），
  监听 0.0.0.0:5001，局域网手机可访问。
- 页面顶部可配置 FastAPI 地址，默认 `http://<当前主机名>:8000`，带连通性测试按钮。

## 功能
- 花盆卡片：新建（自动编号 FG-SIM-xxxx + 植物名/位置，可改）；每盆独立 启动/停止 自动上报，
  周期默认 10 秒（与固件一致，可调 2–60s）；数值在合理区间平滑漂移（随机游走+均值回归）。
- 上报报文对齐固件 0.5.0（firmware/src/main.cpp:612-614）:
  soil_moisture / soil_temp / light_lux / firmware="0.5.0-sim" / ip_address（模拟值）；
  air_temp / air_humidity 为可选开关（默认关，当前硬件未接）。
- 场景预设（每盆）: 正常 / 干旱(湿度<30) / 浇多了(>70) / 光照不足(白天<500lx) /
  传感器故障(light_lux=null) / 离线(停止发送)——用于触发后端阈值告警与 need_water。
- 手动模式：滑杆设定各值，"立即发送一条"。
- 展示：每盆发送日志（时间/HTTP状态）、从 GET /api/devices 拉取的后端最新读数与在线状态；
  链接到 /api/devices/mobile 监控页与管理后台。
- 花盆列表存 localStorage（刷新不丢）；自动上报刷新后默认停止。

## 目标 / 非目标 / 反目标
- 目标: 零后端改动、随时建盆、数据在现有前端可见、可演示告警链路。
- 非目标: 不改 FastAPI/App/小程序/管理后台；不做设备认证；不做后端常驻模拟。
- 反目标: 不冒充真实设备——编号统一 FG-SIM- 前缀、固件号带 -sim 后缀，与真机 FG-ESP32-001 区分；
  删除花盆仅删本地卡片（后端设备记录保留，可用管理后台删除）。

## 留给实现者
页面视觉风格、漂移算法参数、日志条数上限等细节自行决定；验收以"新建→自动上报→mobile 页可见→干旱场景触发告警"链路为准。
