// 百科页的拍照识别入口
// 一张卡片 + 一个「拍照识别」按钮；点开后进入全屏相机页，相机页里可以拍照，也可以从相册选图。
// 识别走公开接口 /api/recognition/public/plant（不需要登录），识别成功后按名称匹配百科条目直接跳转。
import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Alert,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { PhotoCaptureModal } from './PhotoCaptureModal';
import { Icons } from './Icon';
import { colors, spacing, borderRadius, fontSize, fontWeight, touchTarget } from '../constants/theme';
import { palette } from '../theme/tokens';
import { getApiErrorMessage } from '../utils/resilience';
import axios from 'axios';
import { buildPhotoFormData } from '../utils/media';
import { API_BASE_URL } from '../services/config';
import { getPlants, Plant } from '../services/plantService';

type Phase = 'idle' | 'busy' | 'result' | 'error';

/** 识别结果只需要名字和置信度，用来匹配百科条目 */
interface IdentifyOutcome {
  name: string;
  confidence: number;
}

/** 走公开识别接口：百科页可能还没登录，公开接口不要求 token */
const recognizeByName = async (uri: string): Promise<IdentifyOutcome> => {
  const formData = await buildPhotoFormData(uri, 'plant.jpg', Platform.OS === 'web');
  const response = await axios.post(`${API_BASE_URL}/api/recognition/public/plant`, formData, {
    headers: Platform.OS === 'web' ? undefined : { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  });
  const data = response.data || {};
  const firstDetection = data.detections && data.detections.length > 0 ? data.detections[0] : null;
  return {
    name: data.name || firstDetection?.name || '未知植物',
    confidence: data.confidence ?? firstDetection?.confidence ?? 0,
  };
};

interface IdentifyEntryProps {
  /** 打开百科详情；匹配不到条目时不调用 */
  onOpenPlant: (plantId: number) => void;
}

const normalizeName = (value: string) => value.replace(/[\s·・\-_()（）]/g, '').toLowerCase();

/** 用识别出的名字在百科里找最接近的一条 */
const findEncyclopediaMatch = async (plantName: string): Promise<Plant | null> => {
  const keyword = plantName.replace(/[（(].*$/, '').trim();
  if (!keyword) return null;
  try {
    const data = await getPlants({ search: keyword, limit: 5 });
    const items = data.items || [];
    if (items.length === 0) return null;
    const target = normalizeName(plantName);
    const exact = items.find((item) => normalizeName(item.name) === target);
    if (exact) return exact;
    const contains = items.find((item) => {
      const name = normalizeName(item.name);
      return name.includes(normalizeName(keyword)) || normalizeName(keyword).includes(name);
    });
    return contains ?? items[0];
  } catch (error) {
    console.warn('[IdentifyEntry] 百科匹配失败', error);
    return null;
  }
};

export function IdentifyEntry({ onOpenPlant }: IdentifyEntryProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<IdentifyOutcome | null>(null);
  const [imageUri, setImageUri] = useState('');
  const [errorText, setErrorText] = useState('');
  const [opening, setOpening] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const busyRef = useRef(false);

  const recognizePhoto = async (uri: string) => {
    if (busyRef.current || !uri) return;
    busyRef.current = true;
    setPhase('busy');
    setErrorText('');
    try {
      setImageUri(uri);
      const recognition = await recognizeByName(uri);
      setResult(recognition);
      setPhase('result');
    } catch (error) {
      setErrorText(getApiErrorMessage(error, '识别失败，请检查网络后重试'));
      setPhase('error');
    } finally {
      busyRef.current = false;
    }
  };

  const handleOpenEncyclopedia = async () => {
    if (!result || opening) return;
    setOpening(true);
    try {
      const match = await findEncyclopediaMatch(result.name);
      if (match) {
        onOpenPlant(match.id);
      } else {
        Alert.alert('百科里还没有这条', `暂时没有「${result.name}」的百科条目，可以先换个角度重拍，或到首页把它加入花园。`);
      }
    } finally {
      setOpening(false);
    }
  };

  const reset = () => {
    setResult(null);
    setImageUri('');
    setErrorText('');
    setPhase('idle');
  };

  const { fontScale } = useWindowDimensions();
  const busy = phase === 'busy';
  const outcome = phase === 'result' ? result : null;
  const failed = phase === 'error' && !!errorText;
  const actionLabel = outcome ? '查看百科' : busy ? '识别中' : failed ? '重新识别' : '拍照识别';

  return (
    <View style={styles.card}>
      <View style={[styles.summary, { flexBasis: 172 * fontScale }]}>
        {outcome && imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.thumbnail} />
        ) : (
          <View style={styles.badge}>
            {outcome ? <Icons.Flower2 size={22} color={entryAccent} /> : <Icons.Camera size={22} color={entryAccent} />}
          </View>
        )}
        <View style={styles.copy}>
          <Text style={styles.title} accessibilityLiveRegion="polite">
            {outcome ? outcome.name : busy ? '正在识别植物…' : failed ? '没能完成识别' : '不认识这株植物？'}
          </Text>
          {failed ? (
            <Text style={[styles.detail, styles.errorText]} accessibilityRole="alert">{errorText}</Text>
          ) : (
            <Text style={styles.detail}>
              {outcome
                ? outcome.confidence > 0 ? `识别置信度 ${Math.round(outcome.confidence * 100)}%` : '识别完成'
                : busy ? '识别完成后可查看养护方法' : '拍照或从相册选图'}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        {outcome ? (
          <TouchableOpacity
            style={styles.secondaryBtn}
            activeOpacity={0.75}
            onPress={reset}
            accessibilityRole="button"
            accessibilityLabel="重新识别"
          >
            <Text style={styles.secondaryBtnText}>重拍</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.primaryBtn, (busy || opening) && styles.busyBtn]}
          activeOpacity={0.85}
          onPress={outcome ? handleOpenEncyclopedia : () => setCameraOpen(true)}
          disabled={busy || opening}
          accessibilityRole="button"
          accessibilityLabel={outcome ? `查看 ${outcome.name} 的百科` : actionLabel}
          aria-busy={busy || opening}
        >
          {busy || opening ? <ActivityIndicator size="small" color={colors.white} /> : null}
          <Text style={styles.primaryBtnText}>{opening ? '查找中' : actionLabel}</Text>
          {!busy && !opening ? <Icons.ChevronRight size={16} color={colors.white} /> : null}
        </TouchableOpacity>
      </View>
      {cameraOpen ? (
        <PhotoCaptureModal title="拍照识别植物" onClose={() => setCameraOpen(false)} onPhoto={recognizePhoto} />
      ) : null}
    </View>
  );
}

const entryAccent = palette.rose;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    marginHorizontal: spacing.lg,
    padding: 12,
    backgroundColor: palette.roseWash,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: palette.roseLine,
  },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexGrow: 1, flexShrink: 1 },
  badge: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.roseTint,
  },
  thumbnail: { width: 44, height: 44, borderRadius: borderRadius.md, backgroundColor: palette.roseTint },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  detail: { marginTop: 2, fontSize: fontSize.sm, color: colors['text-secondary'] },
  errorText: { color: entryAccent },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
    marginStart: 'auto',
    maxWidth: '100%',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.minimum,
    paddingHorizontal: 12,
    paddingVertical: spacing.sm,
    maxWidth: '100%',
    borderRadius: borderRadius.full,
    backgroundColor: entryAccent,
  },
  busyBtn: { backgroundColor: palette.roseDeep },
  primaryBtnText: { flexShrink: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
  secondaryBtn: {
    minHeight: touchTarget.minimum,
    minWidth: touchTarget.minimum,
    maxWidth: '100%',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: entryAccent },
});
