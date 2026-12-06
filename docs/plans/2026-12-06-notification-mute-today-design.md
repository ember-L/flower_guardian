# 通知「今日不再提醒」按钮设计（2026-12-06）

## 背景

传感器越界、长期缺水/环境预警现在都会弹通知。用户不希望在已经看到、已经去处理的情况下被同一天重复打扰，希望在通知上直接点一个「今日不再提醒」。

User said (m02483, verbatim): "/using-superpowers 请在通知的时候添加今日不再提醒的按钮"

## 目标

1. 设备告警类通知（立即预警 + 长期预警）的横幅上出现一个「今日不再提醒」按钮。
2. 点击后，当天剩余时间不再收到这类通知——**包括 App 在后台/锁屏时的远程推送**。
3. 次日 00:00 自动恢复，无需用户手动打开开关。

## 非目标

- 不做自定义静音时长（今天/自定义小时数），只做「今天」。
- 不改用户自己设的养护提醒（浇水/施肥/修剪）——那不是预警。
- 不做通知中心里的静音开关 UI（本轮只做通知按钮）。
- 不改管理后台。

## 方案

### 一、按钮

用 expo-notifications 的通知分类（category）：

- 启动时 `setNotificationCategoryAsync("alert_actions", [{ identifier: "mute_today", title: "今日不再提醒", options: { opensAppToForeground: true } }])`。
- 本地通知在 `triggerNotification` 里给告警类 data（`device_alert` / `plant_dryness` / `plant_environment`）加 `categoryIdentifier: "alert_actions"`；普通提醒不加。
- 后端 Expo 推送在 payload 里加 `"categoryId": "alert_actions"`（Expo Push 的 iOS 分类字段），这样锁屏的远程推送也有按钮。
- 点击回调写在 `addNotificationResponseReceivedListener`（现在是空实现）：识别 `actionIdentifier === "mute_today"`。`opensAppToForeground: true` 是刻意选择——App 被杀掉时后台动作不会执行 JS，只有把 App 唤到前台才能可靠落库。

### 二、静音范围与生效层

**后端生效**（关键）：新增 `users.alert_muted_until`（DateTime，可空）。

- 新端点 `POST /api/users/alert-mute`，body `{ muted_until: ISO 时间 | null }`；传 null 为手动取消。
- `_push_new_alerts`（立即预警）：owner 的 `alert_muted_until > now` 时**跳过 WS 与 Expo 推送**，告警仍然照常入库（后台列表、花园页报告不受影响）。
- `send_pending_dryness_alerts`（长期预警轮询）：查询条件排除仍在静音期的用户；被过滤的事件保持 `push_sent_at IS NULL`，静音结束后若仍活跃会补推。

**客户端兜底**：AsyncStorage 存 `alert_muted_until`，`triggerNotification` 对告警类 data 在静音期内直接丢弃并只记历史。防止后端与客户端短暂不一致时前台仍弹横幅。

### 三、时间边界

「今天」= 手机本地时区当天的 23:59:59。客户端计算好绝对时间（UTC ISO）上报，服务端只做 `now < alert_muted_until` 比较，不做时区推断。

## 影响面

| 文件 | 改动 |
|---|---|
| `backend/app/models/user.py` | 新增 `alert_muted_until = Column(DateTime, nullable=True)` |
| `backend/app/main.py` | users 建表迁移块加 `ALTER TABLE users ADD COLUMN IF NOT EXISTS alert_muted_until TIMESTAMP` |
| `backend/app/schemas/user.py` | 新增 `AlertMuteUpdate` |
| `backend/app/api/endpoints/users.py` | 新增 `POST /api/users/alert-mute` |
| `backend/app/api/endpoints/devices.py` | `_push_new_alerts` 静音早退 |
| `backend/app/tasks/dryness_tasks.py` | 查询排除静音用户 + 推送加 `categoryId` |
| `APP/src/services/notificationService.ts` | 注册分类、`categoryIdentifier`、响应回调、本地静音兜底 |
| `APP/src/services/alertMute.ts` | 新增：`muteAlertsToday()` / `clearAlertMute()` / `isAlertMutedToday()` |

## 验收

- 后端：静音期内上报越界 → 告警入库但不调用 push；静音到期后恢复推送；长期预警轮询跳过静音用户。
- App：源码级守卫测试（分类注册、categoryIdentifier、响应回调、API 路径）。
- iOS 模拟器可验证：本地通知上的按钮 → 点击 → 后续越界不再弹窗。远程推送按钮需要真机（模拟器无 APNs）。