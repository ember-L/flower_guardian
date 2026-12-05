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

/**
 * 花园页主题。
 *
 * 花园不是另一套皮肤，是同一个 App 里的一页：纸白底、墨色字、品牌粉做动作。
 * 绿色只留给植物本身（plant）——花叶图标、花盆插画、设备在线状态。
 * 一旦绿色爬上按钮和面板，植物就失去了「它是活的」这个信号。
 */
export const gardenPalette = {
  background: palette.canvas,      // 页面底：与全局一致的画布灰
  surface: palette.white,          // 卡片、弹窗
  ink: palette.ink,                // 标题与正文
  muted: palette.inkMuted,         // 次要说明、时间、单位
  line: palette.border,            // 描边与分隔
  accent: palette.brandPrimary,    // 填充：按钮底、选中的 chip、进度点
  accentInk: palette.brandPinkInk, // 小字：链接、标签、次级按钮（4.5:1）
  wash: palette.roseMist,          // 浅底：页头面板、图标底、Tab 轨道
  faint: palette.roseWash,         // 更浅：插画占位底
  plant: palette.gardenGreen,      // 植物本身：花叶图标、在线状态
  alert: palette.gardenAlert,      // 缺水、病害
  alertWash: palette.alertWash,    // 越界读数的浅底：只给需要立刻看见的那一格
  offline: palette.gardenOffline,  // 设备离线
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

/**
 * 百科难度色
 *
 * 难度是「排序」不是「状态」，所以用一条明度单调的刻度：从最浅的灰一路走到琥珀、橙、红，
 * 只在高难度处升温。这里原本用绿→黄→红，绿在百科里既违反 The Green Stays Home Rule，
 * 又让「入门」看起来像某种绿色状态。灰色刻度把这一行的颜色全部让给选中的粉色胶囊。
 */
export const difficultyColors = {
  beginner: palette.inkFaint,
  elementary: palette.inkMuted,
  intermediate: palette.warning,
  advanced: palette.difficultyHard,
  expert: palette.error,
};

/**
 * 识别页四个快捷入口（图标色 + 渐变）
 *
 * 四个入口是同一类东西：都是「现在可以做的事」。按 One Voice Rule 它们用同一个声音，
 * 靠图标和文字区分，不靠色相区分。橙/紫/红/绿四色会把一屏的注意力撕成四块，
 * 也会让粉色失去「只有主行动才粉」的含义。
 */
export const identifyShortcuts = {
  diagnose: { color: palette.brandPink },
  recommend: { color: palette.brandPink },
  reminder: { color: palette.brandPink },
  consult: { color: palette.brandPink },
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
