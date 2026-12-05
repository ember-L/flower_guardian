// 添加花盆：四步流程（配网 → 花盆信息 → 植物 → 完成）。
// Task 11 实现配网步骤（step 1）；Task 12 补齐 step 2-4、保存与二维码。
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icons } from '../components/Icon';
import { PotArt } from '../components/PotArt';
import { WifiScanModal } from '../components/WifiScanModal';
import { colors, spacing, borderRadius, fontSize, fontWeight, typography, shadows, alpha, palette } from '../constants/theme';
import { API_BASE_URL } from '../services/config';
import { claimDevice, getDevice, getDeviceQr, setupPot } from '../services/deviceService';
import type { Device } from '../services/deviceService';
import { selectFromGallery, takePhoto, recognizePlant } from '../services/recognitionService';
import { STYLE_KINDS, STYLE_LABELS, kindFor, matchPlantStyle, normalizeStyle } from '../utils/potStyle';
import type { PlantStyle } from '../utils/potStyle';
import { provisionTargetFromApiBase } from '../utils/provision';
import { deviceLoadErrorFromStatus } from '../utils/deviceLoadError';
import type { DeviceLoadError } from '../utils/deviceLoadError';

interface PotSetupScreenProps {
  route?: { params?: { code?: string; claimed?: boolean; step?: number } };
  onGoBack?: () => void;
  onNavigate?: (page: any, params?: any) => void;
  currentTab?: any;
  onTabChange?: (tab: any) => void;
  isLoggedIn?: boolean;
  onRequireLogin?: () => void;
}

type LoadError = DeviceLoadError | null;

const PROVISION_URL = 'http://192.168.4.1/api/provision';
const PROVISION_TIMEOUT_MS = 8000;
const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 60000;

const STEP_LABELS = ['配网', '花盆', '植物', '完成'];

const LOCATIONS = ['客厅', '卧室', '阳台', '书房', '厨房', '办公室', '其他'];

// 样式卡上的示例植物，帮助用户对号入座
const STYLE_EXAMPLES: Record<PlantStyle, string> = {
  fig: '龟背竹 / 琴叶榕',
  pothos: '绿萝 / 常春藤',
  snake: '虎皮兰 / 龙血树',
  succulent: '玉露 / 石莲花',
  flower: '月季 / 茉莉',
  fern: '铁线蕨 / 文竹',
};

// 从 axios 错误里取 HTTP 状态码；取不到按网络错误处理
function statusOf(error: unknown): number | undefined {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return typeof status === 'number' ? status : undefined;
}

// 后端 datetime.utcnow() 序列化后无时区后缀，JS 会按本地时区解析；这里明确按 UTC 处理
const parseServerTime = (value?: string | null): number => {
  if (!value) return NaN;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  return Date.parse(hasZone ? value : `${value}Z`);
};

export function PotSetupScreen({ route, onGoBack, onNavigate, onTabChange, isLoggedIn, onRequireLogin }: PotSetupScreenProps) {
  const code = route?.params?.code;
  const apSsid = (code || '').slice(0, 32);
  const provisionTarget = provisionTargetFromApiBase(API_BASE_URL);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [device, setDevice] = useState<Device | null>(null);
  const [loading, setLoading] = useState<boolean>(!!code);
  const [loadError, setLoadError] = useState<LoadError>(null);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionSaved, setProvisionSaved] = useState(false);
  const [polling, setPolling] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [showProvision, setShowProvision] = useState(false);
  const [form, setForm] = useState({ ssid: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  // 扫描附近 WiFi：由花盆自己扫（手机此刻连着花盆热点，看不到它能连的网络）
  const [scanVisible, setScanVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // step2 花盆信息
  const [potName, setPotName] = useState('');
  const [location, setLocation] = useState('客厅');
  const [nameError, setNameError] = useState<string | null>(null);
  // step3 植物
  const [plantName, setPlantName] = useState('');
  const [style, setStyle] = useState<PlantStyle | null>(null);
  const [styleManuallyPicked, setStyleManuallyPicked] = useState(false);
  const [recognition, setRecognition] = useState<{
    name: string;
    confidence: number;
    imageUrl: string;
  } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoSource, setPhotoSource] = useState<'camera' | 'gallery' | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // step4 完成页
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const provisioningRef = useRef(false);
  const provisionAbortRef = useRef<AbortController | null>(null);
  // 配网提交时刻：last_seen 早于它（含 2 秒容差）说明设备还没真正重新上线
  const provisionedAtRef = useRef(0);
  const pollingRef = useRef(false);
  const pollInFlightRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollStartedAtRef = useRef(0);
  // step2 只在首次进入时用设备信息初始化；从 step3 返回时保留用户输入
  const step2InitRef = useRef(false);
  // 与 styleManuallyPicked 同步的 ref：await 之后也要知道用户是否手动选过样式
  const manualRef = useRef(false);
  // 首页空盆直达 step3：设备加载成功后只应用一次，避免轮询/重渲染把用户踢回 step3
  const jumpToStep3Ref = useRef(false);
  const photoBusyRef = useRef(false);
  const savingRef = useRef(false);
  // 保存成功后丢弃迟到的识别结果，避免覆盖已保存状态
  const savedRef = useRef(false);
  // 二维码请求序号：丢弃过期响应
  const qrSeqRef = useRef(0);

  const clearPollTimer = () => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const schedulePoll = (delay: number) => {
    clearPollTimer();
    pollTimerRef.current = setTimeout(() => {
      void pollOnce();
    }, delay);
  };

  // 所有进入 step2 的入口（在线卡、配网成功、稍后配网、轮询上线）都走这里：
  // 首次进入用设备名/位置初始化，回到 step2 时保留用户已填内容。
  const enterStep2 = (sourceDevice?: Device | null) => {
    // 初始设备状态仍在加载时不要用 null 初始化默认值；轮询上线携带 sourceDevice 时放行
    if (loading && !device && !sourceDevice) return;
    if (!step2InitRef.current) {
      step2InitRef.current = true;
      const initial = sourceDevice ?? device;
      setPotName((initial?.name || '').trim() || '我的花盆');
      setLocation((initial?.location || '').trim() || '客厅');
      // 已配置花盆重新扫码：回填植物名/样式，避免用户不动 step3 直接保存时提交空 plant_name
      const initialPlantName = (initial?.plant_name ?? '').trim();
      const explicitStyle = normalizeStyle(initial?.plant_style);
      setPlantName(initialPlantName);
      setStyle(explicitStyle ?? matchPlantStyle(initialPlantName));
      // 后端有显式样式说明用户选过：改名不覆盖；仅由名称推导的样式保持自动跟随
      manualRef.current = explicitStyle !== null;
      setStyleManuallyPicked(explicitStyle !== null);
    }
    pollingRef.current = false;
    clearPollTimer();
    if (provisionAbortRef.current) {
      provisionAbortRef.current.abort();
      provisionAbortRef.current = null;
    }
    provisionedAtRef.current = 0;
    setPolling(false);
    setProvisionSaved(false);
    setPollTimedOut(false);
    setError(null);
    setNameError(null);
    setNotice(null);
    setSaveError(null);
    setPhotoError(null);
    setStep(2);
  };

  // 拉取花盆身份码；失败只影响二维码区域，不阻塞回首页
  const loadQr = async () => {
    const targetCode = code;
    if (!targetCode) return;
    const seq = ++qrSeqRef.current;
    setQrLoading(true);
    setQrError(null);
    try {
      const info = await getDeviceQr(targetCode);
      if (!mountedRef.current || seq !== qrSeqRef.current) return;
      setQrPayload(info.payload || null); if (!info.payload) setQrError('二维码加载失败，请重试');
    } catch {
      if (!mountedRef.current || seq !== qrSeqRef.current) return;
      setQrPayload(null);
      setQrError('二维码加载失败，请重试');
    } finally {
      if (mountedRef.current && seq === qrSeqRef.current) setQrLoading(false);
    }
  };

  // 单次轮询：请求未返回时不叠加下一次；403/404 停止，其余网络错误继续到超时
  const pollOnce = async () => {
    const targetCode = code;
    if (!targetCode || !pollingRef.current || !mountedRef.current) return;
    if (pollInFlightRef.current) {
      schedulePoll(POLL_INTERVAL_MS);
      return;
    }
    pollInFlightRef.current = true;
    try {
      const latest = await getDevice(targetCode);
      if (!mountedRef.current || !pollingRef.current) return;
      if (latest?.online === true) {
        const seenAt = parseServerTime(latest.last_seen);
        // 在线判定可能来自配网前的旧上报；last_seen 需晚于提交时刻（2s 容差抵消时钟偏差）
        const fresh = !Number.isFinite(seenAt) || seenAt >= provisionedAtRef.current - 2000;
        if (fresh) {
          setShowProvision(false);
          setDevice(latest);
          enterStep2(latest);
          // enterStep2 会清空 notice，这里在它之后再设置“设备已上线”
          setNotice('设备已上线');
          return;
        }
      }
    } catch (pollError) {
      if (!mountedRef.current || !pollingRef.current) return;
      const status = statusOf(pollError);
      if (status === 403 || status === 404) {
        pollingRef.current = false;
        clearPollTimer();
        setPolling(false);
        setProvisionSaved(false);
        setLoadError(status === 403 ? 'forbidden' : 'notFound');
        return;
      }
      // 其他网络错误（含超时）继续轮询，直到 60 秒截止
    } finally {
      pollInFlightRef.current = false;
    }
    if (!mountedRef.current || !pollingRef.current) return;
    if (Date.now() - pollStartedAtRef.current >= POLL_TIMEOUT_MS) {
      pollingRef.current = false;
      clearPollTimer();
      setPolling(false);
      setPollTimedOut(true);
      return;
    }
    schedulePoll(POLL_INTERVAL_MS);
  };

  const startPolling = () => {
    if (!code) return;
    clearPollTimer();
    pollingRef.current = true;
    pollStartedAtRef.current = Date.now();
    setPollTimedOut(false);
    setPolling(true);
    void pollOnce();
  };

  // 设备加载成功后的统一收尾；从首页空盆直达时回填 step3 初始值并跳步（只应用一次）
  const finishLoadedDevice = (latest: Device) => {
    setDevice(latest);
    if (latest?.online === true) setShowProvision(false);
    if (jumpToStep3Ref.current) {
      jumpToStep3Ref.current = false;
      enterStep2(latest);
      setStep(3);
    }
  };

  // 进入页面即查设备，五个分支：在线/离线/403/404/网络
  const loadDevice = async () => {
    const targetCode = code;
    if (!targetCode) return;
    const seq = ++loadSeqRef.current;
    setLoadError(null);
    setLoading(true);
    try {
      const latest = await getDevice(targetCode);
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      finishLoadedDevice(latest);
    } catch (loadFailure) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      const status = statusOf(loadFailure);
      if (status !== 403) {
        setLoadError(deviceLoadErrorFromStatus(status));
        return;
      }
      // 未认领设备：先幂等认领再继续正常流程；认领仍失败才进错误态，避免自动重试死循环
      try {
        const claimed = await claimDevice(targetCode);
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        if (claimed?.device) {
          finishLoadedDevice(claimed.device);
          return;
        }
        setLoadError('forbidden');
      } catch (claimFailure) {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        const claimStatus = statusOf(claimFailure);
        setLoadError(deviceLoadErrorFromStatus(claimStatus));
      }
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) setLoading(false);
    }
  };

  const cleanupAll = () => {
    pollingRef.current = false;
    clearPollTimer();
    // 让仍在路上的二维码请求失效，卸载后不再 setState
    qrSeqRef.current += 1;
    if (provisionAbortRef.current) {
      provisionAbortRef.current.abort();
      provisionAbortRef.current = null;
    }
  };

  // 卸载：清定时器与未完成请求，后续回调不再写状态
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!code) {
      setLoading(false);
      return;
    }
    // 每次进入（或换设备）重新读取跳步意图；route.params.step===3 时加载成功后直达 step3
    jumpToStep3Ref.current = route?.params?.step === 3;
    void loadDevice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, isLoggedIn]);

  // 离开配网步骤时停止轮询，避免后台继续打接口
  useEffect(() => {
    if (step === 1) {
      provisionedAtRef.current = 0;
    } else {
      pollingRef.current = false;
      clearPollTimer();
      if (mountedRef.current) setPolling(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // 进入完成页时拉取花盆身份码
  useEffect(() => {
    if (step === 4) void loadQr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handleBack = () => {
    cleanupAll();
    onGoBack?.();
  };

  // “稍后配网，先填信息”不调用任何接口，统一走 step2 入口
  const goToStep2 = () => {
    enterStep2();
  };

  // step2 回 step1：保留已填名称/位置（step2InitRef 已置位），只清掉本步的错误提示
  const goToStep1 = () => {
    setNameError(null);
    setSaveError(null);
    setStep(1);
  };

  const openWifiSettings = async () => {
    try {
      if (Platform.OS === 'ios') {
        await Linking.openURL('App-Prefs:root=WIFI');
      } else if (Platform.OS === 'android') {
        // Android 用 sendIntent 打开系统 WiFi 页；openURL 不支持该 action
        await Linking.sendIntent('android.settings.WIFI_SETTINGS');
      } else {
        throw new Error('unsupported platform');
      }
    } catch {
      Alert.alert(
        '无法自动打开 WiFi 设置',
        `请手动打开系统「设置 → 无线局域网 / WLAN」，连接名为 ${apSsid || '花盆热点'} 的 WiFi（开放热点，无需密码）。`
      );
    }
  };

  const handleProvision = async () => {
    if (provisioningRef.current) return;
    if (!provisionTarget) {
      setError('当前后端地址是 HTTPS 或格式不支持，无法直接配网，请改用局域网 HTTP 地址');
      return;
    }
    const ssid = form.ssid.trim();
    if (!ssid) {
      setError('请输入 WiFi 名称');
      return;
    }
    setError(null);
    setNotice(null);
    setProvisioning(true);
    provisioningRef.current = true;
    // 记录提交时刻，轮询据此忽略配网前的旧 last_seen
    provisionedAtRef.current = Date.now();
    const controller = new AbortController();
    provisionAbortRef.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, PROVISION_TIMEOUT_MS);
    try {
      const response = await fetch(PROVISION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          ssid,
          password: form.password,
          host: provisionTarget.host,
          port: String(provisionTarget.port),
        }).toString(),
        signal: controller.signal,
      });
      if (response.status === 400) {
        let raw = '';
        try {
          raw = await response.text();
        } catch {
          raw = '';
        }
        if (!mountedRef.current) return;
        let backendError = '';
        try {
          const parsed = JSON.parse(raw) as { error?: unknown };
          if (parsed && typeof parsed.error === 'string') backendError = parsed.error;
        } catch {
          backendError = raw.trim();
        }
        setError(`配网参数不合法：${backendError || '请检查 WiFi 名称和密码'}`);
        return;
      }
      if (!response.ok) {
        if (!mountedRef.current) return;
        setError(`配网失败（HTTP ${response.status}），请重试`);
        return;
      }
      if (!mountedRef.current) return;
      setProvisionSaved(true);
      setPollTimedOut(false);
      startPolling();
    } catch (failure) {
      if (!mountedRef.current) return;
      // 用户主动取消（稍后配网/返回/卸载）不提示失败，超时路径 ref 仍指向当前 controller
      if (provisionAbortRef.current !== controller) return;
      const aborted = timedOut || (failure as { name?: string } | null)?.name === 'AbortError';
      setError(
        aborted
          ? `连不上 192.168.4.1（8 秒无响应），请确认手机已连接 ${apSsid} 热点，并确认 WiFi 密码正确、且为 2.4GHz 后重试`
          : `连不上 192.168.4.1，请确认手机已连接 ${apSsid} 热点，并确认 WiFi 密码正确、且为 2.4GHz 后重试`
      );
    } finally {
      clearTimeout(timer);
      if (provisionAbortRef.current === controller) provisionAbortRef.current = null;
      provisioningRef.current = false;
      if (mountedRef.current) setProvisioning(false);
    }
  };

  const chooseStyle = (kind: PlantStyle) => {
    if (savingRef.current) return;
    manualRef.current = true;
    setStyleManuallyPicked(true);
    setStyle(kind);
    setRecognition(null);
    setPhotoError(null);
  };

  const chooseEmptyPot = () => {
    if (savingRef.current) return;
    manualRef.current = true;
    setStyleManuallyPicked(true);
    setStyle(null);
    setPlantName('');
    setRecognition(null);
    setPhotoError(null);
  };

  const handlePlantNameChange = (value: string) => {
    setPlantName(value);
    if (manualRef.current) return;
    setStyle(matchPlantStyle(value));
  };

  const handleStep2Next = () => {
    // 设备仍在加载时不允许进入 step3，避免把默认值锁死
    if (loading && !device) return;
    if (!potName.trim()) {
      setNameError('请给花盆起个名字');
      return;
    }
    setNameError(null);
    setStep(3);
  };

  const handlePickPhoto = async (source: 'camera' | 'gallery') => {
    if (savingRef.current || photoBusyRef.current) return;
    photoBusyRef.current = true;
    setPhotoBusy(true);
    setPhotoSource(source);
    setPhotoError(null);
    try {
      const picked = source === 'camera' ? await takePhoto() : await selectFromGallery();
      if (!mountedRef.current) return;
      if (picked.canceled) return;
      const uri = picked.assets?.[0]?.uri;
      if (!uri) return;
      const result = await recognizePlant(uri);
      if (!mountedRef.current || savedRef.current) return;
      setRecognition({
        name: result.name,
        confidence: result.confidence,
        imageUrl: result.imageUrl || uri,
      });
      setPlantName(result.name);
      // 用户手动选过样式就不覆盖
      if (!manualRef.current) setStyle(matchPlantStyle(result.name));
    } catch (failure) {
      if (!mountedRef.current || savedRef.current) return;
      const message = failure instanceof Error ? failure.message : '';
      if (message.includes('Camera permission')) {
        Alert.alert('无法使用相机', '请在系统设置中允许护花使者访问相机后重试。');
      } else if (message.includes('Gallery permission')) {
        Alert.alert('无法访问相册', '请在系统设置中允许护花使者访问照片后重试。');
      } else {
        setPhotoError('识别失败，可手动输入植物名称并选择类型');
      }
    } finally {
      photoBusyRef.current = false;
      if (mountedRef.current && !savedRef.current) {
        setPhotoBusy(false);
        setPhotoSource(null);
      }
    }
  };

  const handleSave = async () => {
    const targetCode = code;
    if (!targetCode || savingRef.current || photoBusyRef.current) return;
    const trimmedPotName = potName.trim();
    if (!trimmedPotName) {
      enterStep2();
      setNameError('请给花盆起个名字');
      return;
    }
    const nextPlantName = plantName.trim() || (style ? STYLE_LABELS[style] : '');

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await setupPot(targetCode, {
        name: trimmedPotName,
        location,
        plant_name: nextPlantName,
        plant_style: style,
        image_url: recognition?.imageUrl || undefined,
      });
      if (!mountedRef.current) return;
      savedRef.current = true;
      setDevice(result.device);
      setSaveError(null);
      setStep(4);
    } catch (failure) {
      if (!mountedRef.current) return;
      const status = statusOf(failure);
      if (status === 403) setSaveError('无权操作该花盆');
      else if (status === 404) setSaveError('花盆不存在');
      else if (status === 409) setSaveError('保存冲突，请重试');
      else if (status === 422) setSaveError('信息格式不正确，请检查后重试');
      else setSaveError('网络不可用，信息未保存，可重试');
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  };

  const renderStepper = () => (
    <View style={styles.stepper}>
      {STEP_LABELS.map((label, index) => {
        const value = index + 1;
        const active = step === value;
        const done = step > value;
        return (
          <React.Fragment key={label}>
            {index > 0 ? (
              <View style={[styles.stepConnector, (active || done) && styles.stepConnectorActive]} />
            ) : null}
            <View style={styles.stepItem}>
              <View
                style={[
                  styles.stepCircle,
                  active && styles.stepCircleActive,
                  done && styles.stepCircleDone,
                ]}
              >
                {done ? (
                  <Icons.Check size={13} color={colors.white} />
                ) : (
                  <Text style={[styles.stepNumber, active && styles.stepNumberActive]}>{value}</Text>
                )}
              </View>
              <Text style={[styles.stepLabel, (active || done) && styles.stepLabelActive]}>{label}</Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );

  const renderErrorBranch = () => {
    if (loadError === 'unauthorized') {
      return (
        <View style={styles.stateWrap}>
          <View style={styles.iconWrapMuted}>
            <Icons.Lock size={38} color={colors['text-tertiary']} />
          </View>
          <Text style={styles.stateTitle}>登录状态已失效</Text>
          <Text style={styles.stateNote}>请重新登录后继续配网，花盆和已填写的信息不会丢失。</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={onRequireLogin}
            accessibilityLabel="重新登录"
          >
            <Text style={styles.primaryBtnText}>重新登录</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (loadError === 'forbidden') {
      return (
        <View style={styles.stateWrap}>
          <View style={styles.iconWrapMuted}>
            <Icons.Lock size={38} color={colors['text-tertiary']} />
          </View>
          <Text style={styles.stateTitle}>该花盆还未认领或不属于当前账号</Text>
          <Text style={styles.stateNote}>请返回扫码页重新扫描花盆二维码，认领后再配网。</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => onNavigate?.('PotScan')}
            accessibilityLabel="去扫码"
          >
            <Text style={styles.primaryBtnText}>去扫码</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (loadError === 'notFound') {
      return (
        <View style={styles.stateWrap}>
          <View style={styles.iconWrapMuted}>
            <Icons.AlertCircle size={38} color={colors['text-tertiary']} />
          </View>
          <Text style={styles.stateTitle}>花盆不存在</Text>
          <Text style={styles.stateNote}>请核对设备编号，返回扫码页重新扫描。</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleBack} accessibilityLabel="返回">
            <Text style={styles.primaryBtnText}>返回</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.stateWrap}>
        <View style={styles.iconWrapMuted}>
          <Icons.Wifi size={38} color={colors['text-tertiary']} />
        </View>
        <Text style={styles.stateTitle}>网络不可用，可重试</Text>
        <Text style={styles.stateNote}>请检查手机网络后重试；花盆未联网不影响先填写信息。</Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => {
            void loadDevice();
          }}
          accessibilityLabel="重试"
        >
          <Text style={styles.primaryBtnText}>重试</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderOnlineCard = () => (
    <View style={[styles.card, styles.onlineCard]}>
      <View style={styles.onlineHead}>
        <Icons.CheckCircle size={28} color={colors.success} />
        <View style={styles.onlineTextWrap}>
          <Text style={styles.onlineTitle}>设备已在线</Text>
          <Text style={styles.muted}>{code} 已连上家庭 WiFi，可以直接进入下一步。</Text>
        </View>
      </View>
      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, styles.flexBtn, styles.btnGap]}
          onPress={() => enterStep2()}
          accessibilityLabel="下一步"
        >
          <Text style={styles.primaryBtnText}>下一步</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.secondaryBtn, styles.flexBtn]}
          onPress={() => {
            setError(null);
            setNotice(null);
            setShowProvision(true);
          }}
          accessibilityLabel="重新配网"
        >
          <Text style={styles.secondaryBtnText}>重新配网</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderSavedPanel = () => (
    <View style={styles.card}>
      <View style={styles.onlineHead}>
        <Icons.CheckCircle size={28} color={colors.success} />
        <View style={styles.onlineTextWrap}>
          <Text style={styles.cardTitle}>已保存，花盆正在重启并连接家庭 WiFi</Text>
        </View>
      </View>
      <View style={styles.warnBox}>
        <Text style={styles.warnTitle}>请把手机 WiFi 切回家庭 WiFi，否则 App 连不上后端</Text>
        <Text style={styles.warnNote}>
          花盆重启后会用刚才填写的 WiFi 联网；手机仍连着 {apSsid} 热点时，无法访问后端。
        </Text>
      </View>
      {polling ? (
        <View style={styles.pollRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.pollText}>正在等待花盆上线，最多 1 分钟…</Text>
        </View>
      ) : pollTimedOut ? null : (
        <View style={styles.pollRow}>
          <Icons.Clock size={18} color={colors['text-tertiary']} />
          <Text style={styles.pollText}>还没上线，花盆可能仍在连接。</Text>
        </View>
      )}
      {pollTimedOut && !polling ? (
        <View style={styles.timeoutBox}>
          <Text style={styles.stateTitle}>还没连上</Text>
          <Text style={styles.stateNote}>
            花盆还连不上后端，请确认家庭 WiFi 为 2.4GHz、密码正确，且手机已切回家里的 WiFi。
          </Text>
          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.primaryBtn, styles.flexBtn, styles.btnGap]}
              onPress={startPolling}
              accessibilityLabel="重新检测"
            >
              <Text style={styles.primaryBtnText}>重新检测</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, styles.flexBtn]}
              onPress={() => {
                setProvisionSaved(false);
                setPollTimedOut(false);
                setError(null);
              }}
              accessibilityLabel="重新配网"
            >
              <Text style={styles.secondaryBtnText}>重新配网</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
    </View>
  );

  const renderOfflineSection = () => (
    <>
      {device?.online === true ? (
        <View style={[styles.card, styles.onlineCard]}>
          <Text style={styles.cardTitle}>设备已在线，正在重新配网</Text>
          <Text style={styles.muted}>
            请长按花盆 BOOT 键 3 秒，等待指示灯双闪，再连接 {apSsid} 热点；完成后仍需等待它重新上线。
          </Text>
          <TouchableOpacity
            style={styles.linkBtn}
            onPress={() => {
              setShowProvision(false);
              setError(null);
              setProvisionSaved(false);
              setPollTimedOut(false);
            }}
            accessibilityLabel="取消重新配网"
          >
            <Text style={styles.linkBtnText}>取消，返回在线状态</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>配网前准备</Text>
        <View style={styles.guideStep}>
          <View style={styles.guideBadge}>
            <Text style={styles.guideBadgeText}>1</Text>
          </View>
          <Text style={styles.guideText}>
            {device?.online === true
              ? '长按花盆 BOOT 键 3 秒，等待指示灯双闪（设备会进入配网热点）。'
              : '给花盆上电，等待指示灯双闪。'}
          </Text>
        </View>
        <View style={styles.guideStep}>
          <View style={styles.guideBadge}>
            <Text style={styles.guideBadgeText}>2</Text>
          </View>
          <Text style={styles.guideText}>
            手机连接名为 <Text style={styles.guideCode}>{apSsid || '（缺少设备编号）'}</Text>{' '}
            的 WiFi（开放热点，无需密码）。
          </Text>
        </View>
        <View style={styles.guideStep}>
          <View style={styles.guideBadge}>
            <Text style={styles.guideBadgeText}>3</Text>
          </View>
          <Text style={styles.guideText}>回到 App，填写家庭 WiFi 后开始配网。</Text>
        </View>
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => {
            void openWifiSettings();
          }}
          accessibilityLabel="去 WiFi 设置"
        >
          <Text style={styles.secondaryBtnText}>去 WiFi 设置</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>
          若没有自动跳转，请手动打开系统「设置 → 无线局域网 / WLAN」。
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>家庭 WiFi</Text>
        <Text style={styles.inputLabel}>WiFi 名称</Text>
        <View style={styles.inputWrap}>
          <TextInput
            style={styles.input}
            value={form.ssid}
            onChangeText={(ssid) => {
              setForm((prev) => ({ ...prev, ssid }));
              if (error) setError(null);
            }}
            placeholder="家里的 WiFi 名称"
            placeholderTextColor={colors['text-tertiary']}
            maxLength={32}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={styles.scanBtn}
            onPress={() => setScanVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="扫描附近 WiFi"
          >
            <Icons.Wifi size={16} color={colors.primary} />
            <Text style={styles.scanBtnText}>扫描</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.inputLabel}>WiFi 密码（可留空）</Text>
        <View style={styles.inputWrap}>
          <TextInput
            style={styles.input}
            value={form.password}
            onChangeText={(password) => {
              setForm((prev) => ({ ...prev, password }));
              if (error) setError(null);
            }}
            placeholder="家庭 WiFi 密码"
            placeholderTextColor={colors['text-tertiary']}
            maxLength={63}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((visible) => !visible)}
            style={styles.eyeBtn}
            accessibilityLabel={showPassword ? '隐藏密码' : '显示密码'}
          >
            {showPassword ? (
              <Icons.EyeOff size={18} color={colors['text-tertiary']} />
            ) : (
              <Icons.Eye size={18} color={colors['text-tertiary']} />
            )}
          </TouchableOpacity>
        </View>
        <Text style={styles.inputLabel}>后端地址（只读）</Text>
        <View style={styles.readonlyBox}>
          <Text style={styles.readonlyText}>{API_BASE_URL}</Text>
        </View>
        <Text style={styles.hint}>仅支持 2.4GHz；5GHz 热点设备连不上。</Text>
        {!provisionTarget ? (
          <Text style={styles.errorText}>
            当前后端地址是 HTTPS 或格式不支持，无法直接配网，请改用局域网 HTTP 地址。
          </Text>
        ) : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <TouchableOpacity
          style={[
            styles.primaryBtn,
            (!provisionTarget || provisioning) && styles.btnDisabled,
          ]}
          onPress={() => {
            void handleProvision();
          }}
          disabled={!provisionTarget || provisioning}
          accessibilityLabel="开始配网"
        >
          {provisioning ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <Text style={styles.primaryBtnText}>开始配网</Text>
          )}
        </TouchableOpacity>
      </View>
    </>
  );

  const renderStep1 = () => {
    if (loading && !device) {
      return (
        <View style={styles.stateWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateNote}>正在检查花盆状态…</Text>
        </View>
      );
    }
    if (loadError) return renderErrorBranch();
    if (!device) {
      return (
        <View style={styles.stateWrap}>
          <Text style={styles.stateTitle}>暂时没有拿到花盆信息</Text>
          <Text style={styles.stateNote}>可以重试，或先填写信息。</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => {
              void loadDevice();
            }}
            accessibilityLabel="重试"
          >
            <Text style={styles.primaryBtnText}>重试</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (provisionSaved) return <>{renderSavedPanel()}</>;
    if (device.online === true && !showProvision) return <>{renderOnlineCard()}</>;
    return <>{renderOfflineSection()}</>;
  };

  const renderStep2 = () => (
    <>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>给花盆起个名字</Text>
        <Text style={styles.muted}>起个名字、选个摆放位置，之后在首页就能认出它。</Text>
        <Text style={styles.inputLabel}>花盆名称</Text>
        <View style={[styles.inputWrap, nameError ? styles.inputWrapError : null]}>
          <TextInput
            style={styles.input}
            value={potName}
            onChangeText={(value) => {
              setPotName(value);
              if (nameError) setNameError(null);
            }}
            placeholder="例如：客厅的龟背竹"
            placeholderTextColor={colors['text-tertiary']}
            maxLength={64}
            accessibilityLabel="花盆名称"
          />
        </View>
        {nameError ? <Text style={styles.errorText}>{nameError}</Text> : null}

        <Text style={styles.inputLabel}>摆放位置</Text>
        <View style={styles.locationChips}>
          {LOCATIONS.map((item) => {
            const active = location === item;
            return (
              <TouchableOpacity
                key={item}
                onPress={() => setLocation(item)}
                style={[styles.locationChip, active && styles.locationChipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={'摆放位置 ' + item}
              >
                <Text style={[styles.locationChipText, active && styles.locationChipTextActive]}>
                  {item}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.deviceMeta}>
          <View style={styles.deviceMetaRow}>
            <Text style={styles.deviceMetaCode}>{code}</Text>
            <View style={styles.statusLine}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: device?.online === true ? colors.success : colors['text-light'] },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: device?.online === true ? colors.success : colors['text-tertiary'] },
                ]}
              >
                {device?.online === true ? '在线' : '未上线'}
              </Text>
            </View>
          </View>
          {device?.online === true ? null : (
            <Text style={styles.deviceMetaHint}>未上线不影响填写，联网后会自动同步</Text>
          )}
        </View>
      </View>
    </>
  );

  const isEmptySelected = style === null && !plantName.trim() && styleManuallyPicked;

  const renderStep3 = () => (
    <>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>这盆是什么植物？</Text>
        <Text style={styles.muted}>
          拍照识别会自动匹配植物类型；也可以手动输入名称并选择类型。
        </Text>
        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.primaryBtn, styles.flexBtn, styles.btnGap, (photoBusy || saving) && styles.btnDisabled]}
            onPress={() => {
              void handlePickPhoto('camera');
            }}
            disabled={photoBusy || saving}
            accessibilityLabel="拍照识别"
          >
            {photoBusy && photoSource === 'camera' ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.primaryBtnText}>拍照识别</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.secondaryBtn, styles.flexBtn, (photoBusy || saving) && styles.btnDisabled]}
            onPress={() => {
              void handlePickPhoto('gallery');
            }}
            disabled={photoBusy || saving}
            accessibilityLabel="从相册选择"
          >
            {photoBusy && photoSource === 'gallery' ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.secondaryBtnText}>从相册选择</Text>
            )}
          </TouchableOpacity>
        </View>
        {photoError ? <Text style={styles.errorText}>{photoError}</Text> : null}
        {recognition ? (
          <View style={[styles.recognitionBox, styles.recognitionBoxTight]}>
            <Text style={styles.recognitionText}>
              识别结果：{recognition.name}（置信度 {Math.round(recognition.confidence * 100)}%）
            </Text>
            <Text style={styles.hint}>可以直接用这个名字，也可以改成更好记的昵称。</Text>
          </View>
        ) : null}

        <View style={styles.fieldGroup}>
          <Text style={styles.inputLabel}>植物名称（可留空）</Text>
          <View style={[styles.inputWrap, styles.inputWrapLast]}>
            <TextInput
              style={styles.input}
              value={plantName}
              onChangeText={handlePlantNameChange}
              placeholder="例如：绿萝"
              placeholderTextColor={colors['text-tertiary']}
              maxLength={100}
              editable={!saving}
              accessibilityLabel="植物名称"
            />
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>植物类型</Text>
        <Text style={styles.muted}>植物类型决定缺水预警规则。无法识别且未选择类型时，使用通用规则。</Text>
        <View style={styles.styleGrid}>
          {STYLE_KINDS.map((kind) => {
            const active = style === kind;
            return (
              <TouchableOpacity
                key={kind}
                onPress={() => chooseStyle(kind)}
                disabled={saving}
                style={[styles.styleCard, active && styles.styleCardActive, saving && styles.btnDisabled]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={'植物类型 ' + STYLE_LABELS[kind]}
              >
                <PotArt kind={kind} width={84} />
                <Text style={[styles.styleName, active && styles.styleNameActive]}>
                  {STYLE_LABELS[kind]}
                </Text>
                <Text style={styles.styleExample}>{STYLE_EXAMPLES[kind]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity
          onPress={chooseEmptyPot}
          disabled={saving}
          style={[styles.emptyCard, isEmptySelected && styles.styleCardActive, saving && styles.btnDisabled]}
          accessibilityRole="button"
          accessibilityState={{ selected: isEmptySelected }}
          accessibilityLabel="暂不添加植物，空盆"
        >
          <PotArt kind="empty" width={44} />
          <View style={styles.emptyTextWrap}>
            <Text style={[styles.styleName, isEmptySelected && styles.styleNameActive]}>
              暂不添加植物（空盆）
            </Text>
            <Text style={styles.styleExample}>之后可以在花园里再添加</Text>
          </View>
        </TouchableOpacity>
      </View>
    </>
  );

  const renderStep4 = () => {
    const online = device?.online === true;
    const trimmedPlantName = plantName.trim();
    // 未分类时仅为完成页选择展示样式。
    const doneStyle = style ?? (trimmedPlantName ? kindFor(trimmedPlantName) : null);
    const donePlantName = trimmedPlantName || (style ? STYLE_LABELS[style] : '') || '空花盆';
    const qrBusy = qrLoading || (!qrPayload && !qrError);
    return (
      <>
        {!online ? (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineText}>
              花盆还没上线，联网后会开始上报；信息已保存
            </Text>
          </View>
        ) : null}

        <View style={[styles.card, styles.doneCard]}>
          <PotArt kind={doneStyle ?? 'empty'} width={120} />
          <Text style={styles.doneName}>{potName.trim() || '我的花盆'}</Text>
          <Text style={styles.donePlant}>{donePlantName}</Text>
          <View style={styles.statusLine}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: online ? colors.success : colors['text-light'] },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                { color: online ? colors.success : colors['text-tertiary'] },
              ]}
            >
              {online ? '在线' : '未上线'}
            </Text>
          </View>
        </View>

        <View style={[styles.card, styles.qrCard]}>
          <Text style={styles.cardTitle}>花盆身份码</Text>
          <View style={styles.qrBox}>
            {qrBusy ? (
              <ActivityIndicator size="large" color={colors.primary} />
            ) : qrPayload ? (
              <QRCode value={qrPayload} size={220} backgroundColor={colors.white} />
            ) : (
              <View style={styles.qrErrorBox}>
                <Text style={styles.stateNote}>二维码加载失败，请重试</Text>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => {
                    void loadQr();
                  }}
                  accessibilityLabel="重试加载二维码"
                >
                  <Text style={styles.secondaryBtnText}>重试</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          <Text style={styles.qrHint}>身份码由后台统一生成，无需自己打印张贴</Text>
          <Text style={styles.qrCode}>{code}</Text>
        </View>

      </>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton} accessibilityLabel="返回">
          <Icons.ArrowLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>添加花盆</Text>
        <View style={styles.backButton} />
      </View>

      {code ? renderStepper() : null}

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
      >
        {!code ? (
          <View style={styles.stateWrap}>
            <View style={styles.iconWrapMuted}>
              <Icons.AlertCircle size={40} color={colors['text-tertiary']} />
            </View>
            <Text style={styles.missingTitle}>缺少设备编号</Text>
            <Text style={styles.note}>请返回上一页重新扫码或手动输入编号</Text>
            <TouchableOpacity style={styles.backCta} onPress={handleBack} accessibilityLabel="返回上一页">
              <Text style={styles.backCtaText}>返回</Text>
            </TouchableOpacity>
          </View>
        ) : step === 1 ? (
          <>
            {notice ? (
              <View style={styles.noticeBanner}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}
            {renderStep1()}
          </>
        ) : step === 2 ? (
          <>
            {notice ? (
              <View style={styles.noticeBanner}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}
            {renderStep2()}
          </>
        ) : step === 3 ? (
          renderStep3()
        ) : (
          renderStep4()
        )}
      </ScrollView>

      {code && step === 1 && loadError !== 'unauthorized' && loadError !== 'forbidden' && loadError !== 'notFound' && !(loading && !device) ? (
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.footerLink}
            onPress={goToStep2}
            accessibilityLabel="稍后配网，先填信息"
          >
            <Text style={styles.skipText}>稍后配网，先填信息</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {code && step === 2 && !(loading && !device) ? (
        <View style={styles.footer}>
          <View style={styles.footerRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, styles.flexBtn, styles.btnGap, styles.footerBtn]}
              onPress={goToStep1}
              accessibilityLabel="上一步"
            >
              <Text style={styles.secondaryBtnText}>上一步</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, styles.flexBtn, styles.footerBtn]}
              onPress={handleStep2Next}
              accessibilityLabel="下一步"
            >
              <Text style={styles.primaryBtnText}>下一步</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {code && step === 3 ? (
        <View style={styles.footer}>
          {saveError ? <Text style={styles.footerError}>{saveError}</Text> : null}
          <View style={styles.footerRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, styles.flexBtn, styles.btnGap, styles.footerBtn, saving && styles.btnDisabled]}
              onPress={() => enterStep2()}
              disabled={saving}
              accessibilityLabel="上一步"
            >
              <Text style={styles.secondaryBtnText}>上一步</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, styles.flexBtn, styles.footerBtn, (saving || photoBusy) && styles.btnDisabled]}
              onPress={() => {
                void handleSave();
              }}
              disabled={saving || photoBusy}
              accessibilityLabel="保存并完成"
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Text style={styles.primaryBtnText}>保存并完成</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {code && step === 4 ? (
        <View style={styles.footer}>
          <View style={styles.footerRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, styles.flexBtn, styles.btnGap, styles.footerBtn]}
              onPress={() => onTabChange?.('Garden')}
              accessibilityLabel="去花园"
            >
              <Text style={styles.secondaryBtnText}>去花园</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, styles.flexBtn, styles.footerBtn]}
              onPress={() => onTabChange?.('Identify')}
              accessibilityLabel="回首页"
            >
              <Text style={styles.primaryBtnText}>回首页</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <WifiScanModal
        visible={scanVisible}
        apSsid={apSsid}
        onClose={() => setScanVisible(false)}
        onSelect={(ssid) => {
          // 选完直接回填，并清掉上一轮的配网错误提示
          setForm((prev) => ({ ...prev, ssid }));
          setScanVisible(false);
          setError(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    height: 56,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  stepItem: {
    width: 52,
    alignItems: 'center',
  },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  stepCircleDone: {
    borderColor: colors.success,
    backgroundColor: colors.success,
  },
  stepNumber: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors['text-tertiary'],
  },
  stepNumberActive: {
    color: colors.white,
  },
  stepLabel: {
    marginTop: spacing.xs,
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
  },
  stepLabelActive: {
    color: colors.text,
    fontWeight: fontWeight.semibold,
  },
  stepConnector: {
    flex: 1,
    height: 2,
    marginTop: 12,
    backgroundColor: colors.border,
  },
  stepConnectorActive: {
    backgroundColor: colors.primary,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  stateWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  iconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  iconWrapMuted: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  stateTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  stateNote: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
    textAlign: 'center',
    lineHeight: typography.body.lineHeight,
    marginTop: spacing.sm,
  },
  missingTitle: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  note: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
    textAlign: 'center',
    lineHeight: typography.body.lineHeight,
  },
  backCta: {
    marginTop: spacing.xxl,
    minWidth: 160,
    paddingVertical: spacing.md - 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  backCtaText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadows.sm,
  },
  fieldGroup: {
    marginTop: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  onlineCard: {
    backgroundColor: colors.successLight,
    borderWidth: 1,
    borderColor: alpha(palette.success, 0.28),
  },
  onlineHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  onlineTextWrap: {
    flex: 1,
    marginLeft: spacing.sm,
  },
  onlineTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.success,
    marginBottom: spacing.xs,
  },
  cardTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  muted: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
    lineHeight: typography.body.lineHeight,
    marginBottom: spacing.md,
  },
  guideStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  guideBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  guideBadgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
  guideText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    lineHeight: typography.label.lineHeight,
  },
  guideCode: {
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  hint: {
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    lineHeight: typography.label.lineHeight,
    marginTop: spacing.xs,
  },
  inputLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors['text-secondary'],
    marginBottom: spacing.sm,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  inputWrapLast: {
    marginBottom: 0,
  },
  input: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.text,
    padding: 0,
  },
  eyeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 32,
    paddingHorizontal: spacing.sm + 2,
    marginLeft: spacing.xs,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  scanBtnText: {
    marginLeft: spacing.xs,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },
  readonlyBox: {
    borderRadius: borderRadius.md,
    backgroundColor: colors.divider,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.sm,
  },
  readonlyText: {
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
  },
  errorText: {
    fontSize: fontSize.sm,
    color: colors.error,
    lineHeight: typography.label.lineHeight,
    marginBottom: spacing.sm,
  },
  warnBox: {
    backgroundColor: colors.warningLight,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  warnTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.warning,
    marginBottom: spacing.xs,
  },
  warnNote: {
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    lineHeight: typography.label.lineHeight,
  },
  pollRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pollText: {
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    marginLeft: spacing.sm,
  },
  timeoutBox: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  btnRow: {
    flexDirection: 'row',
    marginTop: spacing.xs,
  },
  flexBtn: {
    flex: 1,
  },
  btnGap: {
    marginRight: spacing.sm,
  },
  primaryBtn: {
    minHeight: 46,
    paddingVertical: spacing.md - 4,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  primaryBtnText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  secondaryBtn: {
    minHeight: 46,
    paddingVertical: spacing.md - 4,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  secondaryBtnText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  linkBtn: {
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
  },
  linkBtnText: {
    fontSize: fontSize.sm,
    color: colors.primaryInk,
  },
  noticeBanner: {
    backgroundColor: colors.successLight,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
  },
  noticeText: {
    fontSize: fontSize.sm,
    color: colors.success,
  },
  footer: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  skipText: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
    textDecorationLine: 'underline',
  },
  footerLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  inputWrapError: {
    borderColor: colors.error,
  },
  locationChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  locationChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationChipActive: {
    backgroundColor: colors.primary,
  },
  locationChipText: {
    fontSize: fontSize.md,
    color: colors['text-secondary'],
  },
  locationChipTextActive: {
    color: colors.white,
    fontWeight: fontWeight.semibold,
  },
  deviceMeta: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  deviceMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deviceMetaCode: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    letterSpacing: 0.3,
  },
  deviceMetaHint: {
    marginTop: spacing.xs,
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.xs,
  },
  statusText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  recognitionBox: {
    backgroundColor: colors.successLight,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  recognitionBoxTight: {
    marginTop: spacing.sm,
    marginBottom: 0,
  },
  recognitionText: {
    fontSize: fontSize.sm,
    color: colors.text,
    lineHeight: typography.label.lineHeight,
    fontWeight: fontWeight.semibold,
  },
  styleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  styleCard: {
    width: '48.5%',
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    marginBottom: spacing.sm,
  },
  styleCardActive: {
    borderColor: colors.primary,
    backgroundColor: alpha(palette.brandPinkShadow, 0.06),
  },
  styleName: {
    marginTop: spacing.sm,
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    color: colors.text,
    textAlign: 'center',
  },
  styleNameActive: {
    color: colors.primaryInk,
    fontWeight: fontWeight.semibold,
  },
  styleExample: {
    marginTop: 2,
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    lineHeight: typography.label.lineHeight,
    textAlign: 'center',
  },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    marginTop: spacing.sm,
  },
  emptyTextWrap: {
    flex: 1,
    marginLeft: spacing.sm,
  },
  offlineBanner: {
    backgroundColor: colors.warningLight,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
  },
  offlineText: {
    fontSize: fontSize.sm,
    color: colors.warning,
    lineHeight: typography.label.lineHeight,
  },
  doneCard: {
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  doneName: {
    marginTop: spacing.sm,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  donePlant: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    fontSize: fontSize.md,
    color: colors['text-secondary'],
  },
  qrCard: {
    alignItems: 'center',
  },
  qrBox: {
    width: 236,
    height: 236,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
  },
  qrErrorBox: {
    alignItems: 'center',
  },
  qrHint: {
    marginTop: spacing.md,
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
    textAlign: 'center',
  },
  qrCode: {
    marginTop: spacing.xs,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors['text-secondary'],
  },
  footerRow: {
    flexDirection: 'row',
    width: '100%',
  },
  footerBtn: {
    marginTop: 0,
  },
  footerError: {
    fontSize: fontSize.sm,
    color: colors.error,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
});