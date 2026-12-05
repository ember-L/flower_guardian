# 护花使者 (Flower Guardian)

你的掌上植物管家，让养花不再凭感觉。

[![Docker Compose](https://img.shields.io/badge/Docker-Compose-blue)](docker-compose.yml)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.109.0-green)](https://fastapi.tiangolo.com)
[![React Native](https://img.shields.io/badge/React-Native-0.74.6-blue)](https://reactnative.dev)

## 项目简介

护花使者是一款面向养花小白的智能植物管家应用。通过 AI 图像识别技术，帮助用户识别花卉、诊断病虫害，并提供科学的养护建议。

**Slogan**: 你的掌上植物管家，让养花不再凭感觉。

**目标用户**:
- 城市租房党、办公室白领（生活枯燥想养绿植，但没经验、没时间）
- 园艺爱好者、退休老人（侧重记录与分享）

## 技术栈

| 层级 | 技术 |
|------|------|
| 后端 | FastAPI + PostgreSQL |
| 管理后台 | Vite + React + TypeScript（静态站点） |
| 前端 | React Native (移动端) |
| CV模型 | YOLOv11 (双模型：植物识别 + 病虫害识别) |
| 模型部署 | ONNX Runtime (服务器端 + 边缘端) |
| AI大模型 | Qwen API |
| 部署 | Docker Compose |
| 硬件固件 | ESP32-S3 + PlatformIO (Arduino 框架) |

## 核心功能

### 1. 花卉识别
- 拍照识别、相册导入
- 一键生成"档案卡"
- 相似种对比功能

### 2. 养护百科
- 傻瓜式养护卡片
- 养护难度分级
- 关键指标可视化
- 避坑指南

### 3. 智能提醒
- 浇水、施肥、换盆、修剪提醒
- 环境校准（根据摆放位置自动调整浇水频率）
- 懒人模式（自动学习用户习惯）
- **推送通知**：多渠道推送（Expo Push / JPush / FCM / APNs）

### 4. 病症诊断
- 拍照识别病虫害
- AI 预诊初步判断
- 社区专家求助

### 5. 新手推荐
- 场景化问答推荐
- "养不死榜单"推荐

### 6. 养花日记
- 成长记录、打卡、分享
- 对比图功能
- 植物生命线生长曲线

### 7. 植物商城 (MVP)
- 商品浏览与购买
- 支持快递配送和到店自提
- 订单管理

## 项目结构

```
Flower_Guardian/
├── backend/                 # FastAPI 后端
│   ├── app/
│   │   ├── api/            # API 端点
│   │   │   └── endpoints/ # 用户、植物、商品、订单、提醒、日记、识别、诊断
│   │   ├── core/          # 核心配置
│   │   ├── db/            # 数据库
│   │   ├── models/        # 数据模型
│   │   ├── schemas/       # Pydantic 模型
│   │   └── services/     # 业务逻辑（识别服务）
│   ├── dataset/           # 数据集处理
│   ├── models/            # 训练好的模型文件
│   │   ├── plant/        # 植物识别模型
│   │   └── pest/         # 病虫害识别模型
│   ├── train/             # 模型训练
│   ├── Dockerfile
│   └── requirements.txt
├── web/                    # Vite + React 官网（/）与运营后台（/admin/）
├── firmware/               # ESP32-S3 固件（详见 firmware/README.md）
│   ├── src/main.cpp       # 主程序：WiFi 联网 + 传感器采集 + HTTP 上报
│   ├── include/           # board_pins.h 引脚地图、wifi_config.h 本地配置
│   ├── tools/             # 离线环境搭建脚本 + 串口调试工具
│   └── docs/              # 离线开发环境搭建记录
├── APP/                   # React Native 移动端（详见 APP/README.md）
│   ├── ios/              # iOS 配置
│   ├── android/          # Android 配置
│   ├── src/              # 源代码
│   └── package.json
├── docs/                   # 文档
│   └── plans/            # 技术规划文档
├── docker-compose.yml     # Docker 部署配置
└── DESIGN.md             # 设计文档
```

## 快速开始

### 环境要求

- Docker Engine 20.10+，以及 Docker Compose **v2**（`docker compose`，带空格的插件形式）。不推荐用 `docker-compose` 1.29.x：Docker Engine 25 起镜像 inspect 不再返回 `ContainerConfig`，v1 在重建已存在容器时会抛 `KeyError: 'ContainerConfig'`。
- Python 3.11+
- Node.js 18+ (本地开发)
- Xcode (iOS 开发)
- Android Studio (Android 开发)

### 使用 Docker Compose 启动

根目录的 `docker-compose.yml` 启动 `web`（Nginx）、`backend`（FastAPI）和 `db`（PostgreSQL 16）。Web 镜像在构建时编译官网和运营后台，并在同一入口转发 API、WebSocket 和后端静态资源。后端默认使用 CPU 版 PyTorch。

```bash
cp -n .env.compose.example .env
# 运行三次 openssl rand -hex 32，将三个独立的值填入 .env 的对应项
chmod 600 .env
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

| 地址 | 内容 |
| --- | --- |
| <http://localhost:8000/> | 官网 |
| <http://localhost:8000/admin/> | 运营后台，新数据库使用 `admin` 和 `ADMIN_INITIAL_PASSWORD` 登录 |
| <http://localhost:8000/docs> | FastAPI 接口文档 |
| <http://localhost:8000/health> | 健康检查和模型加载状态 |

- 默认入口绑定 `127.0.0.1`，API 和数据库只在 Compose 网络内监听。用 `.env` 中的 `WEB_PORT` 更改入口端口，避免使用 Vite 开发端口 `4177`。公网部署请通过 HTTPS 反向代理访问此入口。
- 直接用公网 IP 访问：把 `WEB_BIND_ADDRESS` 改成 `0.0.0.0`，`WEB_PORT` 改成 `80`，再放通云厂商安全组和本机防火墙的 80 端口。`docker compose ps` 里 `PORTS` 列应显示 `0.0.0.0:80->80/tcp`；若仍显示 `127.0.0.1:8000->80/tcp`，说明改动没生效，检查 `.env` 是否在运行 `docker compose` 的目录下。
- **只有 web 端口对外发布，backend 的 8000 不映射到宿主机。** 因此 App/小程序/固件里的接口地址要写 web 入口（如 `http://124.223.106.111`，默认 80 端口），不要写 `http://<IP>:8000` —— 那个端口在宿主机上根本没有监听。nginx 已把 `/api`、`/ws`、`/static`、`/models`、`/docs`、`/health` 转发到 `backend:8000`（见 `web/nginx.conf`）。确实需要直连后端时，给 backend 服务加 `ports: ["8000:8000"]`，但要清楚这会把无鉴权的设备上报接口直接暴露到公网。
- 数据库、上传照片、植物图片、花盆封面和上传模型使用命名卷。`docker compose down` 保留数据，`docker compose down -v` 会删除这些卷。固件从宿主机 `backend/firmware_images/` 只读挂载。
- 首次启动会初始化一套 PostgreSQL 数据。已有部署请先备份数据库和上传文件，再将数据迁移到新卷。`ADMIN_INITIAL_PASSWORD` 只在创建 `admin` 时生效。已有数据库中的管理员密码保持原值，数据库密码也需在 PostgreSQL 中更新后才能更换 `.env` 中的值。
- 第三方服务所需的环境变量可以加到 `.env`。如果后端启动失败，运行 `docker compose logs -f backend db`。代码更新后用 `docker compose up -d --build --wait` 重建服务。

#### 报错 `KeyError: 'ContainerConfig'`

出现在 `docker-compose`（v1，Python 实现）执行 `up` 并重建已有容器时，属于 v1 与 Docker Engine 25+ 的不兼容，与本项目的配置无关。两种处理：

```bash
# 方案一（推荐）：装 Compose v2 插件，之后统一用 "docker compose"
# 注意：Ubuntu 自带的 apt 源里没有 docker-compose-plugin，
# 必须先配好 Docker 官方源，或者直接下载单文件二进制：
sudo mkdir -p /usr/libexec/docker/cli-plugins
sudo curl -SL --max-time 300 \
  https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 \
  -o /usr/libexec/docker/cli-plugins/docker-compose
sudo chmod +x /usr/libexec/docker/cli-plugins/docker-compose
docker compose version

# 方案二（临时）：让 v1 不要走"重建已有容器"的代码路径
docker-compose down      # 只删容器，命名卷 pgdata/uploads 等保留
docker-compose up -d
```

若 GitHub 直连超时，把下载地址换成 `https://ghfast.top/` 或 `https://gh-proxy.com/` 前缀的镜像地址。ARM 服务器把文件名里的 `x86_64` 换成 `aarch64`。Compose v2 要求 Docker Engine 20.10+；`docker version` 显示引擎过旧时，改装较老的 Compose（如 `v2.24.7`）。

`down` 不加 `-v` 不会删除命名卷，数据库和上传文件都还在。执行前可用 `docker volume ls | grep flower` 确认卷名。

#### backend 一直 unhealthy，web 不启动

`docker compose up` 报 `dependency failed to start: container ...-backend-1 is unhealthy` 时，先跑只读自检脚本，它不会拉镜像、不会重建容器、不会碰数据卷：

```bash
bash deploy/diagnose.sh
```

脚本会打印 compose 解析出的绑定地址、三个容器的 State/Health/RestartCount、各自最近 200 行日志、内存磁盘余量，以及 backend 到 `db:5432` 的连通性。

按输出对号入座：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `oom=true` 或 `exit=137` | 内存不足，pip 装 torch 或加载 YOLO 时被杀 | 升到 4GB 内存，或加 2GB swap |
| 日志有 `password authentication failed` | `.env` 的 `POSTGRES_PASSWORD` 与已有 `pgdata` 卷里初始化的密码不一致 | 改回原密码；确需更换先在 psql 里 `ALTER USER` |
| 日志卡在建表 / `create_all` | 数据库没就绪 | 先确认 db 容器 healthy，再 `docker compose up -d backend` |
| 日志停在加载模型，无报错 | CPU 上加载两个 19MB YOLO 权重，属正常冷启动 | 等 3-5 分钟，healthcheck 窗口已放宽到 5 分钟 |
| `ModuleNotFoundError: No module named 'scripts'` | 旧镜像没有 COPY `backend/scripts`，而 `app/api/endpoints/admin_qr.py` 在导入期就要用 | 重新构建后端镜像：`docker compose build backend` |

backend 的启动顺序是：导入即建表并跑 6 段列迁移 → 导入路由时同步加载 `plant.pt`/`pest.pt` → lifespan 里播种数据 → 最后才监听 8000。所以 `/health` 能返回 200 时，进程已经完整起来了。

#### 构建源加速（可选）

镜像构建默认走国内源：Debian APT 用清华镜像，PyPI 用清华镜像，PyTorch CPU 轮子用 CERNET 镜像，npm 用 npmmirror。需要切换时在 `.env` 中覆盖下列变量，`docker compose` 会自动读取：

| 变量 | 默认值 |
| --- | --- |
| `APT_MIRROR` / `APT_SECURITY_MIRROR` | 清华 `debian` / `debian-security` |
| `PIP_INDEX_URL` | 清华 PyPI |
| `TORCH_INDEX_URL` | CERNET PyTorch CPU 轮子 |
| `NPM_REGISTRY` | npmmirror |
| `PYTHON_IMAGE` / `NODE_IMAGE` / `NGINX_IMAGE` / `POSTGRES_IMAGE` | 官方 Docker Hub 标签 |

`docker-compose.yml` 用 `version: "2.4"`，并且只使用 docker-compose v1 与 `docker compose` v2 都支持的字段：不写顶层 `name:`，也不依赖顶层 `x-` 扩展字段（日志限制在三个服务里各写一份）。因此在 v1.27+ 和 v2 下都能解析；v2 会打印 version 已废弃的 warning，属预期提示。若 v1 版本低于 1.27 报 `Version "2.4" is not supported`，把版本改成 `"2.3"` 即可。

基础镜像仍从 Docker Hub 拉取。要加速这一层，可给 Docker 引擎配置 `registry-mirrors`（示例见 `deploy/docker-daemon.json.example`；Docker Desktop 在 Settings → Docker Engine 中修改），或把四个镜像变量改成镜像站地址（例如 `docker.m.daocloud.io/library/python:3.11-slim-bookworm`）。修改引擎配置后需重启 Docker。

PyTorch 轮子镜像缺失对应版本时会自动回退到 `download.pytorch.org`，构建不会因单一镜像不可用而中断。

### 本地开发

#### 后端

```bash
cd backend

# 创建虚拟环境
python -m venv venv
source venv/bin/activate  # Linux/Mac
# venv\Scripts\activate   # Windows

# 安装依赖
pip install -r requirements.txt

# 运行服务
uvicorn app.main:app --reload --port 8000
```

#### 移动端 APP（详见 [APP/README.md](APP/README.md)）

```bash
cd APP

# 安装依赖
npm install

# 开发调试
npm start              # 启动 Metro 开发服务器
npx expo start        # 或使用 Expo 启动

# 运行 APP
npx expo run-ios       # iOS
npx expo run-android   # Android

# 查看可用模拟器
xcrun simctl list devices available
```

#### 管理后台 (Web)

```bash
cd web

# 安装依赖
npm install

# 运行开发服务器
npm run dev
```

官网地址: http://127.0.0.1:4177/
管理后台地址: http://127.0.0.1:4177/admin/

## APP 打包

详细打包说明请查看 [APP/README.md](APP/README.md#-打包发布)

### 快速打包

```bash
cd APP

# Android 调试 APK（无需签名）
npx expo run:android

# Android 发布版 APK / AAB（标准发布流程，产物可直接分发）
cd android
./gradlew assembleRelease     # → app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease       # → app/build/outputs/bundle/release/app-release.aab

# iOS 真机（免费 Apple ID 即可出包，签名由 Xcode 自动管理）
cd .. && npx expo run:ios --device
```

Android release 包不需要 EAS、不需要 Expo 账号、不需要任何云服务。有 `android/keystore.properties` 时用正式密钥签名，没有时自动退回 debug 签名（能装能跑，不能上架）。`versionCode` 写死在 `android/app/build.gradle:95`，每次发版要手动加一，否则手机上装不上。

### APP 连接后端配置

API 地址不改源码，在 `APP/.env.local`（优先）或 `APP/.env` 里设置，构建时内联进 JS bundle：

```bash
# 纯 origin：不带 /api，也不带尾斜杠
EXPO_PUBLIC_API_BASE_URL=http://124.223.106.111
# 仅在自动推导主机时生效，默认 8000
EXPO_PUBLIC_API_PORT=8000
```

优先级：`EXPO_PUBLIC_API_BASE_URL` > 运行 Metro 的电脑 IP > `APP/src/services/config.ts:13` 的兜底地址。改了要重启 Metro（`npx expo start -c`），release 包必须重新构建。

| 运行环境 | API 地址 |
|---------|----------|
| 部署在云服务器 | 写 web 入口，如 `http://124.223.106.111`（默认 80 端口）。**不要写 `:8000`**，backend 的 8000 不映射到宿主机 |
| iOS 模拟器 | 自动取 Mac 局域网 IP，或显式指定 |
| iOS 真机 | 同上；后端是明文 HTTP 时必须放行 ATS，见下 |
| Android 模拟器 | 自动把 `localhost` 换成 `10.0.2.2` |
| Android 真机 | 自动取电脑局域网 IP，或后端实际 IP/域名 |

明文 HTTP 开关在两个平台的**原生工程**里，改 `app.json` 不生效（那只在 `expo prebuild` 时写一次，而本项目直接使用已提交的 `ios/`、`android/` 工程）：

- **Android**：`APP/android/app/src/main/AndroidManifest.xml:18` 的 `android:usesCleartextTraffic="true"`，release 包同样继承，默认就能连 HTTP。
- **iOS**：`APP/ios/app/Info.plist` 的 `NSAppTransportSecurity`。**iOS 10 起，字典里只要出现 `NSAllowsLocalNetworking`，`NSAllowsArbitraryLoads` 就会被系统忽略并按 `NO` 处理**，必须删掉前者、改用 `NSExceptionDomains` 精确放行后端 IP（配网热点 `192.168.4.1` 也要单独列出）。改完要重新编译安装，热更新无效。

## API 端点

### 用户认证
| 端点 | 描述 |
|------|------|
| `POST /api/users/register` | 用户注册 |
| `POST /api/users/login` | 用户登录 |
| `GET /api/users/me` | 获取当前用户 |
| `PUT /api/users/me` | 更新用户信息 |
| `POST /api/users/push-token` | 注册推送 Token |

### 植物管理
| 端点 | 描述 |
|------|------|
| `GET /api/plants` | 获取植物列表 |
| `GET /api/plants/{id}` | 获取植物详情 |
| `GET /api/plants/my` | 获取我的植物 |
| `POST /api/plants/my` | 添加我的植物 |
| `DELETE /api/plants/my/{id}` | 删除我的植物 |

### 智能推荐
| 端点 | 描述 |
|------|------|
| `POST /api/recommend` | 获取新手推荐 |

### 图像识别（CV模型）
| 端点 | 描述 |
|------|------|
| `POST /api/recognition/plant` | 植物识别 |
| `POST /api/recognition/full` | 完整识别（植物+病虫害） |
| `POST /api/diagnosis/pest` | 病虫害识别 |
| `POST /api/diagnosis/full` | 完整诊断（含建议） |

### AI对话与天气
| 端点 | 描述 |
|------|------|
| `POST /api/ai/chat` | AI 植物医生对话 |
| `POST /api/weather/tips` | 获取天气和AI小贴士 |

### 养花日记
| 端点 | 描述 |
|------|------|
| `GET /api/diaries` | 获取日记列表 |
| `POST /api/diaries` | 创建日记 |
| `PUT /api/diaries/{id}` | 更新日记 |
| `DELETE /api/diaries/{id}` | 删除日记 |

### 商品与订单
| 端点 | 描述 |
|------|------|
| `GET /api/products` | 获取商品列表 |
| `GET /api/cart` | 获取购物车 |
| `POST /api/cart/items` | 添加到购物车 |
| `POST /api/orders` | 创建订单 |
| `GET /api/orders` | 我的订单列表 |

## 环境变量

后端环境变量（位于 `backend/.env`）：

| 变量 | 描述 | 示例 |
|------|------|------|
| `DATABASE_URL` | PostgreSQL 连接字符串 | `postgresql://user:pass@localhost:5555/flower_guardian` |
| `SECRET_KEY` | JWT 密钥 | `your-secret-key-change-this-in-production` |
| `ALGORITHM` | JWT 算法 | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token 过期时间 | `30` |
| `SMTP_HOST` | SMTP 服务器 | `smtp.qq.com` |
| `SMTP_PORT` | SMTP 端口 | `587` |
| `SMTP_USER` | SMTP 用户名 | `your-email@qq.com` |
| `SMTP_PASSWORD` | SMTP 密码 | `your-smtp-password` |
| `DASHSCOPE_API_KEY` | 阿里云 DashScope API Key（AI对话） | `sk-xxxxxxxx` |
| `HEFENG_KEY` | 和风天气 API Key（首页天气） | `xxxxxxxx` |
| `JPUSH_APP_KEY` | 极光推送 App Key | `xxxxxxxx` |
| `JPUSH_MASTER_SECRET` | 极光推送 Master Secret | `xxxxxxxx` |

### API Key 申请

#### 1. 阿里云 DashScope（AI对话、问诊）
1. 访问 https://dashscope.console.aliyun.com/
2. 注册/登录阿里云账号
3. 在"API-KEY管理"创建 API Key
4. 将 Key 添加到 `.env` 文件：`DASHSCOPE_API_KEY=sk-xxx`

#### 2. 和风天气（首页天气小贴士）
1. 访问 https://dev.qweather.com/
2. 注册/登录
3. 创建应用获取 API Key
4. 将 Key 添加到 `.env` 文件：`HEFENG_KEY=xxx`

> **注意**：国内免费版 API 有调用次数限制，生产环境建议购买付费版

#### 3. 极光推送（JPush）

1. 访问 https://www.jiguang.cn/ 注册账号
2. 创建应用获取 App Key 和 Master Secret
3. 将凭证添加到 `.env` 文件

## 推送通知

### 推送方式

| 方式 | 说明 | 适用场景 |
|------|------|----------|
| **Expo Push** | 直接向设备发送推送 | 主要方式 |
| **JPush** | 通过极光服务推送 | 备选方式 |
| **FCM** | Firebase Cloud Messaging | Android 设备 |
| **APNs** | Apple Push Notification | iOS 设备 |

### 推送时间

| 任务 | 执行时间 | 功能 |
|------|----------|------|
| `send_daily_reminders` | 每日 09:00 | 发送当天到期提醒 |
| `send_overdue_reminders` | 每3小时 | 发送已逾期提醒 |

### 推送消息示例

**每日提醒**:
```
标题: 🌱 养护提醒
内容: 您的植物："绿萝"需要浇水，"吊兰"需要施肥，快去看看吧！
```

**逾期提醒**:
```
标题: ⚠️ 提醒逾期
内容: 以下植物还未养护："绿萝"需要浇水，不要忘记哦！
```

### 手动测试推送

```bash
cd backend

# 发送每日提醒
python3 -c "from app.tasks.reminder_tasks import send_daily_reminders; import asyncio; asyncio.run(send_daily_reminders())"

# 发送逾期提醒
python3 -c "from app.tasks.reminder_tasks import send_overdue_reminders; import asyncio; asyncio.run(send_overdue_reminders())"

# SSE 测试推送（需要用户已连接 SSE）
python3 -c "from app.tasks.reminder_tasks import test_sse_push; import asyncio; asyncio.run(test_sse_push(user_id=2))"

# 查看当前连接状态
python3 -c "from app.tasks.reminder_tasks import test_all_connections; import asyncio; asyncio.run(test_all_connections())"
```

> **注意**：
> - 推送需要用户已登录 App
> - SSE 推送需要 APP 在前台运行并保持连接

## 管理员设置

要创建管理员用户，需要将用户的 `role` 字段设置为 `admin`：

```python
# 在数据库中手动更新
from app.core.database import get_db
from app.models.user import User

db = next(get_db())
user = db.query(User).filter(User.username == "admin").first()
user.role = "admin"
db.commit()
```

## CV 模型架构

项目采用**双 YOLO 模型架构**：

| 模型 | 功能 | 支持类别 |
|------|------|----------|
| 植物识别模型 | 识别常见室内植物、花卉、蔬菜 | 47 类别 |
| 病虫害识别模型 | 识别病虫害、生理性病害 | 昆虫、病害、生理障碍 |

### 模型训练

```bash
# 训练植物识别模型
python backend/train/train_plant.py

# 训练病虫害识别模型
python backend/train/train_pest.py

# 导出为 ONNX 格式
python backend/train/export_onnx.py --type all
```

详细说明见：[CV 模型使用指南](docs/plans/2026-03-10-cv-model-usage-guide.md)

## 硬件固件 (ESP32-S3)

项目配套的 ESP32-S3-N16R8 硬件终端，负责采集花盆环境数据并通过 WiFi 上报。

**核心能力**：
- 连接 2.4GHz WiFi（带超时重连与断开原因码诊断）
- NTP 网络校时（阿里云 NTP）
- 采集土壤湿度（电容式 ADC，含 auto 标定与未接线自动回退模拟值）、土壤温度（模拟值，待接 DS18B20）、光照（BH1750）；SHT30 空气温湿度驱动已实现但尚未接入主循环
- 每 10 秒 HTTP POST 上报一次，LED 闪烁节奏表示运行状态
- 串口调试命令：scan / pins / adc / cal air / cal water / cal show / help

**关键引脚**：

| 器件 | 引脚 | 说明 |
|------|------|------|
| 板载 LED | GPIO48 | 状态指示 |
| 光照 BH1750 | SDA=GPIO41 / SCL=GPIO42 | I2C 地址 0x23 或 0x5C，与 OLED/SHT30 共用总线 |
| 空气温湿度 SHT30 | SDA=GPIO41 / SCL=GPIO42 | I2C 地址 0x44 或 0x45 |
| 土壤湿度 | GPIO2 | 电容式模块 AOUT，必须用 ADC1（GPIO1~10） |
| 麦克风 INMP441 | WS=4 / SCK=5 / SD=6 | I2S 音频输入（预留） |
| 功放 MAX98357 | DIN=7 / BCLK=15 / LRC=16 | I2S 音频输出（预留） |

**快速开始**：

```bash
cd firmware
cp include/wifi_config.h.example include/wifi_config.h   # 填入 WiFi 与服务器地址
pio run                                                   # 编译
pio run -t upload --upload-port COM7                      # 烧录（走 CH343 那个 Type-C 口）
pio device monitor                                        # 串口查看日志（115200）
```

> ⚠️ 当前固件上报的目标接口 `/api/devices/{DEVICE_CODE}/readings` 尚未在后端 `backend/app` 中实现，
> 上报会失败（LED 急促闪三下）。详见 [firmware/README.md](firmware/README.md) 的「已知问题」。

> ⚠️ 本款板子有**两个 Type-C 口**：只有标 "COM" 的那个（CH343 芯片）能烧录；插原生 USB 口会报
> `Failed to connect to ESP32-S3: No serial data received`。

完整说明见 [firmware/README.md](firmware/README.md)，
国内网络无法访问 PlatformIO 下载服务器的离线搭建方案见 [firmware/docs/离线环境搭建.md](firmware/docs/离线环境搭建.md)。

## 配色方案

- **主色调**: `#e94b52` (珊瑚红)
- **辅助色**: 清新绿 + 暖木色/米黄色

## 设计文档

- [推送通知功能设计](docs/push-notification-design.md)
- [新手推荐页面与植物百科完善设计](docs/plans/2026-03-12-recommendation-screen-design.md)
- [新手推荐页面实施计划](docs/plans/2026-03-12-recommendation-implementation.md)

## License

MIT License

---

*文档最后更新：2026-11-13*
