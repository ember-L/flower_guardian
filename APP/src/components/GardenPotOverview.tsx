import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Icons } from './Icon';
import { PotArt } from './PotArt';
import type { UserPlant } from '../services/plantService';
import { API_BASE_URL } from '../services/config';
import { toAbsoluteUrl } from '../utils/media';
import { kindFor } from '../utils/potStyle';
import { gardenSensorReadings, gardenSensorSummary, type PotView } from '../utils/potView';
import { gardenPotStatus } from '../utils/gardenPotStatus';
import { safeText } from '../utils/resilience';
import { gardenPalette } from '../theme/domain';
import { typography, fontWeight, borderRadius, spacing } from '../constants/theme';

export const gardenLocations: Record<string, string> = {
  'south-balcony': '南阳台', 'north-bedroom': '北卧室', 'living-room': '客厅', office: '办公室', other: '其他位置',
};

export const gardenPotPanel = {
  backgroundColor: gardenPalette.surface,
  borderColor: gardenPalette.line,
  borderWidth: 1,
  borderRadius: borderRadius.lg,
  overflow: 'hidden',
} as const;

export function GardenPotHero({ plant, view, detail = false, loading = false, onReprovision }: {
  plant: UserPlant; view?: PotView; detail?: boolean; loading?: boolean; onReprovision?: (code: string) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const compact = fontScale >= 1.5;
  const [failedCover, setFailedCover] = useState('');
  const photo = toAbsoluteUrl(API_BASE_URL, plant.image_url);
  const name = safeText(plant.plant_name, 60);
  const title = safeText(plant.nickname, 40) || name || '未命名植物';
  const location = gardenLocations[plant.location || 'other'] || plant.location || gardenLocations.other;
  const status = gardenPotStatus({ deviceCode: plant.device_code, view, loading });
  const statusColor = status.tone === 'online' ? gardenPalette.plant : status.tone === 'offline' ? gardenPalette.offline : gardenPalette.muted;
  const deviceCode = plant.device_code;
  const canReprovision = status.key === 'offline' && !!deviceCode && !!onReprovision;
  const artKind = view?.kind && view.kind !== 'empty' ? view.kind : kindFor(plant.plant_name || '', 0);

  return (
    <View style={[styles.hero, detail && styles.detailHero, compact && styles.stackedHero]}>
      <View style={styles.identity}>
        <View style={styles.metaRow}>
          <Text style={[styles.name, detail && styles.detailName]} numberOfLines={2} accessibilityRole={detail ? 'header' : undefined}>{title}</Text>
          {!detail && <Icons.ChevronRight size={16} color={gardenPalette.accentInk} />}
        </View>
        {name && name !== title ? <Text style={styles.species} numberOfLines={1}>{name}</Text> : null}
        <View style={styles.metaRow}>
          <Icons.MapPin size={13} color={gardenPalette.muted} />
          <Text style={styles.muted} numberOfLines={1}>{location}</Text>
        </View>
        <View style={[styles.status, status.tone === 'offline' && styles.statusOffline]}>
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>{status.label}</Text>
          {canReprovision ? (
            <TouchableOpacity
              onPress={() => onReprovision(deviceCode as string)}
              style={styles.statusAction}
              hitSlop={{ top: 14, bottom: 14, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={`为 ${deviceCode} 重新配网`}
              accessibilityHint="打开花盆 Wi-Fi 配网页面，重新配网"
            >
              <Icons.WifiOff size={14} color={gardenPalette.offline} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      <View style={[styles.art, detail && styles.detailArt, !detail && compact && styles.compactArt]}>
        {photo && photo !== failedCover ? (
          <Image source={{ uri: photo }} resizeMode="cover" style={StyleSheet.absoluteFill} onError={() => setFailedCover(photo)} />
        ) : (
          <View style={styles.illustration}>
            <PotArt kind={artKind} width={detail ? 92 : compact ? 60 : 76} />
          </View>
        )}
      </View>
    </View>
  );
}

const sensorIcons = [Icons.Thermometer, Icons.Thermometer, Icons.Droplets, Icons.Sun];
const shortSensorLabels = ['土温', '气温', '湿度', '光照'];

export function GardenPotSensors({ view, detail = false, loading = false, connected = false, deviceCode }: {
  view?: PotView; detail?: boolean; loading?: boolean; connected?: boolean; deviceCode?: string | null;
}) {
  const { fontScale } = useWindowDimensions();
  const [soil, ...otherReadings] = gardenSensorReadings(view);
  const hasData = [soil, ...otherReadings].some(reading => reading.value !== '--');
  const offline = view?.online === false;

  return (
    <View style={[styles.sensors, detail && styles.detailSensors]}>
      <View style={styles.sensorHeader}>
        <Text accessibilityRole={detail ? 'header' : undefined} style={[styles.sensorTitle, !detail && styles.compactSensorTitle]}>{detail ? '环境监测' : '实时环境'}</Text>
        {hasData && (
          <Text style={styles.readingTime} numberOfLines={1}>
            {gardenSensorSummary(view)}
            {view?.updated && view.updated !== '暂无数据' && !(detail && offline) ? ` · ${view.updated}` : ''}
          </Text>
        )}
      </View>
      {detail ? <GardenPotOfflineNotice deviceCode={deviceCode} view={view} loading={loading} /> : null}
      {hasData ? (
        <>
          <View style={[styles.soilRow, soil.alert && !offline && styles.soilRowAlert]}>
            <View style={styles.metaRow}>
              <Icons.Droplets size={detail ? 20 : 16} color={soil.alert && !offline ? gardenPalette.alert : gardenPalette.accentInk} />
              <Text style={[styles.soilLabel, soil.alert && !offline && styles.alertValue]}>{soil.label}</Text>
            </View>
            <Text style={[styles.soilValue, detail && styles.detailSoilValue, soil.alert && !offline && styles.alertValue, soil.value === '--' && styles.mutedValue]}>
              {soil.value === '--' ? '—' : soil.value}
            </Text>
          </View>
          <View style={[styles.readingGrid, detail && styles.detailReadingGrid]}>
            {otherReadings.map((reading, index) => {
              const SensorIcon = sensorIcons[index];
              const label = detail || fontScale >= 1.5 ? reading.label : shortSensorLabels[index];
              return (
                <View key={reading.label} style={[styles.readingCell, detail && styles.detailReadingCell, fontScale >= 1.5 && styles.scaledReadingCell]}>
                  <SensorIcon size={detail ? 18 : 14} color={reading.alert && !offline ? gardenPalette.alert : gardenPalette.muted} />
                  <View style={styles.readingCopy}>
                    <Text style={[styles.muted, !detail && styles.compactReadingLabel]} numberOfLines={1}>{label}</Text>
                    <Text style={[styles.readingValue, detail && styles.detailValue, reading.value === '--' && styles.mutedValue, reading.alert && !offline && styles.alertValue]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                      {reading.value === '--' ? '—' : reading.value}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <View style={styles.emptyReading}>
          <Icons.Sun size={16} color={gardenPalette.muted} />
          <Text style={styles.muted}>{loading ? '正在获取传感器读数…' : connected ? '暂无传感器读数' : '连接花盆后可查看湿度、温度和光照'}</Text>
        </View>
      )}
    </View>
  );
}

// 断网图标就在「设备离线」胶囊里，不额外占一行。
// 详情页只交代读数有多旧——重新配网的入口已经在胶囊里，这里不再重复教人点哪儿。
export function GardenPotOfflineNotice({ deviceCode, view, loading = false }: {
  deviceCode?: string | null;
  view?: PotView;
  loading?: boolean;
}) {
  const status = gardenPotStatus({ deviceCode, view, loading });
  if (status.key !== 'offline' || !deviceCode) return null;
  const updated = view?.updated && view.updated !== '暂无数据' ? view.updated : '';
  return (
    <View style={styles.offlineHint} accessibilityLabel={`设备离线，下面是断网前的读数${updated ? `，${updated}更新` : ''}`}>
      <Icons.WifiOff size={13} color={gardenPalette.offline} />
      <Text style={styles.offlineHintText} numberOfLines={2}>
        断网前的读数{updated ? <Text style={styles.offlineHintMeta}> · {updated}更新</Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, backgroundColor: gardenPalette.faint },
  detailHero: { padding: spacing.lg, gap: spacing.md },
  stackedHero: { flexDirection: 'column', alignItems: 'flex-start' },
  identity: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  muted: { ...typography.label, color: gardenPalette.muted, flexShrink: 1 },
  name: { ...typography.title, flexShrink: 1, fontWeight: fontWeight.bold, color: gardenPalette.ink },
  detailName: { ...typography.display },
  species: { ...typography.body, color: gardenPalette.muted },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', maxWidth: '100%', paddingLeft: spacing.sm, paddingRight: spacing.sm, paddingVertical: spacing.xs, borderRadius: borderRadius.full, backgroundColor: gardenPalette.surface },
  statusOffline: { backgroundColor: gardenPalette.alertWash },
  statusText: { ...typography.label, fontWeight: fontWeight.semibold, flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  // 和文案之间用一根发丝线分开，读作「状态 + 动作」，而不是一个贴在旁边的圆片
  statusAction: { alignItems: 'center', justifyContent: 'center', marginLeft: 2, paddingLeft: spacing.xs, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: gardenPalette.line },
  art: { width: 80, height: 88, borderRadius: borderRadius.md, backgroundColor: gardenPalette.wash, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  detailArt: { width: 104, height: 112 },
  compactArt: { width: 64, height: 72 },
  illustration: { transform: [{ translateY: -6 }] },

  sensors: { paddingHorizontal: spacing.sm, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.xs },
  detailSensors: { padding: spacing.lg, gap: spacing.md },
  sensorHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: spacing.sm, rowGap: spacing.xs },
  sensorTitle: { ...typography.subhead, color: gardenPalette.ink },
  compactSensorTitle: { ...typography.label, fontWeight: fontWeight.semibold },
  readingTime: { ...typography.caption, color: gardenPalette.muted, flexShrink: 1 },
  soilRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: borderRadius.md, backgroundColor: gardenPalette.wash },
  soilRowAlert: { backgroundColor: gardenPalette.alertWash },
  soilLabel: { ...typography.label, color: gardenPalette.accentInk, fontWeight: fontWeight.semibold, flexShrink: 1 },
  soilValue: { ...typography.title, color: gardenPalette.accentInk, fontWeight: fontWeight.bold, fontVariant: ['tabular-nums'] },
  detailSoilValue: { ...typography.display },
  readingGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  detailReadingGrid: { gap: spacing.sm },
  readingCell: { flexGrow: 1, flexBasis: '22%', minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs, paddingHorizontal: spacing.xs, borderRadius: borderRadius.sm, backgroundColor: gardenPalette.background },
  scaledReadingCell: { flexBasis: '45%', padding: spacing.sm },
  detailReadingCell: { flexBasis: '45%', padding: spacing.md, gap: spacing.sm, borderRadius: borderRadius.md },
  readingCopy: { flex: 1, minWidth: 0 },
  compactReadingLabel: { ...typography.caption },
  readingValue: { ...typography.body, color: gardenPalette.ink, fontWeight: fontWeight.semibold, fontVariant: ['tabular-nums'] },
  detailValue: { ...typography.bodyLarge, fontWeight: fontWeight.semibold },
  emptyReading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  mutedValue: { color: gardenPalette.muted },
  alertValue: { color: gardenPalette.alert },

  // 详情里紧贴身份区的一行说明：交代读数有多旧，不重复配网入口。
  offlineHint: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: borderRadius.md, backgroundColor: gardenPalette.alertWash },
  offlineHintText: { ...typography.caption, color: gardenPalette.offline, flexShrink: 1 },
  offlineHintMeta: { color: gardenPalette.muted },
});
