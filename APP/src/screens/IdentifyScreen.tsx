// 识别（首页）屏幕 - 美化版
import React, { useState, useRef, useEffect } from 'react';
import { useReducedMotion, getApiErrorMessage } from '../utils/resilience';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Text,
  ActivityIndicator,
  Image,
  TextInput,
  Alert,
  Animated,
  Dimensions,
  AppState,
  RefreshControl,
  Platform,
} from 'react-native';
import { Image as RNImage } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icons } from '../components/Icon';
import { BboxOverlay, BboxItem } from '../components/BboxOverlay';
import { PotCard, potViewsFromDevices } from '../components/PotCard';
import { EmptyArt } from '../components/PotArt';
import type { PotView } from '../components/PotCard';
import { PotAddGuide } from '../components/PotAddGuide';
import { PhotoCaptureModal } from '../components/PhotoCaptureModal';
import { getDevices } from '../services/deviceService';
import { colors, spacing, borderRadius, shadows, fontSize, fontWeight, touchTarget, palette, alpha, typography } from '../constants/theme';
import { diagnosisColor, identifyShortcuts } from '../theme/domain';
import { recognizePlant, RecognitionResult } from '../services/recognitionService';
import { getPopularPlants, Plant } from '../services/plantService';
import { getWeatherTips, WeatherData } from '../services/weatherService';
import { API_BASE_URL } from '../services/config';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationProps } from '../navigation/AppNavigator';

// 缓存键名
const WEATHER_CACHE_KEY = 'weather_cache';
const LOCATION_CACHE_KEY = 'location_cache';
const CACHE_EXPIRY_HOURS = 6; // 缓存6小时

// 默认位置坐标（贵州省都匀市旗山大道北段8号）
const DEFAULT_LATITUDE = 26.26;
const DEFAULT_LONGITUDE = 107.52;

// 检测标签类型
interface DetectionTag {
  name: string;
  count: number;
  color: string;
}

// 获取完整的图片URL
const getFullImageUrl = (url: string | undefined): string | undefined => {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.startsWith('http')) return trimmed;
  return `${API_BASE_URL}${trimmed}`;
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface IdentifyScreenProps extends Partial<NavigationProps> {}

export function IdentifyScreen({ onNavigate, currentTab, onTabChange, isLoggedIn, onRequireLogin }: IdentifyScreenProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showPlantCard, setShowPlantCard] = useState(false);
  const [recognitionResult, setRecognitionResult] = useState<RecognitionResult | null>(null);
  const [plantNickname, setPlantNickname] = useState('');
  const [recommendPlants, setRecommendPlants] = useState<Plant[]>([]);
  const [capturedImageUri, setCapturedImageUri] = useState<string>('');
  const [recommendImageErrors, setRecommendImageErrors] = useState<Record<number, boolean>>({});
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [weatherTip, setWeatherTip] = useState<string>('');
  const [weatherLoading, setWeatherLoading] = useState(false);
  // 天气失败时要说出「失败了」，不能只是悄悄退回空态：空态看起来像「你还没获取过」
  const [weatherError, setWeatherError] = useState(false);
  const [detectionBboxes, setDetectionBboxes] = useState<BboxItem[]>([]);
  const [detectionTags, setDetectionTags] = useState<DetectionTag[]>([]);
  // 首页花盆卡片：优先展示真实设备，没连设备时用演示数据
  const [pots, setPots] = useState<PotView[]>([]);
  const [potIndex, setPotIndex] = useState(0);
  const [potsRefreshing, setPotsRefreshing] = useState(false);
  // 没有设备时卡片显示空盆，点开是添加引导
  const [showPotGuide, setShowPotGuide] = useState(false);
  // 轮询回填时用来定位"用户正看着哪一盆"，避免刷新后跳回第一盆
  const potsRef = useRef<PotView[]>([]);
  const potIndexRef = useRef(0);

  useEffect(() => {
    potsRef.current = pots;
  }, [pots]);

  useEffect(() => {
    potIndexRef.current = potIndex;
  }, [potIndex]);

  // 拉取花盆设备；未登录不请求（后端未登录会返回全部未认领设备），列表为空时卡片显示添加入口
  const loadPots = async () => {
    if (!isLoggedIn) {
      setPots([]);
      setPotIndex(0);
      return;
    }
    try {
      const devices = await getDevices();
      // 设备被解绑或还没上电时返回空列表，卡片要跟着回到空盆状态
      // 只把已经种下植物的设备当花盆；认领了还没设置植物的（含联调遗留的 FG-SIM-*）
      // 不再渲染成一个个“待添加”空盆，添加/继续设置统一走标题行那个“添加”按钮
      const nextPots = potViewsFromDevices(devices);
      const keepKey = potsRef.current[potIndexRef.current]?.key;
      const keepIndex = keepKey ? nextPots.findIndex((item) => item.key === keepKey) : -1;
      setPots(nextPots);
      setPotIndex(keepIndex >= 0 ? keepIndex : 0);
    } catch (error) {
    }
  };

  // 首屏加载一次；此后每 30 秒静默刷新，只在 App 前台时请求
  useEffect(() => {
    loadPots();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') loadPots();
    }, 30000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadPots();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [isLoggedIn]);

  const handlePotsRefresh = async () => {
    setPotsRefreshing(true);
    await loadPots();
    setPotsRefreshing(false);
  };

  // 空态卡片上的添加入口：未登录先去登录，登录后进扫码页
  const handleAddPotPress = () => {
    if (!isLoggedIn) {
      onRequireLogin?.();
      return;
    }
    onNavigate?.('PotScan');
  };

  // 加载缓存的天气数据
  const loadCachedWeather = async () => {
    try {
      const cached = await AsyncStorage.getItem(WEATHER_CACHE_KEY);
      if (cached) {
        const { weather, tip, timestamp } = JSON.parse(cached);
        // 检查缓存是否过期
        const now = Date.now();
        const cacheAge = now - timestamp;
        const expiryMs = CACHE_EXPIRY_HOURS * 60 * 60 * 1000;

        if (cacheAge < expiryMs) {
          setWeatherData(weather);
          setWeatherTip(tip);
          return true; // 缓存有效
        }
      }
    } catch (error) {
      console.error('加载天气缓存失败', error);
    }
    return false; // 缓存无效
  };

  useEffect(() => {
    loadRecommendPlants();
    // 优先加载缓存，然后检查是否需要获取新数据
    loadCachedWeather();
    // 首次打开时获取天气（仅当没有有效缓存时）
    checkAndFetchWeather();
  }, []);

  const loadRecommendPlants = async () => {
    try {
      const data = await getPopularPlants(10);
      setRecommendPlants(data.items || []);
    } catch (error) {
      console.error('加载推荐植物失败', error);
    }
  };

  // 检查并获取天气（仅当没有缓存或缓存过期时）
  const checkAndFetchWeather = async () => {
    try {
      const cached = await AsyncStorage.getItem(WEATHER_CACHE_KEY);
      if (cached) {
        const { timestamp } = JSON.parse(cached);
        const now = Date.now();
        const cacheAge = now - timestamp;
        const expiryMs = CACHE_EXPIRY_HOURS * 60 * 60 * 1000;

        // 如果缓存有效，不自动获取
        if (cacheAge < expiryMs) {
          return;
        }
      }
    } catch (error) {
      console.error('检查缓存失败', error);
    }

    // 缓存无效，获取新数据
    fetchWeatherTip();
  };

  // 使用指定坐标获取天气（抽取公共逻辑）
  const fetchWeatherWithCoords = async (latitude: number, longitude: number) => {
    try {

      const data = await getWeatherTips(latitude, longitude);
      setWeatherData(data.weather);
      setWeatherTip(data.tip);
      // 保存天气数据到缓存
      await AsyncStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({
        weather: data.weather,
        tip: data.tip,
        timestamp: Date.now()
      }));
    } catch (err) {
      console.error('获取天气失败', err);
      setWeatherError(true);
    } finally {
      setWeatherLoading(false);
    }
  };

  // 获取天气和AI小贴士
  const fetchWeatherTip = async () => {
    setWeatherError(false);
    setWeatherLoading(true);
    try {
      // 使用 expo-location 获取GPS定位
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        fetchWeatherWithCoords(DEFAULT_LATITUDE, DEFAULT_LONGITUDE);
        return;
      }

      // 尝试获取缓存的位置
      let latitude: number, longitude: number;
      const cachedLocation = await AsyncStorage.getItem(LOCATION_CACHE_KEY);

      try {
        if (cachedLocation) {
          const { lat, lon, timestamp } = JSON.parse(cachedLocation);
          const cacheAge = Date.now() - timestamp;
          // 位置缓存1小时内有效
          if (cacheAge < 60 * 60 * 1000) {
            latitude = lat;
            longitude = lon;
          } else {
            // 位置过期，重新获取
            const location = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            latitude = location.coords.latitude;
            longitude = location.coords.longitude;
            // 保存位置到缓存
            await AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify({
              lat: latitude,
              lon: longitude,
              timestamp: Date.now()
            }));
          }
        } else {
          // 首次获取位置
          const location = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          latitude = location.coords.latitude;
          longitude = location.coords.longitude;
          // 保存位置到缓存
          await AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify({
            lat: latitude,
            lon: longitude,
            timestamp: Date.now()
          }));
        }

        fetchWeatherWithCoords(latitude, longitude);
      } catch (locationError: any) {
        // 定位失败，使用默认位置
        console.warn('[Weather] 定位失败，使用默认位置:', locationError?.message);
        fetchWeatherWithCoords(DEFAULT_LATITUDE, DEFAULT_LONGITUDE);
      }
    } catch (error) {
      console.error('获取天气失败', error);
      setWeatherError(true);
      setWeatherLoading(false);
    }
  };

  // 动画值
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(50)).current;

  const reducedMotion = useReducedMotion();
  const busyRef = useRef(false);

  useEffect(() => {
    if (reducedMotion) {
      pulseAnim.setValue(1);
      floatAnim.setValue(0);
      slideAnim.setValue(0);
      return;
    }
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.05, duration: 1500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1500, useNativeDriver: true }),
      ])
    );
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: 1, duration: 3000, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 3000, useNativeDriver: true }),
      ])
    );
    const spring = Animated.spring(slideAnim, {
      toValue: 0,
      tension: 50,
      friction: 8,
      useNativeDriver: true,
    });
    pulseLoop.start();
    floatLoop.start();
    spring.start();
    return () => {
      pulseLoop.stop();
      floatLoop.stop();
      spring.stop();
    };
  }, [reducedMotion, pulseAnim, floatAnim, slideAnim]);

  const handleIdentify = async (imageUri: string) => {
    if (busyRef.current || !imageUri) return;
    busyRef.current = true;
    try {
      setIsLoading(true);
      // 保存照片URI用于显示
      setCapturedImageUri(imageUri);

      try {
        const result = await recognizePlant(imageUri);

        // 解析检测框数据
        const bboxes: BboxItem[] = [];
        const tagMap: Record<string, { count: number; color: string }> = {};

        const getTypeColor = (type?: string): string => diagnosisColor(type);

        // 植物检测框
        if (result.plant) {
          if (result.plant.detections && result.plant.detections.length > 0) {
            result.plant.detections.forEach((det: any) => {
              if (det.bbox && det.bbox.length === 4) {
                bboxes.push({
                  name: det.name || result.plant?.name || '植物',
                  confidence: det.confidence || 0,
                  bbox: det.bbox,
                  type: 'plant',
                });
                const name = det.name || result.plant?.name || '植物';
                if (!tagMap[name]) {
                  tagMap[name] = { count: 0, color: getTypeColor('plant') };
                }
                tagMap[name].count++;
              }
            });
          }
        }

        // 病虫害检测框
        if (result.pest) {
          if (result.pest.detections && result.pest.detections.length > 0) {
            result.pest.detections.forEach((det: any) => {
              if (det.bbox && det.bbox.length === 4) {
                const pestType = det.type || result.pest?.type || 'pest';
                bboxes.push({
                  name: det.name || result.pest?.name || '病虫害',
                  confidence: det.confidence || 0,
                  bbox: det.bbox,
                  type: pestType,
                });
                const name = det.name || result.pest?.name || '病虫害';
                if (!tagMap[name]) {
                  tagMap[name] = { count: 0, color: getTypeColor(pestType) };
                }
                tagMap[name].count++;
              }
            });
          }
        }

        // 转换为标签数组
        const tags: DetectionTag[] = Object.entries(tagMap).map(([name, data]) => ({
          name,
          count: data.count,
          color: data.color,
        }));

        setDetectionBboxes(bboxes);
        setDetectionTags(tags);

        setRecognitionResult(result);
        setShowPlantCard(true);
      } catch (apiError) {
        // 识别接口异常时不再伪造识别结果，明确告知失败并允许重试
        console.warn('识别接口调用失败', apiError);
        setDetectionBboxes([]);
        setDetectionTags([]);
        setRecognitionResult(null);
        setShowPlantCard(false);
        Alert.alert('识别失败', getApiErrorMessage(apiError, '无法完成识别，请稍后重试'));
      }
    } catch (error) {
      Alert.alert('识别失败', getApiErrorMessage(error, '请重试或检查网络连接'));
    } finally {
      busyRef.current = false;
      setIsLoading(false);
    }
  };

  const handleAddToGarden = () => {
    Alert.alert('添加成功', '已添加到我的花园');
    setShowPlantCard(false);
    setRecognitionResult(null);
    setPlantNickname('');
    setDetectionBboxes([]);
    setDetectionTags([]);
  };

  const closePlantCard = () => {
    setShowPlantCard(false);
    setRecognitionResult(null);
    setPlantNickname('');
    setCapturedImageUri('');
    setDetectionBboxes([]);
    setDetectionTags([]);
  };

  const quickActions = [
    { id: 'diagnose', label: '病症诊断', icon: Icons.Stethoscope, color: identifyShortcuts.diagnose.color, desc: '植物看病', screen: 'Diagnosis' },
    { id: 'recommend', label: '新手推荐', icon: Icons.Sparkles, color: identifyShortcuts.recommend.color, desc: '智能推荐', screen: 'Recommendation' },
    { id: 'reminder', label: '智能提醒', icon: Icons.Bell, color: identifyShortcuts.reminder.color, desc: '浇水施肥', screen: 'Reminder' },
    { id: 'consult', label: 'AI问诊', icon: Icons.MessageCircle, color: identifyShortcuts.consult.color, desc: '在线问答', screen: 'ConsultationList' },
  ];

  const handleQuickAction = (action: typeof quickActions[0]) => {
    if (onNavigate) {
      const screenMap: Record<string, 'Diagnosis' | 'Recommendation' | 'Reminder' | 'ConsultationList'> = {
        'diagnose': 'Diagnosis',
        'recommend': 'Recommendation',
        'reminder': 'Reminder',
        'consult': 'ConsultationList',
      };
      onNavigate(screenMap[action.id] || null);
    } else {
      Alert.alert(action.label, `即将跳转到${action.desc}页面`);
    }
  };

  const handleRecommendPlant = (plant: Plant) => {
    if (onNavigate && plant.id) {
      // 跳转到百科详情
      onNavigate('EncyclopediaDetail', { plantId: plant.id });
    } else {
      Alert.alert(plant.name, `即将跳转到${plant.name}的详情页`);
    }
  };

  const insets = useSafeAreaInsets();
  // 悬浮 Tab 栏实际压住内容的高度 = 栏高 - 安全区底边距，再留 16dp 呼吸位
  const scrollBottomPad =
    Math.max(64 + (Platform.OS === 'ios' ? insets.bottom + 8 : 8) - insets.bottom, 0) + spacing.md;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollBottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={potsRefreshing}
            onRefresh={handlePotsRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Hero Section - 晨光：一层很淡的玫瑰纸色从天光落到纸面。
            品牌粉不做整块涂料 —— 它是「现在能做的事」的颜色，
            整页只留给下面那颗实心的「拍照识别」。 */}
        <LinearGradient
          colors={[palette.roseWash, palette.roseMist, colors.background]}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.heroSection}
        >
          {/* 装饰性背景元素 */}
          <View style={styles.decorCircle1} />
          <View style={styles.decorCircle2} />
          <View style={styles.decorCircle3} />

          {/* 浮动叶子装饰 */}
          <Animated.View
            style={[
              styles.floatingLeaf1,
              {
                opacity: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                transform: [
                  {
                    translateY: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -15] }),
                  },
                ],
              },
            ]}
          >
            <Icons.Leaf size={40} color={alpha(palette.rose, 0.14)} />
          </Animated.View>
          <Animated.View
            style={[
              styles.floatingLeaf2,
              {
                opacity: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.7] }),
                transform: [
                  {
                    translateY: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }),
                  },
                ],
              },
            ]}
          >
            <Icons.Sprout size={30} color={alpha(palette.rose, 0.12)} />
          </Animated.View>

          <View style={styles.heroContent}>
            <Animated.View
              style={[
                styles.brandBadge,
                { transform: [{ scale: pulseAnim }] },
              ]}
            >
              <Image
                source={require('../../assets/logo.png')}
                style={styles.logoImage}
              />
            </Animated.View>
            <View style={styles.heroText}>
              <Text style={styles.heroTitle}>护花使者</Text>
              <Text style={styles.heroSubtitle}>你的掌上植物管家</Text>
            </View>
          </View>
        </LinearGradient>

        {/* Main Content */}
        <View style={styles.mainContent}>
          {/* 花盆卡片 - 一屏一盆，点击进入花园 */}
          <View style={styles.potSection}>
            {pots.length > 0 ? (
              <PotCard
                pot={pots[potIndex] || pots[0]}
                index={potIndex}
                total={pots.length}
                // 多盆时卡片右上角已有 1/N 翻页器，这里只补一盆时的数量，避免重复
                metaText={pots.length === 1 ? '共 1 盆' : undefined}
                onAddPot={handleAddPotPress}
                onPrev={() => {
                  if (pots.length < 2) return;
                  setPotIndex((potIndex - 1 + pots.length) % pots.length);
                }}
                onNext={() => {
                  if (pots.length < 2) return;
                  setPotIndex((potIndex + 1) % pots.length);
                }}
                onOpen={() => {
                  const pot = pots[potIndex] || pots[0];
                  // 已认领但还没选植物的花盆：带设备编号去设置页
                  if (pot && pot.kind === 'empty' && /^FG-/i.test(pot.key)) {
                    if (!isLoggedIn) {
                      onRequireLogin?.();
                      return;
                    }
                    onNavigate?.('PotSetup', { code: pot.key, step: 3 });
                    return;
                  }
                  if (onTabChange) onTabChange('Garden');
                }}
              />
            ) : (
              <View style={styles.addCard}>
                <EmptyArt width={104} />
                <Text style={styles.addTitle} accessibilityRole="header">
                  {isLoggedIn ? '还没有添加花盆' : '我的花盆'}
                </Text>
                <Text style={styles.addDesc}>
                  {isLoggedIn
                    ? '扫花盆上的二维码即可认领，认领后这里会显示这盆花的实时数据'
                    : '登录后可扫码添加花盆，查看实时数据。'}
                </Text>
                <TouchableOpacity
                  style={[styles.addPotButton, !isLoggedIn && styles.homeActionFill]}
                  activeOpacity={0.85}
                  onPress={handleAddPotPress}
                  accessibilityRole="button"
                >
                  {isLoggedIn ? (
                    <Icons.Plus size={16} color={palette.roseDeep} />
                  ) : (
                    <Icons.User size={16} color={colors.white} />
                  )}
                  <Text style={[styles.addPotButtonText, !isLoggedIn && styles.homeActionText]}>
                    {isLoggedIn ? '扫码添加花盆' : '去登录'}
                  </Text>
                  <Icons.ChevronRight size={16} color={isLoggedIn ? palette.roseDeep : colors.white} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.addGuideLink}
                  onPress={() => setShowPotGuide(true)}
                  accessibilityRole="button"
                  accessibilityLabel="查看添加花盆的步骤"
                >
                  <Text style={styles.addGuideLinkText}>怎么添加花盆？</Text>
                </TouchableOpacity>
              </View>
            )}
            {pots.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.potJumpScroll}
                contentContainerStyle={styles.potJumpRow}
              >
                {pots.map((p, i) => {
                  const active = i === potIndex;
                  return (
                    <TouchableOpacity
                      key={p.key}
                      onPress={() => setPotIndex(i)}
                      style={[styles.potJumpChip, active && styles.potJumpChipActive]}
                      accessibilityRole="button"
                      accessibilityLabel={`切换到第 ${i + 1} 盆`}
                    >
                      <Text
                        style={[styles.potJumpChipText, active && styles.potJumpChipTextActive]}
                        numberOfLines={1}
                      >
                        {`${i + 1}. ${p.nickname || p.plantName || '空盆'}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>

          <Animated.View
            style={[
              styles.identifyCard,
              { transform: [{ translateY: slideAnim }] },
            ]}
          >
            {!showPlantCard ? (
              <>
                <View style={styles.identifyHeader}>
                  <View style={styles.identifyFlower}>
                    <Icons.Flower2 size={24} color={palette.rose} />
                  </View>
                  <View style={styles.identifyHeading}>
                    <Text style={styles.identifyTitle} accessibilityRole="header">AI 植物识别</Text>
                    <Text style={styles.identifyDesc}>尽量拍清楚叶片或花朵</Text>
                  </View>
                </View>

                {isLoading ? (
                  <View style={styles.identifyLoading}>
                    <ActivityIndicator size="small" color={palette.rose} />
                    <Text style={styles.identifyLoadingText} accessibilityLiveRegion="polite">正在识别植物…</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => { if (!busyRef.current) setCameraOpen(true); }}
                    accessibilityRole="button"
                    activeOpacity={0.85}
                    style={[styles.identifyButton, styles.homeActionFill]}
                  >
                    <Icons.Camera size={20} color={colors.white} />
                    <Text style={[styles.identifyButtonText, styles.homeActionText]}>拍照识别</Text>
                    <Icons.ChevronRight size={18} color={colors.white} />
                  </TouchableOpacity>
                )}
              </>
            ) : (
              // 识别结果展示
              <View>
                <View style={styles.resultHeader}>
                  <View style={styles.resultBadge}>
                    <Icons.Check size={14} color={colors.white} />
                    <Text style={styles.resultBadgeText}>识别成功</Text>
                  </View>
                </View>

                {/* 检测结果标签 */}
                {detectionTags.length > 0 && (
                  <View style={styles.detectionTagsCard}>
                    <Text style={styles.detectionTagsTitle}>检测结果</Text>
                    <View style={styles.detectionTagsList}>
                      {detectionTags.map((tag, index) => (
                        <View key={index} style={styles.detectionTag}>
                          <View style={[styles.detectionTagDot, { backgroundColor: tag.color }]} />
                          <Text style={styles.detectionTagName}>{tag.name}</Text>
                          <Text style={styles.detectionTagSeparator}>×</Text>
                          <Text style={[styles.detectionTagCount, { color: tag.color }]}>{tag.count}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <View style={styles.resultCard}>
                  {capturedImageUri && typeof capturedImageUri === 'string' && capturedImageUri.trim().length > 0 ? (
                    <View style={styles.resultImageContainer}>
                      {/* 图片 */}
                      <Image source={{ uri: capturedImageUri }} style={styles.resultImage} />
                      {/* 检测框覆盖层 */}
                      <BboxOverlay
                        imageUri={capturedImageUri}
                        bboxes={detectionBboxes}
                        containerHeight={200}
                        containerWidth={Dimensions.get('window').width - spacing.md * 2}
                      />
                    </View>
                  ) : (
                    <View style={styles.resultPlantIcon}>
                      <Icons.Flower2 size={32} color={colors.primary} />
                    </View>
                  )}
                  <View style={styles.resultInfo}>
                    <Text style={styles.plantName}>
                      {recognitionResult?.name || '识别中...'}
                    </Text>
                    <View style={styles.confidenceBadge}>
                      <Text style={styles.confidenceText}>
                        {Math.round((recognitionResult?.confidence || 0) * 100)}% 匹配
                      </Text>
                    </View>
                  </View>
                </View>

                {/* 操作按钮 */}
                <View style={styles.resultButtons}>
                  <TouchableOpacity
                    onPress={closePlantCard}
                    style={styles.retryButton}
                    activeOpacity={0.7}
                  >
                    <Icons.ArrowLeft size={16} color={colors['text-secondary']} />
                    <Text style={styles.retryButtonText}>重新识别</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleAddToGarden}
                    style={styles.addButton}
                    activeOpacity={0.7}
                  >
                    <Icons.Plus size={18} color={colors.white} />
                    <Text style={styles.addButtonText}>加入花园</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </Animated.View>

          {/* 天气与养护建议 */}
          <View style={styles.section}>
            <View style={styles.weatherCard}>
              <View style={styles.weatherHeader}>
                <View style={styles.weatherBadge}>
                  <Icons.Cloud size={20} color={palette.roseDeep} />
                </View>
                <Text style={styles.weatherTitle} accessibilityRole="header">天气小助手</Text>
                {weatherData && (
                  <TouchableOpacity
                    style={styles.refreshButton}
                    onPress={fetchWeatherTip}
                    disabled={weatherLoading}
                    activeOpacity={0.65}
                    accessibilityRole="button"
                    accessibilityLabel="刷新天气和养护建议"
                    accessibilityState={{ disabled: weatherLoading, busy: weatherLoading }}
                  >
                    {weatherLoading ? (
                      <ActivityIndicator size="small" color={palette.roseDeep} />
                    ) : (
                      <Icons.RefreshCw size={16} color={palette.roseDeep} />
                    )}
                  </TouchableOpacity>
                )}
              </View>
              {weatherData ? (
                <>
                  <LinearGradient colors={[palette.roseMist, palette.roseWash]} style={styles.weatherSummary}>
                    <View style={styles.weatherLocationRow}>
                      <Icons.MapPin size={14} color={palette.roseDeep} />
                      <Text style={styles.weatherLocation}>{weatherData.location}</Text>
                    </View>
                    <View style={styles.weatherMainInfo}>
                      <Text style={styles.weatherTemp}>{weatherData.temp}°</Text>
                      <View style={styles.weatherDetails}>
                        <Text style={styles.weatherCondition}>{weatherData.condition}</Text>
                        <Text style={styles.weatherTempRange}>
                          最高 {weatherData.tempMax}° · 最低 {weatherData.tempMin}°
                        </Text>
                      </View>
                    </View>
                    <View style={styles.weatherMetrics}>
                      <View style={styles.weatherMetricItem}>
                        <View style={styles.weatherMetricHeading}>
                          <Icons.Droplets size={14} color={palette.roseDeep} />
                          <Text style={styles.weatherMetricLabel}>湿度</Text>
                        </View>
                        <Text style={styles.weatherMetricValue}>{weatherData.humidity}%</Text>
                      </View>
                      <View style={styles.weatherMetricItem}>
                        <View style={styles.weatherMetricHeading}>
                          <Icons.Wind size={14} color={palette.roseDeep} />
                          <Text style={styles.weatherMetricLabel}>风速</Text>
                        </View>
                        <Text style={styles.weatherMetricValue}>{weatherData.windSpeed}</Text>
                      </View>
                      <View style={styles.weatherMetricItem}>
                        <View style={styles.weatherMetricHeading}>
                          <Icons.Sun size={14} color={palette.roseDeep} />
                          <Text style={styles.weatherMetricLabel}>紫外线</Text>
                        </View>
                        <Text style={styles.weatherMetricValue}>UV {weatherData.uvIndex}</Text>
                      </View>
                    </View>
                  </LinearGradient>
                  <View style={styles.weatherTipSection}>
                    <View style={styles.weatherTipHeader}>
                      <Icons.Leaf size={17} color={palette.roseDeep} />
                      <Text style={styles.weatherTipTitle} accessibilityRole="header">今日养护建议</Text>
                    </View>
                    <Text style={styles.weatherTipText}>{weatherTip}</Text>
                    {weatherError && (
                      <Text accessibilityLiveRegion="polite" style={styles.weatherErrorText}>
                        刷新失败，请重试
                      </Text>
                    )}
                  </View>
                </>
              ) : weatherLoading ? (
                <View style={styles.weatherLoading}>
                  <ActivityIndicator size="small" color={palette.roseDeep} />
                  <Text accessibilityLiveRegion="polite" style={styles.weatherLoadingText}>正在获取天气…</Text>
                </View>
              ) : weatherError ? (
                // 失败态必须和空态分开：用户要知道是「取不到」而不是「还没取」
                <View style={styles.weatherErrorCard}>
                  <Icons.AlertCircle size={24} color={palette.roseDeep} />
                  <View style={styles.weatherErrorTextBlock}>
                    <Text style={styles.weatherErrorTitle}>暂时取不到天气</Text>
                    <Text style={styles.weatherErrorText}>检查一下网络连接，再试一次</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.weatherErrorRetry}
                    onPress={fetchWeatherTip}
                    accessibilityRole="button"
                    accessibilityLabel="重试获取天气"
                  >
                    <Text style={styles.weatherErrorRetryText}>重试</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.weatherEmpty}
                  onPress={fetchWeatherTip}
                  accessibilityRole="button"
                >
                  <Text style={styles.weatherEmptyText}>获取今日天气和养护建议</Text>
                  <Icons.ChevronRight size={16} color={palette.roseDeep} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* 今日推荐植物 - 横向滚动。
              没有数据时整段不出现：一个只剩标题的空推荐位，看起来像加载坏了。 */}
          {recommendPlants.length > 0 && (
          <View style={[styles.section, styles.lastSection]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>今日推荐</Text>
              <TouchableOpacity style={styles.viewAllButton} onPress={() => onTabChange?.('Encyclopedia')}>
                <Text style={styles.viewAllText}>查看全部</Text>
                <Icons.ChevronRight size={14} color={colors.primary} />
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recommendScroll}
            >
              {recommendPlants.map((plant, index) => {
                // 根据分类设置颜色
                // 照片已经是植物的颜色了，标签再上色就成了第二套色卡
                const plantColor = palette.roseDeep;
                return (
                <TouchableOpacity
                  key={plant.id || index}
                  style={styles.recommendCard}
                  activeOpacity={0.8}
                  onPress={() => handleRecommendPlant(plant)}
                >
                  <View style={[styles.recommendImage, { backgroundColor: palette.roseMist }]}>
                    {(() => {
                      const fullImageUrl = getFullImageUrl(plant.image_url);
                      const showImage = fullImageUrl && !recommendImageErrors[plant.id];
                      return showImage ? (
                        <RNImage
                          source={{ uri: fullImageUrl }}
                          style={styles.recommendCardImage}
                          onError={() => {
                            setRecommendImageErrors(prev => ({ ...prev, [plant.id]: true }));
                          }}
                        />
                      ) : (
                        <Icons.Plant size={40} color={plantColor} />
                      );
                    })()}
                  </View>
                  <View style={styles.recommendInfo}>
                    <Text style={styles.recommendName}>{plant.name}</Text>
                    <Text style={styles.recommendDesc}>{plant.description?.slice(0, 20) || plant.category || '室内植物'}</Text>
                    <View style={styles.recommendTags}>
                      <View style={[styles.recommendTag, { backgroundColor: palette.roseTint }]}>
                        <Text style={[styles.recommendTagText, { color: plantColor }]}>{plant.category || '室内'}</Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              )})}
            </ScrollView>
          </View>
          )}

          {/* 快捷功能 - 横向卡片 */}
          <View style={[styles.section, styles.lastRow]}>
            <Text style={styles.sectionTitle}>快捷功能</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickActionsContainer}
            >
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <TouchableOpacity
                    key={action.id}
                    style={styles.quickActionCard}
                    activeOpacity={0.8}
                    onPress={() => handleQuickAction(action)}
                  >
                    <View style={[styles.quickActionIcon, { backgroundColor: alpha(action.color, 0.12) }]}>
                      <Icon size={22} color={action.color} />
                    </View>
                    <Text style={styles.quickActionLabel}>{action.label}</Text>
                    <Text style={styles.quickActionDesc}>{action.desc}</Text>
                    <View style={styles.quickActionArrow}>
                      <Icons.ChevronRight size={14} color={colors['text-tertiary']} />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>

      </ScrollView>

      {cameraOpen ? (
        <PhotoCaptureModal title="拍照识别植物" onClose={() => setCameraOpen(false)} onPhoto={handleIdentify} />
      ) : null}
      <PotAddGuide
        visible={showPotGuide}
        onClose={() => setShowPotGuide(false)}
        onScan={() => {
          setShowPotGuide(false);
          if (isLoggedIn) {
            onNavigate?.('PotScan');
          } else {
            onRequireLogin?.();
          }
        }}
        onOpenGarden={() => {
          setShowPotGuide(false);
          if (onTabChange) onTabChange('Garden');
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
  scroll: {
    flex: 1,
  },
  // 底部留白不是固定值：由组件里的 scrollBottomPad 按 Tab 栏实际高度换算，见 return 上方
  scrollContent: {},
  // Hero Section
  heroSection: {
    // 底色由 LinearGradient 给，这里只负责形状

    paddingTop: spacing.xl * 1,
    paddingBottom: 0,
    paddingHorizontal: spacing.lg,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    overflow: 'hidden',
    position: 'relative',
  },
  decorCircle1: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: alpha(palette.rose, 0.06),
    top: -50,
    right: -50,
  },
  decorCircle2: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: alpha(palette.rose, 0.05),
    bottom: 20,
    left: -30,
  },
  decorCircle3: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: alpha(palette.rose, 0.04),
    top: 100,
    left: 20,
  },
  floatingLeaf1: {
    position: 'absolute',
    top: 60,
    right: 40,
  },
  floatingLeaf2: {
    position: 'absolute',
    bottom: 80,
    right: 80,
  },
  heroContent: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  brandBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.roseLine,
    overflow: 'hidden',
  },
  logoImage: {
    width: 54,
    height: 54,
    resizeMode: 'contain',
  },
  heroText: {
    marginLeft: spacing.md,
  },
  heroTitle: {
    ...typography.display,
    color: colors.text,
    letterSpacing: 1,
  },
  heroSubtitle: {
    fontSize: typography.body.fontSize,
    color: colors['text-secondary'],
    marginTop: 2,
  },
  // Main Content
  mainContent: {
    paddingHorizontal: spacing.lg,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  // 花盆卡片区：标题、盆数和添加入口都收进卡片里，卡片上方不再单独占一行
  potSection: {
    // 与 hero 的唯一间距（mainContent 不再用负 margin 对冲）
    marginTop: spacing.xl *0.1,
    marginBottom: spacing.xxl,
  },
  // 未登录或还没认领花盆：不渲染花盆，改成一块添加入口
  addCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    // 上下留白刻意不等：底部还要容纳「怎么添加花盆?」的可点区（44pt 内居中），
    // 视觉留白才与顶部对齐
    paddingTop: spacing.xxl,
    paddingBottom: spacing.lg,
  },
  addTitle: {
    marginTop: spacing.md,
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  addDesc: {
    marginTop: spacing.sm,
    fontSize: fontSize.sm,
    lineHeight: typography.label.lineHeight,
    color: colors['text-secondary'],
    textAlign: 'center',
  },
  addPotButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.comfortable,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.control,
    backgroundColor: palette.roseWash,
    borderWidth: 1,
    borderColor: palette.roseLine,
  },
  addPotButtonText: {
    ...typography.body,
    flexShrink: 1,
    fontWeight: fontWeight.semibold,
    color: palette.roseDeep,
  },
  addGuideLink: {
    marginTop: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  addGuideLinkText: {
    fontSize: fontSize.sm,
    color: colors['text-tertiary'],
  },
  potJumpScroll: {
    marginTop: spacing.md,
    // 花盆多时横向滑动，负边距让首尾卡片贴齐内容区边缘
    marginHorizontal: -spacing.lg,
  },
  potJumpRow: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  potJumpChip: {
    minHeight: 36,
    maxWidth: 136,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  potJumpChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  potJumpChipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors['text-secondary'],
  },
  potJumpChipTextActive: {
    color: colors.white,
  },
  identifyCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xxl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: palette.roseLine,
  },
  identifyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xs,
  },
  identifyHeading: {
    flex: 1,
    gap: spacing.xs,
  },
  identifyFlower: {
    width: touchTarget.comfortable,
    height: touchTarget.comfortable,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.control,
    backgroundColor: palette.roseWash,
  },
  identifyTitle: {
    ...typography.title,
    color: colors.text,
  },
  identifyDesc: {
    ...typography.body,
    color: colors['text-secondary'],
  },
  identifyLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: touchTarget.comfortable,
    marginTop: spacing.md,
    padding: spacing.sm,
    gap: spacing.sm,
    borderRadius: borderRadius.control,
    backgroundColor: palette.roseWash,
  },
  identifyLoadingText: {
    ...typography.body,
    color: palette.roseDeep,
    flexShrink: 1,
  },
  identifyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.comfortable,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    borderRadius: borderRadius.control,
  },
  homeActionFill: {
    backgroundColor: colors.primaryInk,
    borderColor: colors.primaryInk,
  },
  homeActionText: {
    color: colors.white,
  },
  identifyButtonText: {
    ...typography.bodyLarge,
    flex: 1,
    fontWeight: fontWeight.semibold,
  },
  // Result
  resultHeader: {
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  resultBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.success,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    gap: 4,
  },
  resultBadgeText: {
    fontSize: typography.label.fontSize,
    color: colors.white,
    fontWeight: fontWeight.semibold,
  },
  resultTitle: {
    ...typography.subhead,
    color: colors.text,
    marginBottom: spacing.md,
  },
  resultCard: {
    backgroundColor: colors.background,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  resultPlantIcon: {
    width: 64,
    height: 64,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultImage: {
    width: '100%',
    height: 200,
    backgroundColor: colors.background,
  },
  resultImageContainer: {
    position: 'relative',
    width: '100%',
    height: 200,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  // 检测结果标签
  detectionTagsCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detectionTagsTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors['text-secondary'],
    marginBottom: spacing.sm,
  },
  detectionTagsList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  detectionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
  },
  detectionTagDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  detectionTagName: {
    fontSize: fontSize.sm,
    color: colors.text,
  },
  detectionTagSeparator: {
    fontSize: fontSize.sm,
    color: colors['text-tertiary'],
  },
  detectionTagCount: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  resultInfo: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  plantName: {
    ...typography.title,
    fontWeight: fontWeight.bold,
    color: colors.text,
    flex: 1,
  },
  confidenceBadge: {
    backgroundColor: colors.success,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
  },
  confidenceText: {
    color: colors.white,
    fontSize: typography.label.fontSize,
    fontWeight: fontWeight.semibold,
  },
  resultButtons: {
    flexDirection: 'row',
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  retryButton: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.control,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  retryButtonText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.medium,
    color: colors['text-secondary'],
  },
  addButton: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.control,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  addButtonText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },

  // Section
  section: {
    marginBottom: spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.subhead,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewAllText: {
    color: colors.primaryInk,
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.medium,
    marginRight: 2,
  },

  // Quick Actions
  quickActionsContainer: {
    paddingRight: spacing.lg,
    // 上下留 2/10dp：卡片贴着横向 ScrollView 的裁剪边界时，底边线和阴影会被切掉
    paddingTop: 2,
    paddingBottom: 10,
    gap: spacing.sm,
  },
  quickActionCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    width: 130,
    marginRight: spacing.sm,
    ...shadows.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickActionIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  quickActionLabel: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: 2,
  },
  quickActionDesc: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
  quickActionArrow: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
  },

  // 天气与养护建议
  weatherCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xxl,
    borderWidth: 1,
    borderColor: palette.roseLine,
    padding: spacing.md,
    gap: spacing.md,
  },
  weatherHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  weatherBadge: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.md,
    backgroundColor: palette.roseMist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weatherTitle: {
    ...typography.subhead,
    color: colors.text,
    flex: 1,
  },
  weatherSummary: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  weatherLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  weatherLocation: {
    ...typography.label,
    color: palette.roseDeep,
    flexShrink: 1,
  },
  weatherMainInfo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.md,
    rowGap: spacing.xs,
    marginBottom: spacing.xs,
  },
  weatherTemp: {
    ...typography.display,
    fontVariant: ['tabular-nums'],
    color: palette.roseDeep,
  },
  weatherDetails: {
    flexShrink: 1,
    gap: spacing.xs,
  },
  weatherCondition: {
    ...typography.bodyLarge,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  weatherTempRange: {
    ...typography.label,
    color: colors['text-secondary'],
    fontVariant: ['tabular-nums'],
  },
  weatherMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  weatherMetricItem: {
    flexGrow: 1,
    flexBasis: 68,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  weatherMetricHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  weatherMetricValue: {
    ...typography.bodyLarge,
    fontWeight: fontWeight.semibold,
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  weatherMetricLabel: {
    ...typography.label,
    color: colors['text-secondary'],
    flexShrink: 1,
  },
  weatherTipSection: {
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  weatherTipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  weatherTipTitle: {
    ...typography.body,
    fontWeight: fontWeight.semibold,
    color: palette.roseDeep,
    flexShrink: 1,
  },
  weatherTipText: {
    ...typography.body,
    color: colors.text,
  },
  refreshButton: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    borderRadius: borderRadius.control,
    backgroundColor: palette.roseWash,
    justifyContent: 'center',
    alignItems: 'center',
  },
  weatherLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: palette.roseWash,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  weatherLoadingText: {
    ...typography.body,
    color: palette.roseDeep,
    flexShrink: 1,
  },
  weatherEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: touchTarget.minimum,
    backgroundColor: palette.roseWash,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  weatherEmptyText: {
    ...typography.body,
    color: palette.roseDeep,
    fontWeight: fontWeight.medium,
    flexShrink: 1,
  },
  weatherErrorCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    backgroundColor: palette.roseWash,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  weatherErrorTextBlock: {
    flexGrow: 1,
    flexBasis: 128,
    gap: spacing.xs,
  },
  weatherErrorTitle: {
    ...typography.body,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  weatherErrorText: {
    ...typography.body,
    color: colors['text-secondary'],
  },
  weatherErrorRetry: {
    minHeight: touchTarget.minimum,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.control,
    backgroundColor: colors.surface,
  },
  weatherErrorRetryText: {
    ...typography.body,
    fontWeight: fontWeight.semibold,
    color: colors.primaryInk,
  },

  // Recommend
  recommendScroll: {
    paddingRight: spacing.lg,
    paddingTop: 2,
    paddingBottom: 10,
    gap: spacing.sm,
  },
  recommendCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.sm,
    width: 180,
    marginRight: spacing.sm,
    ...shadows.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  recommendImage: {
    height: 100,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  recommendCardImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  recommendInfo: {
    paddingHorizontal: spacing.xs,
  },
  recommendName: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  recommendDesc: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  recommendTags: {
    flexDirection: 'row',
    gap: 4,
    flexWrap: 'wrap',
  },
  recommendTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  recommendTagText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  lastSection: {
    marginBottom: spacing.xxl,
  },
  // 页面最后一行：底部留白只由 scrollBottomPad 负责，别再叠一层段间距
  lastRow: {
    marginBottom: 0,
  },
});
