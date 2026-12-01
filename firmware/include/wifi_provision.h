/**
 * 护花使者 - WiFi 配网模块 (wifi_provision.h)
 * ==========================================
 * 配网模式只由 setup()/loop() 的配网分支调用，不读传感器、不上报。
 *
 * 配置来源优先级：
 *   1. NVS（namespace: fg_wifi）里存在 ssid 键 -> 用 NVS 的四项配置；
 *   2. 否则用 wifi_config.h 的编译期默认值 WIFI_SSID/WIFI_PASSWORD/SERVER_HOST/SERVER_PORT。
 * NVS 里 ssid 为空串表示“用户主动清空”，必须阻止回落到编译期默认值。
 */
#pragma once

#include <Arduino.h>

struct WifiConfig {
  String ssid;
  String password;
  String host;
  uint16_t port;
  bool provisioned;
};

/** 从 NVS 载入配置；NVS 不可用时保留编译期默认值。setup() 中调用一次。 */
void provisionConfigLoad();

/** 返回当前内存中的配置（provisionConfigLoad() 之后有效）。 */
const WifiConfig &provisionConfig();

/**
 * 保存配置到 NVS 并同步内存副本。
 * 字段校验由 HTTP handler 负责；返回 false 仅表示 NVS 打开/写入失败。
 */
bool provisionConfigSave(const String &ssid, const String &password, const String &host, uint16_t port);

/**
 * 清空配置并置 force_ap=true，下次启动强制进入配网。
 * ssid 写成空串（而不是删除），避免回落编译期默认值；force_ap 必须先写。
 */
void provisionConfigClear();

/** 读取并立即消费 force_ap 标志（读到 true 就写回 false）。 */
bool provisionTakeForceFlag();

/** 置 force_ap=true：下次启动进配网，但保留已保存的凭据。 */
void provisionMarkForceAp();

/** 启动 SoftAP + WebServer。已在配网模式时直接返回 true。 */
bool provisioningBegin();

/** 配网模式主循环：处理 HTTP、延时/超时重启、驱动状态灯（非阻塞）。 */
void provisioningLoop();

/** 当前是否处于配网模式。 */
bool provisioningActive();
