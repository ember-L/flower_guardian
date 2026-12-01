/**
 * 设备身份模块实现 —— 编号存 NVS，一份固件烧多块板
 * ============================================
 * NVS 布局：namespace "fg_device"，key "code"，值为大写编号字符串。
 * 存字符串而不是二进制结构：串口写号、人眼核对、App/后台对码都用同一串。
 */
#include "device_identity.h"

#include <Preferences.h>

#include "wifi_config.h"

static const char *kNvsNamespace = "fg_device";
static const char *kNvsCodeKey = "code";

static String g_code;             // 当前生效的编号（大写）
static bool g_from_nvs = false;   // true = 来自 NVS（已写号）
static bool g_ready = false;      // deviceCodeInit() 是否已执行过

/** 统一格式：去掉首尾空白并转大写（编号规范只允许大写字母/数字/_/-）。 */
static String normalizeCode(const String &raw) {
  String code = raw;
  code.trim();
  code.toUpperCase();
  return code;
}

/** 合法编号：长度 3~64；首字符 A-Z 或 0-9；其余字符 A-Z、0-9、_、-。 */
static bool isValidCode(const String &code) {
  if (code.length() < 3 || code.length() > 64) {
    return false;
  }
  for (size_t i = 0; i < code.length(); ++i) {
    const char c = code.charAt(i);
    const bool alnum = (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
    if (i == 0) {
      if (!alnum) return false;            // 首字符不能是 _ 或 -
    } else if (!alnum && c != '_' && c != '-') {
      return false;
    }
  }
  return true;
}

void deviceCodeInit() {
  g_ready = true;
  g_from_nvs = false;
  g_code = DEVICE_CODE;   // 先铺编译期默认值，读到合法 NVS 值再覆盖

  Preferences prefs;
  if (prefs.begin(kNvsNamespace, true) && prefs.isKey(kNvsCodeKey)) {
    const String saved = normalizeCode(prefs.getString(kNvsCodeKey, ""));
    if (isValidCode(saved)) {
      g_code = saved;
      g_from_nvs = true;
      prefs.end();
      return;
    }
  }
  prefs.end();   // begin 失败时调用也安全，避免句柄泄漏

  Serial.println("[identity] NVS 无有效编号，回退编译期默认");
}

const String &deviceCode() {
  if (!g_ready) {
    // 防御：init 之前被调用（正常流程不会发生），返回编译期默认值而不是空串
    g_code = DEVICE_CODE;
    g_from_nvs = false;
  }
  return g_code;
}

bool deviceCodeSet(const String &raw, String &error) {
  error = "";

  const String code = normalizeCode(raw);
  if (code.length() == 0) {
    error = "MISSING_CODE";
    return false;
  }
  if (!isValidCode(code)) {
    error = "INVALID_CODE";
    return false;
  }

  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    error = "NVS_WRITE_FAILED";
    return false;
  }
  // put* 的返回值 + 回读双重校验：没真写进去就绝不能告诉上层成功。
  const size_t written = prefs.putString(kNvsCodeKey, code);
  const String saved = prefs.getString(kNvsCodeKey, "");
  prefs.end();

  if (written == 0 || saved != code) {
    error = "NVS_WRITE_FAILED";
    return false;
  }

  g_code = code;
  g_from_nvs = true;
  g_ready = true;
  return true;
}

bool deviceCodeIsProvisioned() {
  return g_from_nvs;
}
