// 首页花盆卡片：一屏一盆，右上角切换，点击卡片进入花园
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, spacing, alpha, palette, fontSize, typography, fontWeight, textScale, borderRadius } from '../constants/theme';
import { potAccentByKind, potCardGradient } from '../theme/domain';
import { Icons } from './Icon';
import { PotArt, PotArtKind } from './PotArt';
import { STYLE_KINDS } from '../utils/potStyle';
import type { PotTone, PotView } from '../utils/potView';
import { useReducedMotion } from '../utils/resilience';

// 展示数据与样式映射来自纯函数，首页与测试共用同一套规则
export { kindFor, normalizeStyle } from '../utils/potStyle';
export { potViewFromDevice, potViewsFromDevices } from '../utils/potView';
export type { PotView, PotTone } from '../utils/potView';

const ART_W = 200;
const ART_H = Math.round(ART_W * (268 / 196));

const POT_ACCENT: Record<PotArtKind, string> = potAccentByKind;

const POT_NAME: Record<PotArtKind, string> = {
  fig: '陶盆',
  pothos: '白瓷盆',
  snake: '灰陶盆',
  succulent: '粗陶盆',
  flower: '粉陶盆',
  fern: '青灰盆',
  empty: '空盆',
};

const TONE_COLOR: Record<PotTone, string> = {
  ok: colors.success,
  warn: colors.primaryDark,
  off: colors['text-tertiary'],
};

const KINDS: PotArtKind[] = STYLE_KINDS;

// 未连接设备时的演示花盆，覆盖六类植物轮廓
export const DEMO_POTS: PotView[] = [
  {
    key: 'demo-fig',
    kind: 'fig',
    plantName: '琴叶榕',
    potName: '陶土大盆',
    nickname: '小琴',
    room: '客厅',
    status: '状态良好',
    tone: 'ok',
    moisture: '42%',
    soilTemp: '22.4℃',
    airTemp: '23.1℃',
    airHumidity: '52%',
    light: '8.2k',
    moistureAlert: false,
    soilTempAlert: false,
    airTempAlert: false,
    airHumidityAlert: false,
    lightAlert: false,
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-pothos',
    kind: 'pothos',
    plantName: '绿萝',
    potName: '白瓷吊盆',
    nickname: '大叶',
    room: '南阳台',
    status: '该浇水了',
    tone: 'warn',
    moisture: '28%',
    soilTemp: '24.1℃',
    airTemp: '25.6℃',
    airHumidity: '68%',
    light: '21.6k',
    moistureAlert: true,
    soilTempAlert: false,
    airTempAlert: false,
    airHumidityAlert: false,
    lightAlert: false,
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-snake',
    kind: 'snake',
    plantName: '虎尾兰',
    potName: '灰陶直筒盆',
    nickname: '阿虎',
    room: '北卧室',
    status: '状态良好',
    tone: 'ok',
    moisture: '55%',
    soilTemp: '20.8℃',
    airTemp: '21.4℃',
    airHumidity: '46%',
    light: '3.4k',
    moistureAlert: false,
    soilTempAlert: false,
    airTempAlert: false,
    airHumidityAlert: false,
    lightAlert: false,
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-succulent',
    kind: 'succulent',
    plantName: '多肉桃蛋',
    potName: '粗陶小盆',
    nickname: '桃蛋',
    room: '书房窗台',
    status: '状态良好',
    tone: 'ok',
    moisture: '18%',
    soilTemp: '21.6℃',
    airTemp: '26.8℃',
    airHumidity: '38%',
    light: '12.4k',
    moistureAlert: true,
    soilTempAlert: false,
    airTempAlert: false,
    airHumidityAlert: false,
    lightAlert: false,
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-flower',
    kind: 'flower',
    plantName: '月季',
    potName: '粉陶花盆',
    nickname: '小月',
    room: '南阳台',
    status: '该浇水了',
    tone: 'warn',
    moisture: '34%',
    soilTemp: '23.2℃',
    airTemp: '24.3℃',
    airHumidity: '55%',
    light: '18.9k',
    moistureAlert: true,
    soilTempAlert: false,
    airTempAlert: false,
    airHumidityAlert: false,
    lightAlert: false,
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-fern',
    kind: 'fern',
    plantName: '铁线蕨',
    potName: '青灰浅盆',
    nickname: '小蕨',
    room: '北窗台',
    status: '状态良好',
    tone: 'ok',
    moisture: '61%',
    soilTemp: '20.2℃',
    airTemp: '20.6℃',
    airHumidity: '72%',
    light: '2.8k',
    moistureAlert: false,
    soilTempAlert: false,
    airTempAlert: false,
    airHumidityAlert: false,
    lightAlert: false,
    updated: '演示数据',
    online: false,
  },
];

// 还没有任何设备时的空盆状态：卡片结构不变，只是没有读数
export const EMPTY_POT: PotView = {
  key: 'empty',
  kind: 'empty',
  plantName: '空花盆',
  // 空盆时这一行就是引导文案：上电后自动出现
  potName: '上电后 10 秒自动出现',
  nickname: '上电后 10 秒自动出现',
  room: '未连接设备',
  status: '等待添加',
  tone: 'off',
  moisture: '--',
  soilTemp: '--',
  airTemp: '--',
  airHumidity: '--',
  light: '--',
  moistureAlert: false,
  soilTempAlert: false,
  airTempAlert: false,
  airHumidityAlert: false,
  lightAlert: false,
  updated: '还没有连接设备',
  online: false,
};

interface ArtLayerProps {
  kind: PotArtKind;
}

// 切盆时形象淡入，和设计稿的 swap 动效一致
function ArtLayer({ kind }: ArtLayerProps) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
    }).start();
  }, [kind, anim]);

  const motion = {
    opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }),
    transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1.02, 1.06] }) }],
  };

  return (
    <View style={styles.artTilt}>
      <Animated.View style={[styles.artInner, motion]}>
        <PotArt kind={kind} width={ART_W} />
      </Animated.View>
    </View>
  );
}

interface SensorProps {
  label: string;
  value: string;
  alert?: boolean;
  first?: boolean;
}

function Sensor({ label, value, alert, first }: SensorProps) {
  return (
    <View style={[styles.sensor, !first && styles.sensorDivider]}>
      <Text style={styles.sensorHead} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{label}</Text>
      <Text
        style={[
          styles.sensorValue,
          alert && styles.sensorValueAlert,
          value === '--' && styles.sensorValueMuted,
        ]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

interface PotCardProps {
  pot: PotView;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onOpen: () => void;
  /** 卡片顶部左侧的盆数文案，例如「共 1 盆」或「第 2 / 3 盆」 */
  metaText?: string;
  /** 卡片内的添加入口；不传则不显示，避免在别处复用时多出一个按钮 */
  onAddPot?: () => void;
}

export function PotCard({ pot, index, total, onPrev, onNext, onOpen, metaText, onAddPot }: PotCardProps) {
  const isEmpty = pot.kind === 'empty';
  const reducedMotion = useReducedMotion();
  // 按压缩放挂在整张卡上：卡片内部有独立的「添加」按钮，按压反馈不能再套一层 Pressable，
  // 否则 Web 上会出现 <button> 里嵌 <button> 的非法结构（React 会直接抛错）。
  const pressScale = useRef(new Animated.Value(1)).current;
  const setPressed = (toValue: number) => {
    if (reducedMotion) return;
    Animated.spring(pressScale, {
      toValue,
      useNativeDriver: true,
      speed: 40,
      bounciness: 0,
    }).start();
  };
  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.card, { transform: [{ scale: pressScale }] }]}>
        <Pressable
          onPress={onOpen}
          onPressIn={() => setPressed(0.994)}
          onPressOut={() => setPressed(1)}
          android_ripple={{ color: alpha(palette.brandPinkShadow, 0.06) }}
          accessibilityRole="button"
          accessibilityLabel={
            isEmpty ? '空花盆，点击查看添加方法' : pot.plantName + '，' + pot.status + '，点击进入花园'
          }
        >
        <View style={styles.clip}>
          <LinearGradient
            colors={[...potCardGradient]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={styles.stage}
          >
            {metaText || onAddPot ? (
              <View style={styles.topRow}>
                <Text style={styles.topTitle} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                  我的花盆
                </Text>
                {metaText ? (
                  <Text style={styles.topMeta} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                    {metaText}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <View style={styles.meta}>
              <View style={styles.chip}>
                <View style={[styles.chipDot, { backgroundColor: POT_ACCENT[pot.kind] }]} />
                <Text style={styles.chipText} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                  {isEmpty ? '未连接设备' : pot.room + ' · ' + POT_NAME[pot.kind]}
                </Text>
              </View>
              <Text style={styles.plantName} numberOfLines={1}>
                {pot.plantName}
              </Text>
              {pot.potName && pot.potName !== pot.plantName ? (
                <Text style={styles.potName} numberOfLines={1}>
                  {pot.potName}
                </Text>
              ) : null}
              <View style={styles.stateRow}>
                <View style={[styles.stateDot, { backgroundColor: TONE_COLOR[pot.tone] }]} />
                <Text style={[styles.stateText, { color: TONE_COLOR[pot.tone] }]} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{pot.status}</Text>
              </View>
            </View>
          </LinearGradient>

          <View style={styles.sensors}>
            <Sensor label="土壤湿度" value={pot.moisture} alert={pot.moistureAlert} first />
            <Sensor label="土温" value={pot.soilTemp} alert={pot.soilTempAlert} />
            <Sensor label="光照" value={pot.light} alert={pot.lightAlert} />
          </View>

        </View>

        <View style={styles.art} pointerEvents="none">
          <ArtLayer kind={pot.kind} />
        </View>
        </Pressable>

        {/* 页脚在整卡 Pressable 之外：卡内的「添加」本身是一个按钮，
            Web 上按钮不能嵌按钮（RNW 把 accessibilityRole="button" 渲染成真 <button>）。
            整卡点击由上方 Pressable 与页脚左侧的空白区共同承担。 */}
        <View style={styles.foot}>
          <Pressable
            onPress={onOpen}
            style={styles.footLeft}
            hitSlop={{ top: 13, bottom: 13 }}
            accessibilityRole="button"
            accessibilityLabel={isEmpty ? '空花盆，点击查看添加方法' : pot.plantName + '，点击进入花园'}
          >
            <View
              style={[
                styles.footDot,
                { backgroundColor: pot.online ? colors.success : colors['text-tertiary'] },
              ]}
            />
            <Text style={styles.footText} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
              {pot.updated}
              {pot.online ? ' · 设备在线' : ''}
            </Text>
          </Pressable>
          <View style={styles.footActions}>
            {onAddPot ? (
              <Pressable
                onPress={onAddPot}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="扫码添加花盆"
                style={({ pressed }) => [styles.footAdd, pressed && styles.footAddPressed]}
              >
                <Icons.Plus size={11} color={colors.primary} />
                <Text style={styles.footAddText} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>添加</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onOpen}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={isEmpty ? '查看添加方法' : '进入花园'}
            >
              <Text style={styles.footLink} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                {isEmpty ? '如何添加 ›' : '进入花园 ›'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>

      {total > 1 && (
        <View style={styles.pager}>
          <Pressable
            onPress={onPrev}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="上一个花盆"
            style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
          >
            <Icons.ChevronLeft size={16} color={colors['text-secondary']} />
          </Pressable>
          <Text style={styles.pagerCount}>
            {index + 1}/{total}
          </Text>
          <Pressable
            onPress={onNext}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="下一个花盆"
            style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
          >
            <Icons.ChevronRight size={16} color={colors['text-secondary']} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 22,
    elevation: 8,
  },
  clip: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  stage: {
    height: 212,
    paddingTop: 14,
    paddingLeft: 24,
    paddingRight: 24,
  },
  // 标题行收进卡片顶部：盆数 + 添加入口，替代原来卡片外那行标题
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 150,
    height: 24,
    marginBottom: 4,
  },
  topTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    letterSpacing: 0.3,
    color: colors['text-secondary'],
  },
  topMeta: {
    marginLeft: 6,
    fontSize: fontSize.xs,
    color: colors['text-tertiary'],
  },

  meta: {
    width: 184,
  },
  chip: {
    alignSelf: 'flex-start',
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: alpha(palette.white, 0.75),
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  chipText: {
    fontSize: fontSize.xs,
    color: colors['text-secondary'],
    letterSpacing: 0.2,
  },
  plantName: {
    marginTop: 9,
    ...typography.display,
    color: colors.text,
  },
  // 花盆名（用户在配网/编辑里起的名字），比植物名小一号
  potName: {
    marginTop: 4,
    fontSize: typography.label.fontSize,
    lineHeight: typography.label.lineHeight,
    color: colors['text-secondary'],
  },
  stateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 17,
  },
  stateDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  stateText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0.2,
  },
  sensors: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  sensor: {
    flex: 1,
    paddingHorizontal: 12,
  },
  sensorDivider: {
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  sensorHead: {
    fontSize: fontSize.xs,
    lineHeight: typography.caption.lineHeight,
    color: colors['text-tertiary'],
    letterSpacing: 0.2,
  },
  sensorValue: {
    marginTop: 3,
    fontSize: typography.body.fontSize,
    lineHeight: typography.body.lineHeight,
    fontWeight: fontWeight.bold,
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  // 越界读数：正红 + 加粗，与正常读数的深灰形成对比
  sensorValueAlert: {
    color: colors.error,
  },
  sensorValueMuted: {
    color: colors['text-tertiary'],
    fontWeight: fontWeight.medium,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    // 页脚已移出 .clip，底角要自己圆，否则卡片下缘会露出直角
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  footLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    marginRight: spacing.sm,
  },
  footDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginRight: 6,
  },
  footText: {
    fontSize: fontSize.xs,
    lineHeight: typography.caption.lineHeight,
    color: colors['text-tertiary'],
  },
  footActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginLeft: spacing.sm,
  },
  // 添加入口收进卡片页脚：不再单独占卡片外的一行
  footAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    minHeight: 28,
    paddingHorizontal: 9,
    borderRadius: borderRadius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  footAddPressed: {
    backgroundColor: alpha(palette.brandPinkShadow, 0.08),
  },
  footAddText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },
  footLink: {
    fontSize: fontSize.xs,
    lineHeight: typography.caption.lineHeight,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },
  art: {
    position: 'absolute',
    top: -80,
    right: -10,
    width: ART_W,
    height: ART_H,
    zIndex: 4,
  },
  // 3D 透视放在内层：外层 .art 只负责 zIndex。iOS 上带 3D transform 的兄弟节点会被卡片盖住，
  // 透视挂在 .art 上时整株植物会被卡片的渐变/白底压住（安卓不受影响）。
  artTilt: {
    transformOrigin: '74% 97%',
    transform: [{ perspective: 760 }, { rotateY: '-9deg' }, { rotateZ: '-1.2deg' }],
  },
  artInner: {
    transformOrigin: '50% 100%',
  },
  pager: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    paddingHorizontal: 3,
    borderRadius: 17,
    backgroundColor: alpha(palette.white, 0.92),
    zIndex: 6,
    elevation: 9,
  },
  navBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnPressed: {
    backgroundColor: alpha(palette.brandPinkShadow, 0.08),
  },
  pagerCount: {
    minWidth: 26,
    textAlign: 'center',
    fontSize: typography.caption.fontSize,
    color: colors['text-tertiary'],
    fontVariant: ['tabular-nums'],
  },
});