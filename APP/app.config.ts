/**
 * Expo 动态配置：把原生层颜色（splash / adaptiveIcon / 通知灯）统一取自主色板
 * src/theme/palette.ts，避免配置层再出现颜色字面量。app.json 只保留结构与文案。
 *
 * 注意：expo 的 config 加载器按 Node 规则解析相对导入，不认无扩展名的 .ts，
 * 因此这里必须显式写 .ts（该文件不参与 RN 打包，tsc 侧用 @ts-ignore 忽略 TS5097）。
 */
import type { ExpoConfig } from 'expo/config';
// @ts-ignore 仓库未安装 @types/node，这里只在构建期（Node）执行
import { existsSync } from 'fs';

// @ts-ignore 见文件头说明：必须带 .ts 扩展名
import { palette } from './src/theme/palette.ts';

type PluginEntry = string | [string, Record<string, unknown>];
type AppConfig = ExpoConfig & { splash?: Record<string, any> };

export default ({ config }: { config: AppConfig }): AppConfig => {
  const plugins: PluginEntry[] = (config.plugins ?? []) as PluginEntry[];
  const splash = config.splash ?? {};

  return {
    ...config,
    splash: {
      ...splash,
      backgroundColor: palette.white,
      dark: { ...(splash.dark ?? {}), backgroundColor: palette.white },
    },
    android: {
      ...config.android,
      adaptiveIcon: { ...(config.android?.adaptiveIcon as any), backgroundColor: palette.white },
      // FCM：只有在 android/app/google-services.json 存在时才把它写进配置。
      // 缺这个文件时 Android 拿不到 Expo Push Token（远程推送必然失败，只能靠前台 WS 弹窗），
      // 而写死一个不存在的路径会让 prebuild / 构建直接报错，所以这里做存在性判断。
      // @ts-ignore 同上：__dirname 仅在构建期可用
      ...(existsSync(`${__dirname}/android/app/google-services.json`)
        ? { googleServicesFile: './android/app/google-services.json' }
        : {}),
    },
    plugins: plugins.map((plugin) =>
      Array.isArray(plugin) && plugin[0] === 'expo-notifications'
        ? ([plugin[0], { ...plugin[1], color: palette.brandPink }] as PluginEntry)
        : plugin,
    ),
  };
};
