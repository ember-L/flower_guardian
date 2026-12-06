// 告警静音服务：本机记录静音截止时间，并尽力同步到后端。
// 设计原则：本机 AsyncStorage 是唯一可靠的兜底，网络失败绝不影响静音生效。
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { API_BASE_URL } from "./config";
import { getToken } from "./auth";
import { endOfTodayIso, isMutedUntil } from "../utils/alertMuteWindow";

const ALERT_MUTE_STORAGE_KEY = "alert_muted_until";

/**
 * 「今日不再提醒」：把截止时间写到本机，并同步给后端（后端据此跳过推送）。
 * 网络/接口失败只告警，不抛出 —— 本机静音仍然成立。返回截止时间 ISO。
 */
export const muteAlertsToday = async (): Promise<string> => {
  const until = endOfTodayIso();
  try {
    await AsyncStorage.setItem(ALERT_MUTE_STORAGE_KEY, until);
  } catch (error) {
    console.warn("[AlertMute] 本机静音时间写入失败，仍会尝试同步服务器", error);
  }
  try {
    const token = await getToken();
    if (token) {
      await axios.post(
        `${API_BASE_URL}/api/users/alert-mute`,
        { muted_until: until },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 },
      );
    }
  } catch {
    console.warn("[AlertMute] 静音时间未能同步到服务器，本机仍会静音");
  }
  return until;
};

/** 本机当前是否处于静音窗口内。读取失败按未静音处理。 */
export const isAlertMutedToday = async (): Promise<boolean> => {
  try {
    return isMutedUntil(await AsyncStorage.getItem(ALERT_MUTE_STORAGE_KEY));
  } catch {
    return false;
  }
};

/** 取消静音：本机立即清除，后端同步失败不回滚本机状态。 */
export const clearAlertMute = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(ALERT_MUTE_STORAGE_KEY);
  } catch (error) {
    console.warn("[AlertMute] 本机静音时间清除失败", error);
  }
  try {
    const token = await getToken();
    if (token) {
      await axios.post(
        `${API_BASE_URL}/api/users/alert-mute`,
        { muted_until: null },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 },
      );
    }
  } catch {
    console.warn("[AlertMute] 取消静音未能同步到服务器");
  }
};
