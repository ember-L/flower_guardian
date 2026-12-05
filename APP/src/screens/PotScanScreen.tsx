// 花盆二维码扫码页：全屏相机 + 手电筒 + 手动输入兜底
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Icons } from '../components/Icon';
import { colors, spacing, borderRadius, fontSize, fontWeight, typography, alpha, palette } from '../constants/theme';
import { normalizeDeviceCode, parseDeviceQr } from '../utils/deviceQr';
import { claimDevice } from '../services/deviceService';

interface PotScanScreenProps {
  onGoBack?: () => void;
  onNavigate?: (page: any, params?: any) => void;
  currentTab?: any;
  onTabChange?: any;
  isLoggedIn?: boolean;
  onRequireLogin?: () => void;
}

const INVALID_HINT = '不是护花使者的花盆码，请重试';
const INVALID_HINT_MS = 1500;

// 从 axios 错误里取 HTTP 状态码；取不到按网络错误处理
function statusOf(error: unknown): number | undefined {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return typeof status === 'number' ? status : undefined;
}

export function PotScanScreen({
  onGoBack,
  onNavigate,
  isLoggedIn,
  onRequireLogin,
}: PotScanScreenProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [manualVisible, setManualVisible] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const handledRef = useRef(false);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const invalidUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const claimingRef = useRef(false);
  const manualOpenRef = useRef(false);

  // 卸载时清理定时器，避免回调在页面离开后仍写状态/ref
  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      if (invalidUnlockTimerRef.current) clearTimeout(invalidUnlockTimerRef.current);
    };
  }, []);

  const showHint = (text: string, autoClearMs = 0) => {
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    setHint(text);
    if (autoClearMs > 0) {
      hintTimerRef.current = setTimeout(() => setHint(null), autoClearMs);
    }
  };

  const unlockScanner = () => {
    handledRef.current = false;
  };

  // 认领：成功保持 handled 锁定；403 / 400 / 网络错误按契约解锁
  const runClaim = async (code: string, sig?: string) => {
    if (claimingRef.current) return;
    claimingRef.current = true;
    setClaiming(true);
    try {
      const result = await claimDevice(code, sig);
      const deviceCode = result?.device?.code || code;
      onNavigate?.('PotSetup', { code: deviceCode, claimed: result?.claimed === true });
    } catch (error) {
      const status = statusOf(error);
      if (status === 403) {
        unlockScanner();
        Alert.alert('无法认领', '该花盆已绑定到其他账号');
      } else if (status === 400 && sig) {
        Alert.alert(
          '二维码校验失败',
          '这张花盆码的签名未通过校验，可仅用设备编号继续认领。',
          [
            { text: '取消', style: 'cancel', onPress: unlockScanner },
            { text: '仅用编号继续', onPress: () => { void runClaim(code); } },
          ],
          { cancelable: false, onDismiss: unlockScanner }
        );
      } else if (status === 401) {
        unlockScanner();
        Alert.alert('请重新登录', '登录状态已失效，请重新登录后再认领花盆');
      } else if (status === 400) {
        unlockScanner();
        Alert.alert('设备编号不可用', '请核对编号后重试');
      } else {
        unlockScanner();
        Alert.alert('网络不可用', '可手动输入编号或稍后再试');
      }
    } finally {
      claimingRef.current = false;
      setClaiming(false);
    }
  };

  const handleCode = (raw: string) => {
    // 手动弹窗打开或认领进行中时忽略相机回调，避免在弹窗/遮罩背后触发认领
    if (manualOpenRef.current || claimingRef.current) return;
    if (handledRef.current) return;
    handledRef.current = true;

    const parsed = parseDeviceQr(raw);
    if (!parsed) {
      showHint(INVALID_HINT, INVALID_HINT_MS);
      if (invalidUnlockTimerRef.current) clearTimeout(invalidUnlockTimerRef.current);
      invalidUnlockTimerRef.current = setTimeout(unlockScanner, INVALID_HINT_MS);
      return;
    }

    // 未登录先解锁再跳登录；登录返回后需重新扫码，不自动 claim
    if (isLoggedIn !== true) {
      unlockScanner();
      onRequireLogin?.();
      return;
    }

    void runClaim(parsed.code, parsed.sig);
  };

  const openManual = () => {
    manualOpenRef.current = true;
    setManualCode('');
    setManualVisible(true);
  };

  const closeManual = () => {
    manualOpenRef.current = false;
    setManualVisible(false);
  };

  const confirmManual = () => {
    if (claimingRef.current) return;
    const code = normalizeDeviceCode(manualCode);
    if (!code) return;
    manualOpenRef.current = false;
    setManualVisible(false);
    setManualCode('');
    handledRef.current = false;
    handleCode(code);
  };

  const manualModal = (
    <Modal
      visible={manualVisible}
      transparent
      animationType="fade"
      onRequestClose={closeManual}
    >
      <View style={styles.modalMask}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>手动输入设备编号</Text>
          <Text style={styles.modalDesc}>编号在二维码下方，例如 FG-ESP32-001。</Text>
          <TextInput
            style={styles.modalInput}
            value={manualCode}
            onChangeText={setManualCode}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="FG-ESP32-001"
            placeholderTextColor={colors['text-tertiary']}
            returnKeyType="done"
            onSubmitEditing={confirmManual}
          />
          <View style={styles.modalActions}>
            <TouchableOpacity
              style={styles.modalCancel}
              onPress={closeManual}
              accessibilityLabel="取消手动输入"
            >
              <Text style={styles.modalCancelText}>取消</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalConfirm}
              onPress={confirmManual}
              accessibilityLabel="确认设备编号"
            >
              <Text style={styles.modalConfirmText}>继续</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  // 权限分支与相机分支共用同一认领遮罩
  const claimingOverlay = claiming ? (
    <View style={styles.claimingMask}>
      <ActivityIndicator color={colors.white} />
      <Text style={styles.claimingText}>正在认领花盆…</Text>
    </View>
  ) : null;

  if (!permission) {
    return (
      <SafeAreaView style={styles.lightScreen}>
        <View style={styles.permissionBody}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.permissionDesc}>正在检查相机权限…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.lightScreen}>
        <View style={styles.headerLight}>
          <TouchableOpacity onPress={onGoBack} style={styles.backButton} accessibilityLabel="返回">
            <Icons.ArrowLeft size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitleLight}>扫码添加花盆</Text>
          <View style={styles.backButton} />
        </View>

        <View style={styles.permissionBody}>
          <View style={styles.permissionIcon}>
            <Icons.Camera size={36} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>需要相机权限</Text>
          <Text style={styles.permissionDesc}>
            扫码添加花盆需要访问相机。也可以直接手动输入设备编号。
          </Text>
          {permission.canAskAgain ? (
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => { void requestPermission(); }}
              accessibilityLabel="允许使用相机"
            >
              <Text style={styles.primaryButtonText}>允许使用相机</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => { void Linking.openSettings(); }}
              accessibilityLabel="去设置开启相机权限"
            >
              <Text style={styles.primaryButtonText}>去设置</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.secondaryButton} onPress={openManual} accessibilityLabel="手动输入设备编号">
            <Text style={styles.secondaryButtonText}>手动输入设备编号</Text>
          </TouchableOpacity>
        </View>

        {claimingOverlay}
        {manualModal}
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torchOn}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={(result) => handleCode(result?.data ?? '')}
      />

      <View style={styles.overlay}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onGoBack} style={styles.backButton} accessibilityLabel="返回">
              <Icons.ArrowLeft size={24} color={colors.white} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>扫码添加花盆</Text>
            <View style={styles.backButton} />
          </View>

          <View style={styles.centerArea}>
            <View style={styles.scanFrame}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>
            <Text style={styles.tip}>将花盆二维码放入框内</Text>
            {hint ? (
              <View style={styles.hintBox}>
                <Text style={styles.hintText}>{hint}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.footerButton, torchOn && styles.footerButtonActive]}
              onPress={() => setTorchOn(value => !value)}
              accessibilityLabel={torchOn ? '关闭手电筒' : '打开手电筒'}
            >
              <Icons.Sun size={20} color={torchOn ? colors.accent : colors.white} />
              <Text style={[styles.footerButtonText, torchOn && styles.footerButtonTextActive]}>
                {torchOn ? '关闭手电筒' : '手电筒'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.footerButton} onPress={openManual} accessibilityLabel="手动输入设备编号">
              <Icons.Edit3 size={20} color={colors.white} />
              <Text style={styles.footerButtonText}>手动输入</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>

      {claimingOverlay}

      {manualModal}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
  },
  lightScreen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  overlay: {
    flex: 1,
    backgroundColor: alpha(palette.black, 0.25),
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    height: 56,
    backgroundColor: alpha(palette.black, 0.35),
  },
  headerLight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    height: 56,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  headerTitleLight: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  centerArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderRadius: borderRadius.xxl,
    backgroundColor: alpha(palette.white, 0.06),
  },
  corner: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderColor: colors.white,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: borderRadius.xxl,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: borderRadius.xxl,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: borderRadius.xxl,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: borderRadius.xxl,
  },
  tip: {
    marginTop: spacing.lg,
    fontSize: fontSize.md,
    color: colors.white,
    textAlign: 'center',
  },
  hintBox: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    backgroundColor: alpha(palette.black, 0.65),
  },
  hintText: {
    fontSize: fontSize.sm,
    color: colors.white,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: alpha(palette.black, 0.45),
  },
  footerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    backgroundColor: alpha(palette.white, 0.12),
  },
  footerButtonActive: {
    backgroundColor: alpha(palette.warning, 0.18),
  },
  footerButtonText: {
    marginLeft: spacing.xs,
    fontSize: fontSize.sm,
    color: colors.white,
  },
  footerButtonTextActive: {
    color: colors.accent,
  },
  claimingMask: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(palette.black, 0.55),
  },
  claimingText: {
    marginTop: spacing.sm,
    fontSize: fontSize.md,
    color: colors.white,
  },
  permissionBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
  },
  permissionIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  permissionTitle: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  permissionDesc: {
    marginTop: spacing.sm,
    fontSize: fontSize.md,
    lineHeight: typography.body.lineHeight,
    color: colors['text-secondary'],
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: spacing.xl,
    minWidth: 220,
    paddingVertical: spacing.md - 2,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  secondaryButton: {
    marginTop: spacing.md,
    minWidth: 220,
    paddingVertical: spacing.md - 2,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
  },
  modalMask: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(palette.black, 0.45),
    paddingHorizontal: spacing.xl,
  },
  modalCard: {
    width: '100%',
    borderRadius: borderRadius.xl,
    backgroundColor: colors.surface,
    padding: spacing.lg,
  },
  modalTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  modalDesc: {
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    lineHeight: typography.label.lineHeight,
    marginBottom: spacing.md,
  },
  modalInput: {
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.md,
    color: colors.text,
    backgroundColor: colors.background,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: spacing.lg,
  },
  modalCancel: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginRight: spacing.sm,
  },
  modalCancelText: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
  },
  modalConfirm: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
  },
  modalConfirmText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
});