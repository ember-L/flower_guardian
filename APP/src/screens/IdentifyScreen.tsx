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
import { colors, spacing, borderRadius, fontSize, fontWeight, touchTarget, palette, alpha } from '../constants/theme';
import { diagnosisColor, identifyShortcuts, plantCategoryColors, weatherColors } from '../theme/domain';
import { recognizePlant, selectFromGallery, RecognitionResult } from '../services/recognitionService';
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
      console.log('[Pots] 设备加载失败，使用演示数据', error);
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
          console.log('[Weather] 加载缓存天气数据');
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
      console.log('[Recommend] 加载到植物数量:', data.items?.length || 0);
      console.log('[Recommend] 第一张图片URL:', data.items?.[0]?.image_url);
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
          console.log('[Weather] 缓存有效，跳过自动获取');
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
      console.log('GPS坐标:', latitude, longitude);

      const data = await getWeatherTips(latitude, longitude);
      setWeatherData(data.weather);
      setWeatherTip(data.tip);
      // 保存天气数据到缓存
      await AsyncStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({
        weather: data.weather,
        tip: data.tip,
        timestamp: Date.now()
      }));
      console.log('[Weather] 天气数据已缓存');
    } catch (err) {
      console.error('获取天气失败', err);
    } finally {
      setWeatherLoading(false);
    }
  };

  // 获取天气和AI小贴士
  const fetchWeatherTip = async () => {
    setWeatherLoading(true);
    try {
      // 使用 expo-location 获取GPS定位
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        console.log('[Weather] 定位权限被拒绝，使用默认位置');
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
            console.log('[Weather] 使用缓存位置:', latitude, longitude);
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

        console.log('GPS坐标:', latitude, longitude);
        fetchWeatherWithCoords(latitude, longitude);
      } catch (locationError: any) {
        // 定位失败，使用默认位置
        console.warn('[Weather] 定位失败，使用默认位置:', locationError?.message);
        fetchWeatherWithCoords(DEFAULT_LATITUDE, DEFAULT_LONGITUDE);
      }
    } catch (error) {
      console.error('获取天气失败', error);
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
        console.log('[Identify] 识别结果:', result);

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

        console.log('[Identify] bboxes:', bboxes.length, 'tags:', tags.length);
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

  const handleChoosePhoto = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    let uri: string | undefined;
    try {
      const selection = await selectFromGallery();
      if (!selection.canceled) uri = selection.assets?.[0]?.uri;
    } catch (error) {
      Alert.alert('无法从相册选图', getApiErrorMessage(error, '请检查相册权限后重试'));
    } finally {
      busyRef.current = false;
    }
    if (uri) await handleIdentify(uri);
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
    { id: 'diagnose', label: '病症诊断', icon: Icons.Stethoscope, color: identifyShortcuts.diagnose.color, gradient: [...identifyShortcuts.diagnose.gradient], desc: '植物看病', screen: 'Diagnosis' },
    { id: 'recommend', label: '新手推荐', icon: Icons.Sparkles, color: identifyShortcuts.recommend.color, gradient: [...identifyShortcuts.recommend.gradient], desc: '智能推荐', screen: 'Recommendation' },
    { id: 'reminder', label: '智能提醒', icon: Icons.Bell, color: identifyShortcuts.reminder.color, gradient: [...identifyShortcuts.reminder.gradient], desc: '浇水施肥', screen: 'Reminder' },
    { id: 'consult', label: 'AI问诊', icon: Icons.MessageCircle, color: identifyShortcuts.consult.color, gradient: [...identifyShortcuts.consult.gradient], desc: '在线问答', screen: 'ConsultationList' },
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
        {/* Hero Section - 渐变背景 */}
        <View style={styles.heroSection}>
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
            <Icons.Leaf size={40} color={alpha(palette.white, 0.15)} />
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
            <Icons.Sprout size={30} color={alpha(palette.white, 0.1)} />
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
        </View>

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
                <Text style={styles.addTitle}>
                  {isLoggedIn ? '还没有添加花盆' : '登录后添加花盆'}
                </Text>
                <Text style={styles.addDesc}>
                  {isLoggedIn
                    ? '扫花盆上的二维码即可认领，认领后这里会显示这盆花的实时数据'
                    : '登录账号后扫码认领花盆，才能看到花盆的实时数据'}
                </Text>
                <TouchableOpacity
                  style={styles.addPotButton}
                  activeOpacity={0.85}
                  onPress={handleAddPotPress}
                  accessibilityRole="button"
                  accessibilityLabel={isLoggedIn ? '扫码添加花盆' : '登录后添加花盆'}
                >
                  <Icons.Plus size={18} color={colors.white} />
                  <Text style={styles.addPotButtonText}>
                    {isLoggedIn ? '扫码添加花盆' : '登录后添加花盆'}
                  </Text>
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

          {/* 主识别区域卡片 */}






          {/* 今日小贴士 - 天气卡片 */}
          <View style={styles.section}>
            {weatherLoading ? (
              <View style={styles.weatherLoading}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.weatherLoadingText}>正在获取天气...</Text>
              </View>
            ) : weatherData ? (
              <View style={styles.weatherCard}>
                {/* 顶部渐变背景 */}
                <View style={styles.weatherGradient}>
                  <View style={styles.weatherMainInfo}>
                    <View style={styles.weatherLeft}>
                      <Text style={styles.weatherTemp}>{weatherData.temp}°</Text>
                      <Text style={styles.weatherTempRange}>
                        H:{weatherData.tempMax}° L:{weatherData.tempMin}°
                      </Text>
                    </View>
                    <View style={styles.weatherRight}>
                      <Text style={styles.weatherCondition}>{weatherData.condition}</Text>
                      <View style={styles.weatherLocationRow}>
                        <Icons.MapPin size={12} color={alpha(palette.white, 0.8)} />
                        <Text style={styles.weatherLocation}>{weatherData.location}</Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* 天气指标 */}
                <View style={styles.weatherMetrics}>
                  <View style={styles.weatherMetricItem}>
                    <Icons.Droplets size={18} color={weatherColors.water} />
                    <Text style={styles.weatherMetricValue}>{weatherData.humidity}%</Text>
                    <Text style={styles.weatherMetricLabel}>湿度</Text>
                  </View>
                  <View style={styles.weatherMetricDivider} />
                  <View style={styles.weatherMetricItem}>
                    <Icons.Wind size={18} color={weatherColors.wind} />
                    <Text style={styles.weatherMetricValue}>{weatherData.windSpeed}</Text>
                    <Text style={styles.weatherMetricLabel}>风速</Text>
                  </View>
                  <View style={styles.weatherMetricDivider} />
                  <View style={styles.weatherMetricItem}>
                    <Icons.Sun size={18} color={weatherColors.sun} />
                    <Text style={styles.weatherMetricValue}>UV {weatherData.uvIndex}</Text>
                    <Text style={styles.weatherMetricLabel}>紫外线</Text>
                  </View>
                </View>

                {/* AI小贴士 */}
                <View style={styles.weatherTipSection}>
                  <View style={styles.weatherTipHeader}>
                    <Icons.Lightbulb size={16} color={colors.primary} />
                    <Text style={styles.weatherTipTitle}>今日养护建议</Text>
                  </View>
                  <Text style={styles.weatherTipText}>{weatherTip}</Text>
                  <TouchableOpacity
                    style={styles.refreshButton}
                    onPress={fetchWeatherTip}
                    disabled={weatherLoading}
                  >
                    {weatherLoading ? (
                      <ActivityIndicator size="small" color={colors.white} />
                    ) : (
                      <Icons.RefreshCw size={16} color={colors.white} />
                    )}
                  </TouchableOpacity>
                </View>

              </View>
            ) : (
              <TouchableOpacity style={styles.weatherEmpty} onPress={fetchWeatherTip}>
                <Icons.Lightbulb size={24} color={colors.primary} />
                <Text style={styles.weatherEmptyText}>点击获取今日小贴士</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* 今日推荐植物 - 横向滚动 */}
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
                const colorMap: Record<string, string> = plantCategoryColors;
                const plantColor = colorMap[plant.category || '室内'] || palette.categoryIndoor;
                return (
                <TouchableOpacity
                  key={plant.id || index}
                  style={styles.recommendCard}
                  activeOpacity={0.8}
                  onPress={() => handleRecommendPlant(plant)}
                >
                  <View style={[styles.recommendImage, { backgroundColor: plantColor + '20' }]}>
                    {(() => {
                      const fullImageUrl = getFullImageUrl(plant.image_url);
                      const showImage = fullImageUrl && !recommendImageErrors[plant.id];
                      console.log('[Image] 判断结果:', plant.name, 'showImage=', showImage, 'url=', fullImageUrl);
                      return showImage ? (
                        <RNImage
                          source={{ uri: fullImageUrl }}
                          style={styles.recommendCardImage}
                          onError={() => {
                            console.log('[Image] 加载失败:', fullImageUrl);
                            setRecommendImageErrors(prev => ({ ...prev, [plant.id]: true }));
                          }}
                          onLoad={() => console.log('[Image] 加载成功:', fullImageUrl)}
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
                      <View style={[styles.recommendTag, { backgroundColor: plantColor + '15' }]}>
                        <Text style={[styles.recommendTagText, { color: plantColor }]}>{plant.category || '室内'}</Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              )})}
            </ScrollView>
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
                  <View style={styles.identifyHeading}>
                    <View style={styles.identifyBadge}>
                      <Icons.Camera size={13} color={colors.primaryDark} />
                      <Text style={styles.identifyBadgeText}>AI 智能识别</Text>
                    </View>
                    <Text style={styles.identifyTitle} accessibilityRole="header">拍照识别植物</Text>
                  </View>
                  <View style={styles.identifyFlower}>
                    <Icons.Flower2 size={26} color={colors.primary} />
                  </View>
                </View>
                <Text style={styles.identifyDesc}>拍一张照片，看看它是什么、该怎么养</Text>

                {isLoading ? (
                  <View style={styles.loadingContainer}>
                    <View style={styles.loadingCircle}>
                      <ActivityIndicator size="large" color={colors.primary} />
                    </View>
                    <Text style={styles.loadingText}>AI 正在识别中...</Text>
                    <Text style={styles.loadingSubtext}>请稍候，正在分析植物特征</Text>
                  </View>
                ) : (
                  <>
                    <TouchableOpacity
                      onPress={() => { if (!busyRef.current) setCameraOpen(true); }}
                      accessibilityRole="button"
                      accessibilityLabel="拍照识别"
                      activeOpacity={0.85}
                      style={styles.mainButton}
                    >
                      <LinearGradient
                        colors={[colors.primary, colors.primaryDark]}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.mainButtonContent}
                      >
                        <Icons.Camera size={20} color={colors.white} />
                        <Text style={styles.mainButtonText}>拍照识别</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleChoosePhoto}
                      accessibilityRole="button"
                      accessibilityLabel="从相册选择照片"
                      activeOpacity={0.75}
                      style={styles.galleryButton}
                    >
                      <Text style={styles.galleryButtonText}>也可以从相册里选一张</Text>
                    </TouchableOpacity>
                  </>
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
                    <View style={[styles.quickActionIcon, { backgroundColor: action.color }]}>
                      <Icon size={22} color={colors.white} />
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
    backgroundColor: colors.primary,
    paddingTop: spacing.xl * 2,
    paddingBottom: spacing.xl ,
    paddingHorizontal: spacing.lg,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    overflow: 'hidden',
    position: 'relative',
  },
  decorCircle1: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: alpha(palette.white, 0.05),
    top: -50,
    right: -50,
  },
  decorCircle2: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: alpha(palette.white, 0.08),
    bottom: 20,
    left: -30,
  },
  decorCircle3: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: alpha(palette.white, 0.06),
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
    borderWidth: 2,
    borderColor: alpha(palette.white, 0.3),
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
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.white,
    letterSpacing: 1,
  },
  heroSubtitle: {
    fontSize: 14,
    color: alpha(palette.white, 0.85),
    marginTop: 2,
  },
  heroDesc: {
    fontSize: 14,
    color: alpha(palette.white, 0.8),
    lineHeight: 21,
    marginTop: spacing.sm,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: spacing.lg,
    backgroundColor: alpha(palette.white, 0.12),
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: alpha(palette.white, 0.15),
  },
  statItem: {
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.white,
  },
  statLabel: {
    fontSize: 12,
    color: alpha(palette.white, 0.75),
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    backgroundColor: alpha(palette.white, 0.2),
  },

  // Main Content
  mainContent: {
    paddingHorizontal: spacing.lg,
    marginTop: -spacing.xl * 2.5,
  },
  // 花盆卡片区：标题、盆数和添加入口都收进卡片里，卡片上方不再单独占一行
  potSection: {
    // 花盆形象会高出卡片上沿约 80px，这里只留一点呼吸位，避免和 hero 之间出现大片空白
    marginTop: spacing.xl * 2.5 + 24,
    marginBottom: spacing.lg,
  },
  // 未登录或还没认领花盆：不渲染花盆，改成一块添加入口
  addCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  addTitle: {
    marginTop: spacing.md,
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  addDesc: {
    marginTop: spacing.sm,
    fontSize: fontSize.sm,
    lineHeight: 19,
    color: colors['text-secondary'],
    textAlign: 'center',
  },
  addPotButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
  },
  addPotButtonText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.white,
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
    fontWeight: '600',
    color: colors['text-secondary'],
  },
  potJumpChipTextActive: {
    color: colors.white,
  },
  identifyCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 8,
    borderWidth: 1,
    borderColor: alpha(palette.brandPinkShadow, 0.08),
  },
  identifyHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  identifyHeading: { flex: 1 },
  identifyBadge: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    backgroundColor: colors.shadow,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    gap: spacing.xs,
  },
  identifyBadgeText: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    color: colors.primaryDark,
    fontWeight: fontWeight.semibold,
  },
  identifyFlower: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.md,
    backgroundColor: colors.shadow,
  },
  identifyTitle: {
    marginTop: spacing.sm,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  identifyDesc: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
    fontSize: fontSize.md,
    color: colors['text-secondary'],
  },
  loadingContainer: {
    alignItems: 'center',
  },
  loadingCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.primary + '10',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.primary + '30',
  },
  loadingText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
    marginTop: spacing.lg,
  },
  loadingSubtext: {
    fontSize: 14,
    color: colors['text-tertiary'],
    marginTop: spacing.xs,
  },
  mainButton: {
    borderRadius: borderRadius.full,
    overflow: 'hidden',
  },
  mainButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.large,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  mainButtonText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
  galleryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: touchTarget.minimum,
    paddingVertical: spacing.xs,
  },
  galleryButtonText: {
    textAlign: 'center',
    fontSize: fontSize.sm,
    color: colors['text-secondary'],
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
    borderRadius: 20,
    gap: 4,
  },
  resultBadgeText: {
    fontSize: 12,
    color: colors.white,
    fontWeight: '600',
  },
  resultTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.md,
  },
  resultCard: {
    backgroundColor: colors.background,
    borderRadius: 16,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  resultPlantIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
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
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    flex: 1,
  },
  confidenceBadge: {
    backgroundColor: colors.success,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 12,
  },
  confidenceText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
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
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors['text-secondary'],
  },
  addButton: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  addButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.white,
  },

  // Section
  section: {
    marginBottom: spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.md,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  viewAllText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '500',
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
    borderRadius: 20,
    padding: spacing.md,
    width: 130,
    marginRight: spacing.sm,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickActionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  quickActionLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 2,
  },
  quickActionDesc: {
    fontSize: 12,
    color: colors['text-tertiary'],
  },
  quickActionArrow: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
  },

  // Tips
  tipsContainer: {
    gap: spacing.sm,
  },
  tipCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.md,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 1,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tipIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipContent: {
    flex: 1,
  },
  tipTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 2,
  },
  tipText: {
    fontSize: 13,
    color: colors['text-secondary'],
    lineHeight: 19,
  },

  // Weather Card - Modern Design
  weatherLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.roseMist,
    borderRadius: 20,
    padding: spacing.xl,
    gap: spacing.sm,
  },
  weatherLoadingText: {
    fontSize: 14,
    color: colors.primary,
  },
  weatherCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 6,
  },
  weatherGradient: {
    backgroundColor: colors.primary,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl + spacing.md,
  },
  weatherMainInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  weatherLeft: {
    marginRight: spacing.lg,
  },
  weatherTemp: {
    fontSize: 52,
    fontWeight: '200',
    color: colors.white,
    lineHeight: 56,
  },
  weatherTempRange: {
    fontSize: 12,
    color: alpha(palette.white, 0.8),
    marginTop: 4,
  },
  weatherRight: {
    flex: 1,
    paddingTop: spacing.sm,
  },
  weatherCondition: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.white,
    marginBottom: 6,
  },
  weatherLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  weatherLocation: {
    fontSize: 13,
    color: alpha(palette.white, 0.8),
  },
  weatherMetrics: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    marginHorizontal: spacing.lg,
    marginTop: -spacing.xl,
    borderRadius: 16,
    padding: spacing.md,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  weatherMetricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  weatherMetricValue: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  weatherMetricLabel: {
    fontSize: 11,
    color: colors['text-tertiary'],
    marginTop: 2,
  },
  weatherMetricDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginHorizontal: spacing.xs,
  },
  weatherTipSection: {
    backgroundColor: palette.roseMist,
    padding: spacing.lg,
    position: 'relative',
  },
  weatherTipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  weatherTipTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  weatherTipText: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 22,
    paddingRight: spacing.xl,
  },
  refreshButton: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  weatherEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.roseMist,
    borderRadius: 20,
    padding: spacing.xl,
    borderWidth: 2,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    gap: spacing.sm,
  },
  weatherEmptyText: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '500',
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
    borderRadius: 20,
    padding: spacing.sm,
    width: 180,
    marginRight: spacing.sm,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  recommendImage: {
    height: 100,
    borderRadius: 16,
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
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  recommendDesc: {
    fontSize: 12,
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
    borderRadius: 8,
  },
  recommendTagText: {
    fontSize: 10,
    fontWeight: '600',
  },
  lastSection: {
    marginBottom: spacing.xxl,
  },
  // 页面最后一行：底部留白只由 scrollBottomPad 负责，别再叠一层段间距
  lastRow: {
    marginBottom: 0,
  },
});
