// 主题入口（兼容旧路径）
//
// 颜色字面量已迁移到 src/theme/palette.ts，语义 Token 在 src/theme/tokens.ts，
// 领域色板在 src/theme/domain.ts。本文件只做转发，保持既有 import 路径可用。
export {
  colors,
  darkColors,
  spacing,
  borderRadius,
  fontSize,
  fontWeight,
  typography,
  typeScale,
  textScale,
  shadows,
  touchTarget,
  duration,
  opacity,
  palette,
  alpha,
} from '../theme/tokens';
