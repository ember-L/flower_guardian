// 告警静音的时间窗口与分类判定。
// 这个文件必须保持「纯」：只依赖 Date，不 import 任何 React Native / Expo 模块，
// 否则 node --test 无法直接 import（Task 3 的纯函数测试依赖这一点）。

/** 告警通知的操作分类 ID，后端推送与本地通知都用它挂按钮。 */
export const ALERT_ACTION_CATEGORY_ID = "alert_actions";

/** 「今日不再提醒」按钮的 action identifier。 */
export const MUTE_TODAY_ACTION_ID = "mute_today";

/** 只有这些类型的通知属于「告警」，提醒类（reminder/daily_reminder）不静音。 */
const ALERT_TYPES = ["device_alert", "plant_dryness", "plant_environment"];

/**
 * 手机本地时区「今天 23:59:59.999」对应的绝对时间（UTC ISO 字符串）。
 * 用本地日期分量构造 Date，再由 toISOString() 转成绝对时间，
 * 不手动加减时区偏移。
 */
export const endOfTodayIso = (now: Date = new Date()): string =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();

/**
 * 静音截止时间是否还没到。容忍 null / 空串 / 无法解析的值（一律视为未静音），
 * 其余按绝对时间比较。
 */
export const isMutedUntil = (value: string | null | undefined, now: Date = new Date()): boolean => {
  if (!value) return false;
  const until = new Date(value);
  if (Number.isNaN(until.getTime())) return false;
  return until.getTime() > now.getTime();
};

/** 是否是应该被静音的告警通知（提醒类返回 false）。 */
export const isAlertNotification = (data: { type?: string } | null | undefined): boolean =>
  !!data && typeof data.type === "string" && ALERT_TYPES.includes(data.type);
