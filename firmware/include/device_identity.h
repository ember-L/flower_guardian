/**
 * 设备身份模块（device_identity）
 * ============================================
 * 设备编号从"编译期常量"改为"运行时 NVS 存储"：
 *   - 一份固件可以烧到很多块板子，编号靠串口 setcode 现场写入；
 *   - 写号结果存 NVS（namespace: fg_device，key: code），断电不丢；
 *   - 从没写过号时回退 wifi_config.h 的 DEVICE_CODE，老设备行为不变。
 */
#pragma once

#include <Arduino.h>

/** 启动时调用一次：从 NVS 读设备编号，没有合法值则回退编译期默认值。 */
void deviceCodeInit();

/** 当前生效的设备编号（大写），返回内部 String 的常引用。 */
const String &deviceCode();

/**
 * 校验并写入设备编号（内部先 trim 再转大写）。
 * 成功返回 true；失败返回 false 并写 error：
 *   "MISSING_CODE"     空值
 *   "INVALID_CODE"     长度或字符不合法
 *   "NVS_WRITE_FAILED" NVS 写入/回读校验失败
 */
bool deviceCodeSet(const String &raw, String &error);

/** 设备编号是否来自 NVS（true = 已写号，false = 仍用编译期默认值）。 */
bool deviceCodeIsProvisioned();
