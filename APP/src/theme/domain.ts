/**
 * 领域色板：业务语义 → 颜色原语 的映射。
 *
 * 页面/组件不要再自己写颜色字面量，直接引用这里的色板或取值函数。
 * 所有具体色值都来自 `src/theme/palette.ts`。
 */
import { palette } from './palette';

export type PotArtKindKey = 'fig' | 'pothos' | 'snake' | 'succulent' | 'flower' | 'fern' | 'empty';

/** 花盆釉面三段渐变（浅 / 中 / 深） */
export const glazeByKind: Record<PotArtKindKey, readonly [string, string, string]> = {
  fig: palette.glazeFig,
  pothos: palette.glazePothos,
  snake: palette.glazeSnake,
  succulent: palette.glazeSucculent,
  flower: palette.glazeFlower,
  fern: palette.glazeFern,
  empty: palette.glazeEmpty,
};

/** 花盆卡片缩略图主色 */
export const potAccentByKind: Record<PotArtKindKey, string> = {
  fig: palette.potAccentFig,
  pothos: palette.potAccentPothos,
  snake: palette.potAccentSnake,
  succulent: palette.potAccentSucculent,
  flower: palette.potAccentFlower,
  fern: palette.potAccentFern,
  empty: palette.potAccentEmpty,
};

/** 花盆卡片渐隐遮罩 */
export const potCardGradient = [palette.potGradientFrom, palette.potGradientTo] as const;

/** 花园页主题（玫瑰鼠尾草） */
export const gardenPalette = {
  background: palette.gardenBackground,
  surface: palette.gardenSurface,
  ink: palette.gardenInk,
  muted: palette.gardenMuted,
  green: palette.gardenGreen,
  sage: palette.gardenSage,
  line: palette.gardenLine,
  alert: palette.gardenAlert,
  offline: palette.gardenOffline,
  faint: palette.gardenFaint,
};

/** 诊断类型色（Bbox 标注、诊断列表、识别结果共用） */
export const diagnosisTypeColors = {
  disease: palette.diagnosisDisease,
  insect: palette.diagnosisInsect,
  plant: palette.diagnosisPlant,
};

/** 按诊断类型取色，未知类型回退到 plant 绿 */
export function diagnosisColor(type?: string): string {
  switch (type) {
    case 'disease': return diagnosisTypeColors.disease;
    case 'insect': return diagnosisTypeColors.insect;
    case 'plant': return diagnosisTypeColors.plant;
    default: return diagnosisTypeColors.plant;
  }
}

/** 病虫害严重度色 */
export const severityColors = {
  high: palette.severityHigh,
  medium: palette.severityMedium,
  low: palette.severityLow,
};

/** 按严重度取色，未知等级回退到辅助文字灰 */
export function severityColor(severity: string): string {
  switch (severity) {
    case 'high': return severityColors.high;
    case 'medium': return severityColors.medium;
    case 'low': return severityColors.low;
    default: return palette.inkFaint;
  }
}

/** 养护提醒类型色 */
export const reminderTypeColors: Record<string, string> = {
  water: palette.reminderWater,
  fertilize: palette.reminderFertilize,
  prune: palette.reminderPrune,
};

/** 百科难度色 */
export const difficultyColors = {
  beginner: palette.success,
  elementary: palette.difficultyEasy,
  intermediate: palette.warning,
  advanced: palette.difficultyHard,
  expert: palette.error,
};

/** 天气指标色 */
export const weatherColors = {
  water: palette.weatherWater,
  wind: palette.weatherWind,
  sun: palette.weatherSun,
};

/** 识别结果中的植物类别色 */
export const plantCategoryColors: Record<string, string> = {
  '室内': palette.categoryIndoor,
  '多肉': palette.categorySucculent,
  '开花': palette.categoryFlowering,
  '草本': palette.categoryHerb,
};

/** 识别页四个快捷入口（图标色 + 渐变） */
export const identifyShortcuts = {
  diagnose: { color: palette.quickDiagnose, gradient: [palette.quickDiagnose, palette.quickDiagnoseEnd] as const },
  recommend: { color: palette.quickRecommend, gradient: [palette.quickRecommend, palette.quickRecommendEnd] as const },
  reminder: { color: palette.quickReminder, gradient: [palette.quickReminder, palette.quickReminderEnd] as const },
  consult: { color: palette.quickConsult, gradient: [palette.quickConsult, palette.quickConsultEnd] as const },
};

/** 拍摄页（深色相机）配色 */
export const cameraPalette = {
  screen: palette.cameraSurface,
  pill: palette.cameraPill,
  error: palette.cameraError,
  chip: palette.cameraChip,
};

/** 通知渠道指示灯颜色 */
export const notificationColors = {
  light: palette.notificationLight,
};
