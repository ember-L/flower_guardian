import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Icons } from './Icon';
import { PotArt } from './PotArt';
import type { UserPlant } from '../services/plantService';
import { API_BASE_URL } from '../services/config';
import { toAbsoluteUrl } from '../utils/media';
import { kindFor, type PlantStyle } from '../utils/potStyle';
import { gardenSensorReadings, gardenSensorSummary, type PotView } from '../utils/potView';
import { safeText } from '../utils/resilience';
import { gardenPalette } from '../theme/domain';
import { typography, fontWeight, borderRadius } from '../constants/theme';



export const gardenLocations: Record<string, string> = {
  'south-balcony': '南阳台', 'north-bedroom': '北卧室', 'living-room': '客厅', office: '办公室', other: '其他位置',
};

export function GardenPotHero({ plant, kind, view, detail = false, loading = false }: {
  plant: UserPlant; kind?: PlantStyle; view?: PotView; detail?: boolean; loading?: boolean;
}) {
  const [failedCover, setFailedCover] = useState('');
  const photo = toAbsoluteUrl(API_BASE_URL, plant.image_url);
  const name = safeText(plant.plant_name, 60);
  const title = safeText(plant.nickname, 40) || name || '未命名植物';
  const location = gardenLocations[plant.location || 'other'] || plant.location;
  const status = !plant.device_code ? '未连接设备' : loading ? '正在查询设备' : !view ? '设备状态未知' : view.online ? '设备在线' : '设备离线';
  const statusColor = !view ? gardenPalette.muted : view.online ? gardenPalette.plant : gardenPalette.offline;

  return (
    <View style={[styles.hero, detail && styles.detailHero]}>
      <View style={styles.identity}>
        <View style={styles.location}>
          <Icons.MapPin size={13} color={gardenPalette.muted} />
          <Text style={styles.muted} numberOfLines={1}>{location}</Text>
        </View>
        <Text style={[styles.name, detail && styles.detailName]} numberOfLines={2}>{title}</Text>
        {name && name !== title ? <Text style={styles.species} numberOfLines={1}>{name}</Text> : null}
        <View style={styles.status}>
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>{status}</Text>
        </View>
      </View>
      <View style={[styles.art, detail && styles.detailArt]}>
        {photo && photo !== failedCover ? (
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} onError={() => setFailedCover(photo)} />
        ) : (
          <PotArt kind={kind ?? (view?.kind && view.kind !== 'empty' ? view.kind : kindFor(name, 0))} width={detail ? 84 : 72} />
        )}
      </View>
    </View>
  );
}

const sensorIcons = [Icons.Droplets, Icons.Thermometer, Icons.Thermometer, Icons.Droplets, Icons.Sun];

export function GardenPotSensors({ view, detail = false, loading = false }: {
  view?: PotView; detail?: boolean; loading?: boolean;
}) {
  const [soil, ...other] = gardenSensorReadings(view);
  const reading = (cell: typeof soil, index: number) => {
    const SensorIcon = sensorIcons[index];
    return (
      <View key={cell.label} style={index === 0 ? [styles.mainReading, detail ? styles.detailMainReading : styles.compactMainReading] : styles.reading}>
        <View style={styles.readingLabel}>
          {detail || index === 0 ? <SensorIcon size={14} color={gardenPalette.muted} /> : null}
          <Text style={styles.muted}>{cell.label}</Text>
        </View>
        <Text style={[styles.value, index === 0 && styles.mainValue, cell.value === '--' ? styles.mutedValue : cell.alert && styles.alertValue]}>
          {cell.value === '--' ? '—' : cell.value}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.sensors}>
      <View style={styles.sensorHeader}>
        <Text accessibilityRole={detail ? 'header' : undefined} style={[styles.sensorTitle, detail && styles.detailSensorTitle]}>环境监测</Text>
        <Text style={styles.muted}>{loading ? '正在获取读数' : gardenSensorSummary(view)}</Text>
      </View>
      <View style={[styles.sensorRow, detail && styles.detailSensorRow]}>
        {reading(soil, 0)}
        <View style={[styles.metricGrid, !detail && styles.compactMetricGrid]}>
          <View style={styles.metricRow}>{other.slice(0, 2).map((cell, index) => reading(cell, index + 1))}</View>
          <View style={styles.metricRow}>{other.slice(2).map((cell, index) => reading(cell, index + 3))}</View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: gardenPalette.wash },
  detailHero: { padding: 16, minHeight: 154 },
  identity: { flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-start' },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  muted: { color: gardenPalette.muted, fontSize: typography.label.fontSize, flexShrink: 1 },
  name: { ...typography.display, color: gardenPalette.ink },
  detailName: { fontSize: typography.display.fontSize },
  species: { color: gardenPalette.muted, fontSize: typography.body.fontSize },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4, marginTop: 3, backgroundColor: gardenPalette.surface, maxWidth: '100%' },
  statusText: { fontSize: typography.caption.fontSize, fontWeight: fontWeight.bold, flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  art: { width: 96, height: 100, borderRadius: borderRadius.xl, backgroundColor: gardenPalette.faint, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  detailArt: { width: 116, height: 118, borderRadius: 20 },
  sensors: { padding: 12, gap: 9 },
  sensorHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 8, rowGap: 2 },
  sensorTitle: { color: gardenPalette.ink, fontSize: typography.label.fontSize, fontWeight: fontWeight.bold },
  detailSensorTitle: { fontSize: typography.subhead.fontSize },
  sensorRow: { flexDirection: 'row', gap: 8 },
  detailSensorRow: { flexDirection: 'column' },
  mainReading: { minWidth: 0, justifyContent: 'center', gap: 3, padding: 8, borderRadius: 12, backgroundColor: gardenPalette.wash },
  compactMainReading: { flex: 0.85 },
  detailMainReading: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, padding: 12 },
  metricGrid: { minWidth: 0, gap: 6 },
  compactMetricGrid: { flex: 2 },
  metricRow: { flexDirection: 'row', gap: 6 },
  reading: { flex: 1, minWidth: 0, gap: 2, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: gardenPalette.background, borderRadius: 8 },
  readingLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  value: { color: gardenPalette.ink, fontSize: typography.body.fontSize, fontWeight: fontWeight.bold, fontVariant: ['tabular-nums'] },
  mainValue: { fontSize: typography.title.fontSize, color: gardenPalette.accentInk, fontVariant: ['tabular-nums'] },
  mutedValue: { color: gardenPalette.muted },
  alertValue: { color: gardenPalette.alert },
});
