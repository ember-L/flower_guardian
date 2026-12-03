/**
 * 语义 Token 层：把 `palette` 里的原语组织成可复用的设计语义。
 *
 * - 通用 UI 色 → `colors`（键名与历史版本保持一致，43 个文件无需改动导入）
 * - 半透明覆盖层 → `alpha(palette.xxx, 0.5)`
 * - 阴影 / 间距 / 圆角 / 字号 / 动效见下方导出
 */
import { palette } from './palette';
import { alpha } from './alpha';

export { palette, alpha };

// 主题颜色配置 - 护花使者 花瓣网粉色主题
export const colors = {
  primary: palette.brandPrimary, // 主色调 - 花瓣粉（只做填充、大字号与描边）
  primaryInk: palette.brandPinkInk, // 粉色文字：小字号的粉必须用这一档，才过 4.5:1
  primaryLight: palette.brandPinkLight, // 主色调浅色
  primaryDark: palette.brandPinkDark, // 主色调深色
  secondary: palette.success, // 清新绿
  secondaryLight: palette.successSoft, // 清新绿浅色
  accent: palette.warning, // 暖黄色
  accentLight: palette.warningSoft, // 暖黄色浅色
  background: palette.canvas, // 背景色
  surface: palette.white, // 卡片/表面色
  surfaceElevated: palette.white, // 浮起表面（纯白，不用暖白）
  text: palette.ink, // 主要文字
  'text-secondary': palette.inkMuted, // 次要文字
  'text-tertiary': palette.inkFaint, // 辅助文字
  'text-light': palette.inkGhost, // 弱化文字
  white: palette.white,
  black: palette.black,
  error: palette.error, // 错误色
  errorLight: palette.errorWash, // 错误浅色背景
  success: palette.success, // 成功色
  successLight: palette.successWash, // 成功浅色背景
  warning: palette.warning, // 警告色
  warningLight: palette.warningWash, // 警告浅色背景
  info: palette.info, // 信息色
  infoLight: palette.infoWash, // 信息浅色背景
  // 边框和分割线
  border: palette.border,
  divider: palette.divider,
  // 阴影色
  shadow: alpha(palette.brandPinkShadow, 0.08),
  shadowDark: alpha(palette.brandPinkShadow, 0.15),
};

// 暗色主题颜色（暂无页面使用，保留给后续切换）
export const darkColors = {
  primary: palette.brandPinkLight,
  primaryLight: palette.brandPinkSoft,
  primaryDark: palette.brandPink,
  success: palette.success,
  warning: palette.warning,
  error: palette.error,
  background: palette.darkCanvas,
  card: palette.darkSurface,
  text: palette.canvas,
  textSecondary: palette.inkFaint,
  textMuted: palette.inkMuted,
  border: palette.darkBorder,
  info: palette.info,
};

// 间距配置
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

// 圆角配置
export const borderRadius = {
  none: 0,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  // 控制件（按钮/输入框）圆角：DESIGN.md 的 rounded.control，全仓 27 处裸写 14 的归位
  control: 14,
  full: 9999,
};

// 字号阶梯（数值刻度）
// 与 DESIGN.md 的角色阶梯一一对应：11 / 12 / 14 / 16 / 20 / 24 / 28。
// 18 是 subhead 专用的中间档，只出现在语义层 type.subhead，不进数值阶梯。
export const fontSize = {
  xs: 11,
  sm: 12,
  md: 14,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 28,
} as const;

// 字重配置
// 只用四档：正文 400，标签/交互 500，标题 600/700。
// 800 仅限启动页与营销位（palette 不变），200 仅限装饰大字，禁止 300/900。
export const fontWeight = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
  heavy: '800' as const,
  thin: '200' as const,
};

/**
 * 排版角色层：界面需要的 8 个角色，每个角色自带字号 / 行高 / 字重。
 *
 * 角色名描述用途而非数值（DESIGN.md「### Hierarchy」）：
 * - display   一屏只有一个（花盆卡植物名、启动页与登录页标题、识别页 hero）
 * - headline  页面级标题（子页面顶栏、统计大数、价格与结果主标题）
 * - title     分区标题、弹窗标题、卡片名
 * - subhead   紧凑二级标题（列表分区、说明块标题）
 * - bodyLarge 输入框与需要更大字号的正文
 * - body      主力正文（中文 14/22）
 * - label     按钮、Tab、字段标签、芯片
 * - caption   时间戳、读数标题、辅助说明
 *
 * 用法：整块继承用 `...typography.body`，只要字号用 `fontSize: typography.body.fontSize`。
 */
export const typography = {
  display: {
    fontSize: fontSize.xxxl,
    lineHeight: 34,
    fontWeight: fontWeight.bold,
    letterSpacing: 0.2,
  },
  headline: {
    fontSize: fontSize.xxl,
    lineHeight: 30,
    fontWeight: fontWeight.bold,
  },
  title: {
    fontSize: fontSize.xl,
    lineHeight: 28,
    fontWeight: fontWeight.semibold,
  },
  subhead: {
    fontSize: 18, // 唯一不进数值阶梯的中间档，仅语义层使用
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
  },
  bodyLarge: {
    fontSize: fontSize.lg,
    lineHeight: 24,
    fontWeight: fontWeight.regular,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.regular,
  },
  label: {
    fontSize: fontSize.sm,
    lineHeight: 16,
    fontWeight: fontWeight.medium,
    letterSpacing: 0.3,
  },
  caption: {
    fontSize: fontSize.xs,
    lineHeight: 15,
    fontWeight: fontWeight.regular,
  },
  navigation: {
    fontSize: fontSize.xs,
    lineHeight: 14,
    fontWeight: fontWeight.medium,
  },
} as const;

/**
 * 动态字体缩放上限：定高容器（芯片 24、页脚 28、Tab 64、徽标）里的文字
 * 不能被系统字号无限撑开，否则会溢出容器。正文与标题不设上限，保留完整 Dynamic Type。
 */
export const textScale = {
  /** 定高芯片、徽标、页脚小字 */
  chrome: 1.2,
  /** 标签、Tab、辅助说明 */
  label: 1.3,
} as const;

/** 角色 → 字号数值（只换字号、保留原有字重与行高时使用）。 */
export const typeScale = {
  caption: typography.caption.fontSize,
  label: typography.label.fontSize,
  body: typography.body.fontSize,
  bodyLarge: typography.bodyLarge.fontSize,
  subhead: typography.subhead.fontSize,
  title: typography.title.fontSize,
  headline: typography.headline.fontSize,
  display: typography.display.fontSize,
} as const;

// 阴影配置
export const shadows = {
  sm: {
    shadowColor: palette.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 1,
  },
  md: {
    shadowColor: palette.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  lg: {
    shadowColor: palette.brandPink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 6,
  },
  xl: {
    shadowColor: palette.brandPink,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 10,
  },
};

// 触摸目标最小尺寸
export const touchTarget = {
  minimum: 44,
  comfortable: 48,
  large: 56,
};

// 动画时长
export const duration = {
  fast: 150,
  normal: 250,
  slow: 350,
};

// 透明度
export const opacity = {
  disabled: 0.4,
  pressed: 0.7,
  hover: 0.8,
};