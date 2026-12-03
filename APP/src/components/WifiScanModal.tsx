// 扫描附近 WiFi 弹窗：配网时手机连着花盆热点，看不到「花盆能连到哪些网络」，
// 所以让固件自己扫（POST /api/scan 起扫 + GET 轮询取结果），点选后回填 SSID。
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Icons } from './Icon';
import { borderRadius, colors, fontSize, fontWeight, spacing, typography, alpha, palette } from '../constants/theme';
import {
  SCAN_POLL_INTERVAL_MS,
  SCAN_TIMEOUT_MS,
  SCAN_URL,
  parseWifiScanResponse,
  signalBars,
} from '../utils/wifiScan';
import type { WifiNetwork } from '../utils/wifiScan';

interface WifiScanModalProps {
  visible: boolean;
  /** 花盆热点名，用于提示「先连上它才能扫」 */
  apSsid?: string;
  onClose: () => void;
  onSelect: (ssid: string) => void;
}

type ScanStatus = 'scanning' | 'done' | 'error';

const SCAN_FAILED_HINT = '扫描失败，请确认手机仍连着花盆热点后重试。';
const SCAN_TIMEOUT_HINT = '扫描超时，请靠近路由器后重试。';

// 信号格：3 根从矮到高的柱子，按 rssi 点亮
function SignalBars({ rssi }: { rssi: number }) {
  const active = signalBars(rssi);
  return (
    <View style={styles.bars}>
      {[1, 2, 3].map((level) => (
        <View
          key={level}
          style={[
            styles.bar,
            { height: 4 + level * 4 },
            level <= active ? styles.barActive : styles.barIdle,
          ]}
        />
      ))}
    </View>
  );
}

export function WifiScanModal({ visible, apSsid, onClose, onSelect }: WifiScanModalProps) {
  const [status, setStatus] = useState<ScanStatus>('scanning');
  const [networks, setNetworks] = useState<WifiNetwork[]>([]);
  const [error, setError] = useState('');
  // 每次重新扫描/关闭都递增，只有最新一轮能写状态
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      seqRef.current += 1;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const runScan = useCallback(async () => {
    const seq = ++seqRef.current;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const alive = () => mountedRef.current && seq === seqRef.current;

    setStatus('scanning');
    setNetworks([]);
    setError('');

    try {
      const startResponse = await fetch(SCAN_URL, { method: 'POST', signal: controller.signal });
      if (!alive()) return;
      if (!startResponse.ok) {
        setStatus('error');
        setError(SCAN_FAILED_HINT);
        return;
      }
      const startedAt = Date.now();
      // 固件扫描要 2-4 秒，轮询到结果为止；总时长超过 15 秒按超时处理
      while (Date.now() - startedAt < SCAN_TIMEOUT_MS) {
        await new Promise((resolve) => setTimeout(resolve, SCAN_POLL_INTERVAL_MS));
        if (!alive()) return;
        const response = await fetch(SCAN_URL, { method: 'GET', signal: controller.signal });
        if (!alive()) return;
        if (!response.ok) {
          setStatus('error');
          setError(SCAN_FAILED_HINT);
          return;
        }
        const payload = parseWifiScanResponse(await response.text());
        if (!alive()) return;
        if (!payload) {
          setStatus('error');
          setError(SCAN_FAILED_HINT);
          return;
        }
        if (!payload.scanning) {
          setNetworks(payload.networks);
          setStatus('done');
          return;
        }
      }
      if (!alive()) return;
      setStatus('error');
      setError(SCAN_TIMEOUT_HINT);
    } catch (failure) {
      if (!alive()) return;
      // 主动取消（关闭弹窗/重新扫描）不报错
      if ((failure as { name?: string } | null)?.name === 'AbortError') return;
      setStatus('error');
      setError(SCAN_FAILED_HINT);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, []);

  // 每次打开都重新扫一轮，避免展示上一次的旧列表
  useEffect(() => {
    if (!visible) {
      seqRef.current += 1;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      return;
    }
    void runScan();
  }, [visible, runScan]);

  const handleClose = useCallback(() => {
    seqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    onClose();
  }, [onClose]);

  const handleSelect = (ssid: string) => {
    seqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    onSelect(ssid);
  };

  const scanning = status === 'scanning';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={handleClose} accessibilityLabel="关闭扫描">
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.head}>
            <Text style={styles.title}>选择家庭 WiFi</Text>
            <Pressable
              onPress={handleClose}
              style={styles.closeIcon}
              accessibilityRole="button"
              accessibilityLabel="关闭"
            >
              <Icons.X size={18} color={colors['text-tertiary']} />
            </Pressable>
          </View>
          <Text style={styles.hint}>
            由花盆扫描，只会列出它能连上的 2.4GHz 网络。
          </Text>

          <View style={styles.listBox}>
            {scanning ? (
              <View style={styles.stateBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.stateText}>正在扫描附近 WiFi…</Text>
              </View>
            ) : status === 'error' ? (
              <View style={styles.stateBox}>
                <Text style={styles.stateText}>{error}</Text>
              </View>
            ) : networks.length === 0 ? (
              <View style={styles.stateBox}>
                <Text style={styles.stateText}>没扫到网络，靠近路由器再试一次。</Text>
              </View>
            ) : (
              <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                {networks.map((item) => (
                  <Pressable
                    key={item.ssid}
                    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                    onPress={() => handleSelect(item.ssid)}
                    accessibilityRole="button"
                    accessibilityLabel={`选择 WiFi ${item.ssid}`}
                  >
                    <SignalBars rssi={item.rssi} />
                    <Text style={styles.ssid} numberOfLines={1}>
                      {item.ssid}
                    </Text>
                    {item.secure ? (
                      <Icons.Lock size={14} color={colors['text-tertiary']} />
                    ) : (
                      <Text style={styles.openTag}>开放</Text>
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>

          {apSsid ? (
            <Text style={styles.footHint}>
              扫不到？确认手机仍连着 {apSsid} 热点。
            </Text>
          ) : null}

          <View style={styles.btnRow}>
            <Pressable
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.secondaryBtnPressed]}
              onPress={() => {
                void runScan();
              }}
              disabled={scanning}
              accessibilityRole="button"
              accessibilityLabel="重新扫描"
            >
              <Icons.RefreshCw size={16} color={scanning ? colors['text-light'] : colors.primary} />
              <Text style={[styles.secondaryText, scanning && styles.secondaryTextDisabled]}>
                重新扫描
              </Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="取消"
            >
              <Text style={styles.closeText}>取消</Text>
            </Pressable>
          </View>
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
    borderRadius: borderRadius.xxl,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  closeIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.xs,
  },
  hint: {
    marginTop: spacing.xs,
    fontSize: fontSize.sm,
    lineHeight: typography.label.lineHeight,
    color: colors['text-tertiary'],
  },
  listBox: {
    marginTop: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  list: {
    maxHeight: 260,
  },
  stateBox: {
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  stateText: {
    marginTop: spacing.xs,
    fontSize: fontSize.sm,
    lineHeight: typography.label.lineHeight,
    textAlign: 'center',
    color: colors['text-secondary'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  rowPressed: {
    backgroundColor: colors.divider,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    width: 18,
    height: 16,
    marginRight: spacing.sm,
  },
  bar: {
    width: 3,
    marginRight: 2,
    borderRadius: 1,
  },
  barActive: {
    backgroundColor: colors.primary,
  },
  barIdle: {
    backgroundColor: colors.border,
  },
  ssid: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.text,
  },
  openTag: {
    fontSize: fontSize.xs,
    color: colors['text-tertiary'],
  },
  footHint: {
    marginTop: spacing.sm,
    fontSize: fontSize.xs,
    lineHeight: typography.caption.lineHeight,
    color: colors['text-tertiary'],
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  secondaryBtnPressed: {
    backgroundColor: colors.infoLight,
  },
  secondaryText: {
    marginLeft: spacing.xs,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },
  secondaryTextDisabled: {
    color: colors['text-light'],
  },
  closeBtn: {
    flex: 1,
    height: 46,
    marginLeft: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
  },
  closeBtnPressed: {
    backgroundColor: colors.primaryDark,
  },
  closeText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
});