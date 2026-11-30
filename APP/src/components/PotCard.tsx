// 首页花盆卡片：一屏一盆，右上角切换，点击卡片进入花园
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, spacing } from '../constants/theme';
import { Icons } from './Icon';
import { PotArt, PotArtKind } from './PotArt';
import type { Device } from '../services/deviceService';

export type PotTone = 'ok' | 'warn' | 'off';

// 卡片需要的展示数据，和后端字段解耦
export interface PotView {
  key: string;
  kind: PotArtKind;
  plantName: string;
  nickname: string;
  room: string;
  status: string;
  tone: PotTone;
  moisture: string;
  soilTemp: string;
  light: string;
  updated: string;
  online: boolean;
}

const ART_W = 200;
const ART_H = Math.round(ART_W * (268 / 196));

const POT_ACCENT: Record<PotArtKind, string> = {
  fig: '#C57A55',
  pothos: '#D9D4C7',
  snake: '#9AA894',
  empty: '#B9A99A',
};

const POT_NAME: Record<PotArtKind, string> = {
  fig: '陶盆',
  pothos: '白瓷盆',
  snake: '灰陶盆',
  empty: '空盆',
};

const TONE_COLOR: Record<PotTone, string> = {
  ok: colors.success,
  warn: colors.primaryDark,
  off: colors['text-tertiary'],
};

const KINDS: PotArtKind[] = ['fig', 'pothos', 'snake'];

function kindFor(name: string, index: number): PotArtKind {
  if (name.indexOf('琴叶') >= 0 || name.indexOf('橡皮') >= 0) return 'fig';
  if (name.indexOf('绿萝') >= 0) return 'pothos';
  if (name.indexOf('虎尾') >= 0 || name.indexOf('虎皮') >= 0 || name.indexOf('兰') >= 0) return 'snake';
  return KINDS[index % KINDS.length];
}

function fmtPercent(value?: number | null): string {
  if (value === null || value === undefined) return '--';
  return Math.round(value) + '%';
}

function fmtTemp(value?: number | null): string {
  if (value === null || value === undefined) return '--';
  return Number(value).toFixed(1) + '℃';
}

function fmtLux(value?: number | null): string {
  if (value === null || value === undefined) return '--';
  if (value >= 1000) return (value / 1000).toFixed(1) + 'k';
  return String(Math.round(value));
}

function fmtAgo(minutes: number | null): string {
  if (minutes === null) return '暂无数据';
  if (minutes <= 0) return '刚刚更新';
  if (minutes < 60) return minutes + ' 分钟前';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前';
  return Math.floor(minutes / 1440) + ' 天前';
}

// 全部换算成卡片文案，判断在线与缺水状态
export function potViewFromDevice(device: Device, index: number): PotView {
  const plantName = (device.plant_name || device.name || '未命名植物').trim();
  const kind = kindFor(plantName + ' ' + (device.name || ''), index);
  const reading = device.latest || null;
  const seen = device.last_seen ? new Date(device.last_seen).getTime() : 0;
  const minutes = seen ? Math.max(0, Math.round((Date.now() - seen) / 60000)) : null;
  const online = minutes !== null && minutes < 5;
  const tone: PotTone = device.need_water ? 'warn' : online ? 'ok' : 'off';

  return {
    key: device.code,
    kind,
    plantName,
    nickname: (device.name || device.code).trim(),
    room: (device.location || '未设置位置').trim(),
    status: device.need_water ? '该浇水了' : online ? '状态良好' : '设备离线',
    tone,
    moisture: fmtPercent(reading ? reading.soil_moisture : null),
    soilTemp: fmtTemp(reading ? reading.soil_temp : null),
    light: fmtLux(reading ? reading.light_lux : null),
    updated: fmtAgo(minutes),
    online,
  };
}

// 未连接设备时的演示花盆，保证首页形态完整
export const DEMO_POTS: PotView[] = [
  {
    key: 'demo-fig',
    kind: 'fig',
    plantName: '琴叶榕',
    nickname: '小琴',
    room: '客厅',
    status: '状态良好',
    tone: 'ok',
    moisture: '42%',
    soilTemp: '22.4℃',
    light: '8.2k',
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-pothos',
    kind: 'pothos',
    plantName: '绿萝',
    nickname: '大叶',
    room: '南阳台',
    status: '该浇水了',
    tone: 'warn',
    moisture: '28%',
    soilTemp: '24.1℃',
    light: '21.6k',
    updated: '演示数据',
    online: false,
  },
  {
    key: 'demo-snake',
    kind: 'snake',
    plantName: '虎尾兰',
    nickname: '阿虎',
    room: '北卧室',
    status: '状态良好',
    tone: 'ok',
    moisture: '55%',
    soilTemp: '20.8℃',
    light: '3.4k',
    updated: '演示数据',
    online: false,
  },
];

// 还没有任何设备时的空盆状态：卡片结构不变，只是没有读数
export const EMPTY_POT: PotView = {
  key: 'empty',
  kind: 'empty',
  plantName: '空花盆',
  nickname: '上电后 10 秒自动出现',
  room: '未连接设备',
  status: '等待添加',
  tone: 'off',
  moisture: '--',
  soilTemp: '--',
  light: '--',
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
      <Text style={styles.sensorHead}>{label}</Text>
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
}

export function PotCard({ pot, index, total, onPrev, onNext, onOpen }: PotCardProps) {
  const isEmpty = pot.kind === 'empty';
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onOpen}
        android_ripple={{ color: 'rgba(244,68,102,0.06)' }}
        accessibilityRole="button"
        accessibilityLabel={
          isEmpty ? '空花盆，点击查看添加方法' : pot.plantName + '，' + pot.status + '，点击进入花园'
        }
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      >
        <View style={styles.clip}>
          <LinearGradient
            colors={['#F6F8F3', '#E7ECE1']}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={styles.stage}
          >
            <View style={styles.meta}>
              <View style={styles.chip}>
                <View style={[styles.chipDot, { backgroundColor: POT_ACCENT[pot.kind] }]} />
                <Text style={styles.chipText} numberOfLines={1}>
                  {isEmpty ? '未连接设备' : pot.room + ' · ' + POT_NAME[pot.kind]}
                </Text>
              </View>
              <Text style={styles.plantName} numberOfLines={1}>
                {pot.plantName}
              </Text>
              <Text style={styles.nickname} numberOfLines={1}>
                {pot.nickname}
              </Text>
              <View style={styles.stateRow}>
                <View style={[styles.stateDot, { backgroundColor: TONE_COLOR[pot.tone] }]} />
                <Text style={[styles.stateText, { color: TONE_COLOR[pot.tone] }]}>{pot.status}</Text>
              </View>
            </View>
          </LinearGradient>

          <View style={styles.sensors}>
            <Sensor label="土壤湿度" value={pot.moisture} alert={pot.tone === 'warn'} first />
            <Sensor label="土温" value={pot.soilTemp} />
            <Sensor label="光照" value={pot.light} />
          </View>

          <View style={styles.foot}>
            <View style={styles.footLeft}>
              <View
                style={[
                  styles.footDot,
                  { backgroundColor: pot.online ? colors.success : colors['text-tertiary'] },
                ]}
              />
              <Text style={styles.footText} numberOfLines={1}>
                {pot.updated}
                {pot.online ? ' · 设备在线' : ''}
              </Text>
            </View>
            <Text style={styles.footLink}>{isEmpty ? '如何添加 ›' : '进入花园 ›'}</Text>
          </View>
        </View>

        <View style={styles.art} pointerEvents="none">
          <ArtLayer kind={pot.kind} />
        </View>
      </Pressable>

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
  cardPressed: {
    transform: [{ scale: 0.994 }],
  },
  clip: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  stage: {
    height: 212,
    paddingTop: 22,
    paddingLeft: 24,
    paddingRight: 24,
  },
  meta: {
    width: 184,
  },
  chip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  chipText: {
    fontSize: 11,
    color: colors['text-secondary'],
    letterSpacing: 0.2,
  },
  plantName: {
    marginTop: 9,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: 0.2,
  },
  nickname: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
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
    fontSize: 11.5,
    fontWeight: '600',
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
    fontSize: 11,
    lineHeight: 14,
    color: colors['text-tertiary'],
    letterSpacing: 0.2,
  },
  sensorValue: {
    marginTop: 3,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  sensorValueAlert: {
    color: colors.primaryDark,
  },
  sensorValueMuted: {
    color: colors['text-tertiary'],
    fontWeight: '500',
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
    fontSize: 11.5,
    lineHeight: 16,
    color: colors['text-tertiary'],
  },
  footLink: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.primary,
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
    backgroundColor: 'rgba(255,255,255,0.92)',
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
    backgroundColor: 'rgba(244,68,102,0.08)',
  },
  pagerCount: {
    minWidth: 26,
    textAlign: 'center',
    fontSize: 11,
    color: colors['text-tertiary'],
    fontVariant: ['tabular-nums'],
  },
});
