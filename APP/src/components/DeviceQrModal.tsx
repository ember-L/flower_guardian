// 花盆身份码弹窗：展示设备二维码，供另一台手机扫码重新认领
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { colors, spacing, fontSize, typography, fontWeight, textScale } from '../constants/theme';
import { alpha, palette } from '../theme/tokens';
import { getDeviceQr } from '../services/deviceService';

interface DeviceQrModalProps {
  visible: boolean;
  code: string;
  plantName?: string | null;
  onClose: () => void;
}

export function DeviceQrModal({ visible, code, plantName, onClose }: DeviceQrModalProps) {
  const [payload, setPayload] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  // 打开/切换设备/关闭都会递增，只有最新一次请求能写回状态
  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      seqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const seq = ++seqRef.current;
    setPayload('');
    setError('');
    setLoading(false);
    if (!visible) return;
    // 没有设备编号时不发请求，直接给错误态，避免留下空白二维码框
    if (!code) {
      setError('设备编号不可用');
      return;
    }
    setLoading(true);
    getDeviceQr(code)
      .then((info) => {
        if (!mountedRef.current || seq !== seqRef.current) return;
        if (info?.payload) {
          setPayload(info.payload);
        } else {
          setError('二维码加载失败，请重试');
        }
        setLoading(false);
      })
      .catch(() => {
        if (!mountedRef.current || seq !== seqRef.current) return;
        setError('二维码加载失败，请重试');
        setLoading(false);
      });
  }, [visible, code, retryTick]);

  const handleClose = useCallback(() => {
    // 关闭即作废在途请求，避免下次打开闪回上一盆的二维码
    seqRef.current += 1;
    setPayload('');
    setError('');
    setLoading(false);
    onClose();
  }, [onClose]);

  const plantLabel = (plantName || '').trim() || '空花盆';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={handleClose} accessibilityLabel="关闭花盆身份码">
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>花盆身份码</Text>
          <Text style={styles.code} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{code}</Text>

          <View style={styles.qrBox}>
            {loading ? (
              <ActivityIndicator size="large" color={colors.primary} />
            ) : payload ? (
              <QRCode value={payload} size={220} backgroundColor={colors.white} />
            ) : error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
                <Pressable
                  style={styles.retryBtn}
                  onPress={() => setRetryTick((value) => value + 1)}
                  accessibilityRole="button"
                  accessibilityLabel="重试加载二维码"
                >
                  <Text style={styles.retryText}>重试</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          <Text style={styles.plant}>{plantLabel}</Text>
          <Text style={styles.hint}>用另一台手机扫码可重新认领；请勿分享给陌生人</Text>

          <Pressable
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="关闭"
          >
            <Text style={styles.closeText}>关闭</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    backgroundColor: alpha(palette.shellInk, 0.42),
  },
  card: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    borderRadius: 24,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  title: {
    ...typography.title,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  code: {
    marginTop: 4,
    fontSize: fontSize.sm,
    letterSpacing: 0.3,
    color: colors['text-tertiary'],
  },
  qrBox: {
    width: 236,
    height: 236,
    marginTop: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  errorBox: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  errorText: {
    fontSize: typography.label.fontSize,
    lineHeight: typography.label.lineHeight,
    textAlign: 'center',
    color: colors['text-secondary'],
  },
  retryBtn: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  retryText: {
    fontSize: typography.label.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },
  plant: {
    marginTop: spacing.md,
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  hint: {
    marginTop: spacing.xs + 2,
    fontSize: typography.label.fontSize,
    lineHeight: typography.label.lineHeight,
    textAlign: 'center',
    color: colors['text-tertiary'],
  },
  closeBtn: {
    alignSelf: 'stretch',
    marginTop: spacing.lg,
    height: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  closeBtnPressed: {
    backgroundColor: colors.primaryDark,
  },
  closeText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
});