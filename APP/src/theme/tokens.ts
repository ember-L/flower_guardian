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
  primary: palette.brandPrimary, // 主色调 - 花瓣粉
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
  full: 9999,
};

// 字体大小
export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  display: 40,
};

// 字重配置
export const fontWeight = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
};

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
