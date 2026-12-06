/**
 * 护花使者 - WiFi 配网模块 (wifi_provision.cpp)
 * ============================================
 * 职责：
 *   1. 把 WiFi/服务器配置存进 NVS（namespace: fg_wifi），NVS 优先于编译期默认值；
 *   2. 上电时开 SoftAP + WebServer，让 App 提交配网信息；
 *   3. 配网成功或已有配置且超时后关闭热点，继续启动。
 *
 * 热点只在 setup() 的配网分支运行，不读传感器、不上报。
 * 设计取舍：
 *   - 表单用 application/x-www-form-urlencoded，不引入 ArduinoJson；
 *   - 保留对旧固件写入的空 ssid 的兼容，避免回落到编译期默认值。
 */
#include "wifi_provision.h"

#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <stdlib.h>

#include "board_pins.h"
#include "device_identity.h"
#include "wifi_config.h"

// ---------------------------------------------------------------- 内部状态
static const char *kNvsNamespace = "fg_wifi";
static const char *kFirmwareVersion = "0.6.2";
static const unsigned long kConnectDelayMs = 800;    // 留出 HTTP 响应发送时间

static WifiConfig g_config;
static bool g_active = false;
static WebServer server(80);
static unsigned long g_apStartedAt = 0;
static unsigned long g_pendingConnectAt = 0;
static bool g_ledOn = false;

// 扫描附近 WiFi：配网时手机连在花盆热点上，看不到「花盆能连哪些网络」，所以让 ESP32 自己扫。
// 扫描要 2-4 秒，不能同步塞进 WebServer 回调（手机端 8 秒超时会被打穿），
// 因此拆成两步：POST /api/scan 起扫，GET /api/scan 取结果。
static bool g_scanPending = false;
static unsigned long g_scanStartedAt = 0;
static const unsigned long kScanTimeoutMs = 12000UL;
static const int kScanMaxNetworks = 20;

// ---------------------------------------------------------------- NVS 配置
void provisionConfigLoad() {
  // 先铺编译期默认值；NVS 有 ssid 键时整体覆盖。
  g_config.ssid = WIFI_SSID;
  g_config.password = WIFI_PASSWORD;
  g_config.host = SERVER_HOST;
  g_config.port = (uint16_t)SERVER_PORT;
  g_config.provisioned = g_config.ssid.length() > 0;

  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, true)) {
    Serial.println("[provision] NVS open failed (read), using build-time defaults");
    return;
  }

  if (prefs.isKey("ssid")) {
    g_config.ssid = prefs.getString("ssid", "");
    g_config.password = prefs.getString("pass", "");
    g_config.host = prefs.getString("host", String(SERVER_HOST));
    g_config.port = prefs.getUShort("port", (uint16_t)SERVER_PORT);
    // 空串也算“存在”：provisioned=false 且不回落编译期默认值。
    g_config.provisioned = g_config.ssid.length() > 0;
  }

  prefs.end();
}

const WifiConfig &provisionConfig() {
  return g_config;
}

bool provisionConfigSave(const String &ssid, const String &password, const String &host, uint16_t port) {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    Serial.println("[provision] NVS open failed (write)");
    return false;
  }

  // put* 的返回值不可靠：putString 对空串返回 0（写入其实成功），
  // 因此不判断 put* 返回值，统一在写完后回读校验（whole-branch I6）。
  prefs.putString("ssid", ssid);
  prefs.putString("pass", password);
  prefs.putString("host", host);
  prefs.putUShort("port", port);
  prefs.putBool("force_ap", false);

  const String savedSsid = prefs.getString("ssid", "");
  const String savedPass = prefs.getString("pass", "");
  const String savedHost = prefs.getString("host", "");
  const uint16_t savedPort = prefs.getUShort("port", 0);
  const bool savedForceAp = prefs.getBool("force_ap", true);

  // 任一回读不一致就放弃：不更新 g_config，让 HTTP 层返回 500 而不是假成功。
  if (savedSsid != ssid) {
    Serial.println("[provision] NVS save verification failed: ssid");
    prefs.end();
    return false;
  }
  if (savedPass != password) {
    // 不打印密码内容，只记录键名。
    Serial.println("[provision] NVS save verification failed: pass");
    prefs.end();
    return false;
  }
  if (savedHost != host) {
    Serial.println("[provision] NVS save verification failed: host");
    prefs.end();
    return false;
  }
  if (savedPort != port) {
    Serial.println("[provision] NVS save verification failed: port");
    prefs.end();
    return false;
  }
  if (savedForceAp) {
    Serial.println("[provision] NVS save verification failed: force_ap");
    prefs.end();
    return false;
  }

  prefs.end();

  g_config.ssid = ssid;
  g_config.password = password;
  g_config.host = host;
  g_config.port = port;
  g_config.provisioned = ssid.length() > 0;
  return true;
}

bool provisionTakeForceFlag() {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    return false;
  }

  bool forceAp = prefs.getBool("force_ap", false);
  if (forceAp) {
    prefs.putBool("force_ap", false);  // 读一次就消费掉，避免重启循环
  }
  prefs.end();
  return forceAp;
}

void provisionMarkForceAp() {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    Serial.println("[provision] NVS open failed (mark force_ap)");
    return;
  }
  prefs.putBool("force_ap", true);
  prefs.end();
}

// ---------------------------------------------------------------- HTTP 辅助
static void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Access-Control-Max-Age", "600");
}

static void sendJson(int code, const String &body) {
  sendCorsHeaders();
  server.send(code, "application/json; charset=utf-8", body);
}

/** 统一错误响应：{"ok":false,"error":"<ascii reason>"}；reason 必须是纯 ASCII。 */
static void sendError(int code, const char *reason) {
  String body = "{\"ok\":false,\"error\":\"";
  body += reason;
  body += "\"}";
  sendJson(code, body);
}

static void handlePing() {
  String body;
  body.reserve(96);
  body += "{\"device\":\"";
  body += deviceCode();
  body += "\",\"firmware\":\"";
  body += kFirmwareVersion;
  body += "\",\"provisioned\":";
  body += (g_config.provisioned ? "true" : "false");
  body += "}";
  sendJson(200, body);
}

static void handleRoot() {
  String html;
  html.reserve(512);
  html += "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">";
  html += "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">";
  html += "<title>护花使者配网</title></head>";
  html += "<body style=\"font-family:sans-serif;padding:24px;line-height:1.6\">";
  html += "<h2>请使用护花使者 App 配网</h2>";
  html += "<p>设备编号：";
  html += deviceCode();
  html += "</p></body></html>";
  sendCorsHeaders();
  server.send(200, "text/html; charset=utf-8", html);
}

static void handleProvisionOptions() {
  sendCorsHeaders();
  server.send(204, "text/plain", "");
}

static void handleProvisionPost() {
  String ssid = server.arg("ssid");
  ssid.trim();
  String password = server.arg("password");  // 密码不做 trim，空格可能是有效字符
  String host = server.arg("host");
  host.trim();
  String portText = server.arg("port");
  portText.trim();

  if (ssid.length() == 0) {
    sendError(400, "ssid is required");
    return;
  }
  if (ssid.length() > 32) {
    sendError(400, "ssid too long (max 32 bytes)");
    return;
  }
  if (password.length() > 63) {
    sendError(400, "password too long (max 63 bytes)");
    return;
  }
  if (host.length() == 0) {
    sendError(400, "host is required");
    return;
  }
  if (host.length() > 64) {
    sendError(400, "host too long (max 64 bytes)");
    return;
  }
  if (portText.length() == 0) {
    sendError(400, "port must be all digits in 1-65535");
    return;
  }
  for (size_t i = 0; i < portText.length(); ++i) {
    char c = portText.charAt(i);
    if (c < '0' || c > '9') {
      // 明确拒绝 "8000abc" 这类夹杂字符的端口。
      sendError(400, "port must be all digits in 1-65535");
      return;
    }
  }
  long portValue = strtol(portText.c_str(), nullptr, 10);
  if (portValue < 1 || portValue > 65535) {
    sendError(400, "port must be all digits in 1-65535");
    return;
  }

  if (!provisionConfigSave(ssid, password, host, (uint16_t)portValue)) {
    sendError(500, "failed to save config");
    return;
  }

  sendJson(200, "{\"ok\":true}");
  Serial.println("[provision] saved, connecting to WiFi");
  g_pendingConnectAt = millis() + kConnectDelayMs;
}

// ---------------------------------------------------------------- 扫描附近 WiFi
/** 把字符串按 JSON 规则追加进 out：SSID 里可能出现引号、反斜杠或中文。 */
static void appendJsonString(String &out, const String &value) {
  out += '"';
  for (size_t i = 0; i < value.length(); ++i) {
    char c = value.charAt(i);
    if (c == '"' || c == '\\') {
      out += '\\';
      out += c;
    } else if (static_cast<unsigned char>(c) < 0x20) {
      out += ' ';  // 控制字符不能直接进 JSON，替换成空格
    } else {
      out += c;
    }
  }
  out += '"';
}

/** POST /api/scan：起一次异步扫描后立刻返回，扫描本身要 2-4 秒，不能阻塞 WebServer。 */
static void handleScanStart() {
  if (g_scanPending) {
    sendJson(200, "{\"ok\":true,\"scanning\":true}");
    return;
  }
  // scanNetworks 内部会 WiFi.enableSTA(true)，AP+STA 并存，花盆热点不会断。
  // 异步模式成功返回 WIFI_SCAN_RUNNING(-1)，只有 WIFI_SCAN_FAILED(-2) 才是真的失败。
  int16_t started = WiFi.scanNetworks(/*async=*/true, /*show_hidden=*/false);
  if (started == WIFI_SCAN_FAILED) {
    sendError(500, "scan failed to start");
    return;
  }
  g_scanPending = true;
  g_scanStartedAt = millis();
  sendJson(200, "{\"ok\":true,\"scanning\":true}");
}

/** GET /api/scan：取结果。未扫完回 scanning=true，扫完回 networks 列表并释放内存。 */
static void handleScanResult() {
  int16_t count = WiFi.scanComplete();
  if (count == WIFI_SCAN_RUNNING) {
    if ((long)(millis() - g_scanStartedAt) > (long)kScanTimeoutMs) {
      WiFi.scanDelete();
      g_scanPending = false;
      sendError(504, "scan timeout");
      return;
    }
    sendJson(200, "{\"ok\":true,\"scanning\":true}");
    return;
  }
  if (count < 0) {
    g_scanPending = false;
    sendError(409, "scan not started");
    return;
  }
  g_scanPending = false;

  String body;
  body.reserve(768);
  body += "{\"ok\":true,\"scanning\":false,\"networks\":[";
  int emitted = 0;
  for (int16_t i = 0; i < count && emitted < kScanMaxNetworks; ++i) {
    String ssid = WiFi.SSID(i);
    if (ssid.length() == 0) {
      continue;  // 隐藏网络没有 SSID，手机端也选不了
    }
    if (emitted > 0) {
      body += ',';
    }
    body += "{\"ssid\":";
    appendJsonString(body, ssid);
    body += ",\"rssi\":";
    body += WiFi.RSSI(i);
    body += ",\"secure\":";
    body += (WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? "false" : "true");
    body += ",\"channel\":";
    body += WiFi.channel(i);
    body += '}';
    ++emitted;
  }
  body += "],\"count\":";
  body += emitted;
  body += "}";

  WiFi.scanDelete();  // 结果已复制进 body，立刻释放（每个 AP 约 100 字节）
  sendJson(200, body);
}

static void handleNotFound() {
  sendJson(404, "{\"ok\":false,\"error\":\"not found\"}");
}

// ---------------------------------------------------------------- 状态灯
/** 1 秒周期双闪：亮 100ms / 灭 100ms / 亮 100ms / 灭 700ms，全程非阻塞。 */
static void updateStatusLed() {
  unsigned long phase = (millis() - g_apStartedAt) % 1000UL;
  bool wantOn = (phase < 100UL) || (phase >= 200UL && phase < 300UL);
  if (wantOn == g_ledOn) {
    return;
  }
  g_ledOn = wantOn;
  digitalWrite(PIN_BUILTIN_LED, wantOn ? HIGH : LOW);
}

// ---------------------------------------------------------------- SoftAP
bool provisioningBegin() {
  if (g_active) {
    return true;
  }

  pinMode(PIN_BUILTIN_LED, OUTPUT);
  digitalWrite(PIN_BUILTIN_LED, LOW);
  g_ledOn = false;

  WiFi.disconnect(true);  // 关闭 STA，避免 AP/STA 状态互相干扰
  delay(100);
  WiFi.mode(WIFI_AP);

  IPAddress apIp(192, 168, 4, 1);
  if (!WiFi.softAPConfig(apIp, apIp, IPAddress(255, 255, 255, 0))) {
    Serial.println("[provision] softAPConfig failed");
  }

  String apSsid = deviceCode();
  if (apSsid.length() > 32) {
    apSsid = apSsid.substring(0, 32);  // AP SSID 上限 32 字节
  }

  bool ok = WiFi.softAP(apSsid.c_str());  // 开放热点，不设密码
  if (!ok) {
    Serial.println("[provision] softAP failed");
    return false;
  }

  server.on("/api/ping", HTTP_GET, handlePing);
  server.on("/api/scan", HTTP_POST, handleScanStart);
  server.on("/api/scan", HTTP_GET, handleScanResult);
  server.on("/api/scan", HTTP_OPTIONS, handleProvisionOptions);
  server.on("/api/provision", HTTP_POST, handleProvisionPost);
  server.on("/api/provision", HTTP_OPTIONS, handleProvisionOptions);
  server.on("/", HTTP_GET, handleRoot);
  server.onNotFound(handleNotFound);
  server.begin();

  g_apStartedAt = millis();
  g_pendingConnectAt = 0;
  g_active = true;

  Serial.print("[provision] AP started: ");
  Serial.println(apSsid);
  Serial.print("[provision] open http://");
  Serial.println(WiFi.softAPIP());
  return true;
}

void provisioningLoop(unsigned long timeoutMs) {
  server.handleClient();

  const unsigned long now = millis();
  if (g_pendingConnectAt != 0) {
    // 等 HTTP 响应发完。带符号比较兼容 millis() 回绕。
    if ((long)(now - g_pendingConnectAt) < 0) {
      return;
    }
  } else if (!g_config.provisioned || now - g_apStartedAt < timeoutMs) {
    updateStatusLed();
    return;
  }

  Serial.println("[provision] closing hotspot, continuing startup");
  server.stop();
  WiFi.mode(WIFI_OFF);
  WiFi.scanDelete();
  g_active = false;
}

bool provisioningActive() {
  return g_active;
}
