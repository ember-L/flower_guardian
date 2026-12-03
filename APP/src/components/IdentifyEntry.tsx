// 百科页页头里的拍照识别入口
// 就是一颗相机图标，和花园、商城的页头操作同一形状；点开后进入全屏相机页，可以拍照，也可以从相册选图。
// 识别走公开接口 /api/recognition/public/plant（不需要登录），识别结果交给调用方去匹配百科条目。
import React, { useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { PhotoCaptureModal } from './PhotoCaptureModal';
import { Icons } from './Icon';
import { colors, borderRadius, touchTarget } from '../constants/theme';
import { palette } from '../theme/tokens';
import { getApiErrorMessage } from '../utils/resilience';
import axios from 'axios';
import { buildPhotoFormData } from '../utils/media';
import { API_BASE_URL } from '../services/config';

/** 识别结果只需要名字和置信度，用来匹配百科条目 */
export interface IdentifyOutcome {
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
  /** 识别成功后把结果交给调用方；匹配百科、跳转详情都由页面决定 */
  onRecognized: (outcome: IdentifyOutcome) => void;
}

export function IdentifyEntry({ onRecognized }: IdentifyEntryProps) {
  const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const busyRef = useRef(false);

  const recognizePhoto = async (uri: string) => {
    if (busyRef.current || !uri) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const recognition = await recognizeByName(uri);
      onRecognized(recognition);
    } catch (error) {
      Alert.alert('识别失败', getApiErrorMessage(error, '识别失败，请检查网络后重试'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={styles.button}
        activeOpacity={0.75}
        onPress={() => setCameraOpen(true)}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="拍照识别植物"
        accessibilityHint="打开相机，拍下植物后到百科里找它"
        aria-busy={busy}
      >
        {busy ? (
          <ActivityIndicator size="small" color={palette.roseDeep} />
        ) : (
          <Icons.Camera size={20} color={palette.roseDeep} />
        )}
      </TouchableOpacity>
      {cameraOpen ? (
        <PhotoCaptureModal title="拍照识别植物" onClose={() => setCameraOpen(false)} onPhoto={recognizePhoto} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // 与 TabHero 的操作按钮同一形状：页头右侧一颗方形图标
  button: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.control,
    borderWidth: 1,
    borderColor: palette.roseLine,
    backgroundColor: colors.surface,
  },
});
