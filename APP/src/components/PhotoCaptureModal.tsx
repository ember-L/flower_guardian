import React, { useEffect, useRef, useState } from 'react';
import { Modal, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { Icons } from './Icon';
import { colors, spacing, borderRadius, fontSize, fontWeight, touchTarget, alpha, palette } from '../constants/theme';
import { cameraPalette } from '../theme/domain';
import { selectFromGallery } from '../services/recognitionService';

interface PhotoCaptureModalProps {
  title: string;
  onClose: () => void;
  onPhoto: (uri: string) => void;
}

export function PhotoCaptureModal({ title, onClose, onPhoto }: PhotoCaptureModalProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const camera = useRef<CameraView>(null);
  const active = useRef(true);
  const pending = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const close = () => {
    active.current = false;
    onClose();
  };

  const run = async (action: () => Promise<string | void>, failure: string) => {
    if (pending.current || !active.current) return;
    pending.current = true;
    setWorking(true);
    setError('');
    try {
      const uri = await action();
      if (uri && active.current) {
        close();
        onPhoto(uri);
      }
    } catch {
      if (active.current) setError(failure);
    } finally {
      pending.current = false;
      if (active.current) setWorking(false);
    }
  };

  const cameraUnavailable = cameraStatus === 'unavailable';
  const canPreview = permission?.granted && !cameraUnavailable;
  const canCapture = permission?.granted && cameraStatus === 'ready' && !working;
  const canSwitch = permission?.granted && cameraStatus !== 'starting' && !working;
  const nextFacing = facing === 'back' ? 'front' : 'back';

  const switchCamera = () => {
    if (!canSwitch || pending.current || !active.current) return;
    setCameraStatus('starting');
    setFacing(nextFacing);
    setError('');
  };

  return (
    <Modal animationType="slide" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <View style={styles.screen}>
        <StatusBar barStyle="light-content" />
        {/* iOS 的 onCameraReady 只在预览启动时触发，切换镜头需要重新挂载。 */}
        {canPreview ? (
          <CameraView
            key={facing}
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing={facing}
            onCameraReady={() => setCameraStatus('ready')}
            onMountError={() => setCameraStatus('unavailable')}
          />
        ) : null}

        {/* 使用外层 Provider 的 inset，避免 iOS Modal 内的关闭按钮被系统状态栏挡住。 */}
        <View style={[styles.chrome, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]} pointerEvents="box-none">
          <View style={styles.header}>
            <TouchableOpacity style={styles.close} onPress={close} accessibilityRole="button" accessibilityLabel="关闭拍照">
              <Icons.X size={22} color={colors.white} />
            </TouchableOpacity>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            <View style={styles.closeSpacer} />
          </View>

          {!canPreview ? (
            <View style={styles.fallback}>
              <Icons.Camera size={34} color={colors.primaryLight} />
              <Text style={styles.fallbackTitle}>{cameraUnavailable ? '相机不可用' : '需要相机权限'}</Text>
              <Text style={styles.fallbackText}>也可以直接从相册选一张植物照片。</Text>
              {!cameraUnavailable && permission?.canAskAgain !== false ? (
                <TouchableOpacity
                  style={styles.permission}
                  disabled={working}
                  accessibilityRole="button"
                  onPress={() => run(async () => { await requestPermission(); }, '无法访问相机，请检查系统权限。')}
                >
                  <Text style={styles.actionText}>允许使用相机</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : <View style={styles.previewSpace} pointerEvents="none" />}

          <View style={styles.bottom}>
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            <View style={styles.controls}>
              <TouchableOpacity
                style={styles.sideAction}
                disabled={working}
                accessibilityRole="button"
                accessibilityLabel="从相册选择照片"
                onPress={() => run(async () => {
                  const selection = await selectFromGallery();
                  if (!selection.canceled) return selection.assets?.[0]?.uri;
                }, '无法从相册选图，请检查权限后重试。')}
              >
                <Icons.Image size={22} color={colors.white} />
                <Text style={styles.actionText}>相册选图</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.shutter, !canCapture && styles.disabled]}
                disabled={!canCapture}
                accessibilityRole="button"
                accessibilityLabel="拍照"
                onPress={() => run(async () => {
                  const photo = await camera.current?.takePictureAsync({ quality: 0.8 });
                  if (!photo?.uri) throw new Error('未获取到照片');
                  return photo.uri;
                }, '拍照失败，请重试或从相册选图。')}
              >
                <View style={styles.shutterInner} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sideAction, !canSwitch && styles.disabled]}
                disabled={!canSwitch}
                accessibilityRole="button"
                accessibilityLabel={nextFacing === 'front' ? '切换到前置摄像头' : '切换到后置摄像头'}
                onPress={switchCamera}
              >
                <Icons.RefreshCw size={22} color={colors.white} />
                <Text style={styles.actionText}>切换镜头</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: cameraPalette.screen },
  chrome: { ...StyleSheet.absoluteFill, zIndex: 2, justifyContent: 'space-between' },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: alpha(palette.cameraSurface, 0.84),
  },
  close: {
    width: touchTarget.minimum, height: touchTarget.minimum, borderRadius: borderRadius.full,
    alignItems: 'center', justifyContent: 'center', backgroundColor: cameraPalette.chip,
  },
  closeSpacer: { width: touchTarget.minimum },
  title: { flex: 1, textAlign: 'center', color: colors.white, fontSize: fontSize.lg, fontWeight: fontWeight.semibold },
  previewSpace: { flex: 1 },
  fallback: { flexShrink: 1, alignItems: 'center', paddingHorizontal: spacing.lg, gap: spacing.sm },
  fallbackTitle: { color: colors.white, fontSize: fontSize.lg, fontWeight: fontWeight.bold, textAlign: 'center' },
  fallbackText: { color: cameraPalette.pill, fontSize: fontSize.sm, textAlign: 'center' },
  permission: {
    minHeight: touchTarget.minimum, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    marginTop: spacing.sm, borderRadius: borderRadius.full, backgroundColor: palette.rose,
  },
  bottom: { backgroundColor: alpha(palette.cameraSurface, 0.84), paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sideAction: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: touchTarget.comfortable },
  actionText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, textAlign: 'center' },
  shutter: {
    width: 68, height: 68, borderRadius: borderRadius.full, borderWidth: 3, borderColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  shutterInner: { width: 52, height: 52, borderRadius: borderRadius.full, backgroundColor: colors.white },
  disabled: { opacity: 0.38 },
  error: { marginBottom: spacing.sm, color: cameraPalette.error, fontSize: fontSize.sm, textAlign: 'center' },
});
