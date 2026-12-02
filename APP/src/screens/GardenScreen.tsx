// 花园屏幕 - 连接后端 API
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Text,
  TextInput,
  Modal,
  Alert,
  RefreshControl,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Icons } from '../components/Icon';
import { colors, spacing } from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import { UserPlant, getMyPlants, addToMyGarden, deleteMyPlant, updateUserPlant, uploadPotCover, GardenStats, CalendarData, getGardenStats, getCareCalendar, getCareRecords, addCareRecord, CareRecord } from '../services/plantService';
import { unbindDevice, getDevices } from '../services/deviceService';
import { takePhoto, selectFromGallery } from '../services/recognitionService';
import { API_BASE_URL } from '../services/config';
import { DeviceQrModal } from '../components/DeviceQrModal';
import { PotArt } from '../components/PotArt';
import { STYLE_KINDS, STYLE_LABELS, normalizeStyle, kindFor, PlantStyle } from '../utils/potStyle';
import { getApiErrorMessage, safeDaysSince, safeFormatDate, safeText } from '../utils/resilience';

interface GardenScreenProps extends Partial<NavigationProps> {}

const environmentLabels: Record<string, string> = {
  'south-balcony': '南阳台',
  'north-bedroom': '北卧室',
  'living-room': '客厅',
  'office': '办公室',
  'other': '其他位置',
};

// 后端返回的是 /static/pots/xxx 这种相对路径，展示前要拼上 API 根地址
const getFullImageUrl = (url?: string | null): string | undefined => {
  const trimmed = (url || '').trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return API_BASE_URL + trimmed;
};

export function GardenScreen({ onNavigate, currentTab, onTabChange, isLoggedIn, onRequireLogin, onLogout }: GardenScreenProps) {
  const [plants, setPlants] = useState<UserPlant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [plantCareRecords, setPlantCareRecords] = useState<Record<number, CareRecord[]>>({});
  const [editingPlant, setEditingPlant] = useState<UserPlant | null>(null);
  const [qrPlant, setQrPlant] = useState<UserPlant | null>(null);
  // 花盆样式存在设备表上，这里缓存一份 device_code → plant_style
  const [deviceStyles, setDeviceStyles] = useState<Record<string, string>>({});
  // 设备在线状态单独记一份，卡片顶部要展示「在线 / 离线」，不参与样式推断
  const [deviceOnline, setDeviceOnline] = useState<Record<string, boolean | undefined>>({});
  const [editStyle, setEditStyle] = useState<PlantStyle | null>(null);
  const [editImageUrl, setEditImageUrl] = useState<string | null>(null);
  const [editInitialImageUrl, setEditInitialImageUrl] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [newPlantName, setNewPlantName] = useState('');
  const [newPlantNickname, setNewPlantNickname] = useState('');
  const [newPlantLocation, setNewPlantLocation] = useState('other');
  const [stats, setStats] = useState<GardenStats | null>(null);
  const [calendarData, setCalendarData] = useState<CalendarData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const setBusy = (value: boolean) => { busyRef.current = value; setIsSubmitting(value); };

  useEffect(() => {
    if (!isLoggedIn) {
      setLoading(false);
      return;
    }
    loadPlants();
    loadStats();
  }, [isLoggedIn]);

  const loadStats = async () => {
    try {
      const [statsData, calendar] = await Promise.all([
        getGardenStats(),
        getCareCalendar()
      ]);
      setStats(statsData);
      setCalendarData(calendar);
    } catch (error) {
      console.error('[Garden] Failed to load stats:', error);
    }
  };

  const loadPlants = async () => {
    if (!isLoggedIn) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getMyPlants();
      setPlants(data);

      // 花盆外观样式与在线状态都不在 UserPlant 上，单独取一次设备列表；失败就回落到按名字推断
      try {
        const devices = await getDevices();
        const styles: Record<string, string> = {};
        const online: Record<string, boolean | undefined> = {};
        devices.forEach(d => {
          if (d.plant_style) styles[d.code] = d.plant_style;
          online[d.code] = typeof d.online === 'boolean' ? d.online : undefined;
        });
        setDeviceStyles(styles);
        setDeviceOnline(online);
      } catch {
        setDeviceStyles({});
        setDeviceOnline({});
      }

      // 加载每个植物的养护记录
      const records: Record<number, CareRecord[]> = {};
      await Promise.all(data.map(async (plant) => {
        try {
          const careRecords = await getCareRecords(plant.id);
          records[plant.id] = careRecords;
        } catch {
          records[plant.id] = [];
        }
      }));
      setPlantCareRecords(records);
      setLoadError(null);
    } catch (error: any) {
      console.error('[Garden] Failed to load plants:', error?.response?.data || error?.message || error);
      setLoadError(getApiErrorMessage(error, '无法加载花园，请检查网络后重试'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadPlants();
  };

  const filteredPlants = selectedLocation
    ? plants.filter(p => p.location === selectedLocation)
    : plants;

  const locationStats = plants.reduce((acc, plant) => {
    const loc = plant.location || 'other';
    acc[loc] = (acc[loc] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const uniqueLocations = Array.from(new Set(plants.map(p => p.location || 'other')));

  const handleWaterPlant = async (plantId: number) => {
    if (!isLoggedIn) {
      Alert.alert('提示', '请先登录');
      return;
    }
    if (busyRef.current) return;
    setBusy(true);
    try {
      await addCareRecord(plantId, { care_type: 'watering', notes: '快速浇水' });

      // 更新本地养护记录
      const newRecord = await getCareRecords(plantId);
      setPlantCareRecords(prev => ({ ...prev, [plantId]: newRecord }));

      // 刷新统计数据
      loadStats();

      Alert.alert('浇水成功', '已记录浇水时间');
    } catch (error) {
      Alert.alert('浇水失败', getApiErrorMessage(error, '未能记录浇水，请稍后重试'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePlant = (plant: UserPlant) => {
    const deviceCode = plant.device_code || '';
    Alert.alert(
      '删除植物',
      deviceCode
        ? '删除后这盆植物的记录会移除，同时解绑花盆设备；历史传感器读数保留。'
        : '删除后这盆植物的记录会移除。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            // 先解绑再删植物：解绑失败就保留植物，避免设备仍绑定在已删除的植物上
            if (deviceCode) {
              try {
                await unbindDevice(deviceCode);
              } catch (error) {
                Alert.alert('解绑失败', '花盆解绑失败，植物未删除，请稍后重试');
                return;
              }
            }
            // 解绑成功后立即清掉本地关联，避免随后删除失败留下 stale device_code
            if (deviceCode) {
              setPlants(prev =>
                prev.map(item => (item.id === plant.id ? { ...item, device_code: null } : item))
              );
            }
            try {
              await deleteMyPlant(plant.id);
            } catch (error) {
              Alert.alert(
                '删除失败',
                deviceCode
                  ? '花盆已解绑，但植物删除失败，可重试删除'
                  : getApiErrorMessage(error, '无法删除植物')
              );
              loadPlants();
              return;
            }
            setPlants(prev => prev.filter(item => item.id !== plant.id));
            setQrPlant(prev => (prev && prev.id === plant.id ? null : prev));
            loadStats();
          },
        },
      ]
    );
  };

  const handleEditPlant = (plant: UserPlant) => {
    setEditingPlant(plant);
    setNewPlantName(plant.plant_name || '');
    setNewPlantNickname(plant.nickname || '');
    setNewPlantLocation(plant.location || 'other');
    const known = plant.device_code ? normalizeStyle(deviceStyles[plant.device_code]) : null;
    setEditStyle(known || kindFor(plant.plant_name || '', 0));
    setEditImageUrl(plant.image_url || null);
    setEditInitialImageUrl(plant.image_url || null);
    setShowEditModal(true);
  };

  // 拍照 / 相册上传花盆封面：接口只存文件回 URL，点保存才写库
  const handlePickCover = async (source: 'camera' | 'gallery') => {
    if (!editingPlant) return;
    if (coverBusy) return;
    setCoverBusy(true);
    try {
      const result = source === 'camera' ? await takePhoto() : await selectFromGallery();
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      // 相册里可能是 png / webp / heic，扩展名要和真实内容一致，否则静态服务会按错的 MIME 返回
      const uri = result.assets[0].uri;
      const rawExt = (uri.split('?')[0].split('.').pop() || '').toLowerCase();
      const ext = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(rawExt) ? rawExt : 'jpg';
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'heic' ? 'image/heic' : 'image/jpeg';
      const uploaded = await uploadPotCover(editingPlant.id, {
        uri,
        type: mime,
        name: 'pot-cover.' + ext,
      });
      setEditImageUrl(uploaded.photo_url);
    } catch (error) {
      Alert.alert('上传失败', getApiErrorMessage(error, '照片上传失败，请稍后重试'));
    } finally {
      setCoverBusy(false);
    }
  };

  // 换网络/连不上时跳到配网向导（PotSetup 带 code 会走到「重新配网」分支）
  const handleReprovision = () => {
    const code = editingPlant?.device_code;
    if (!code) return;
    setShowEditModal(false);
    onNavigate?.('PotSetup', { code });
  };

  const handleSaveEdit = async () => {
    if (busyRef.current) return;
    if (!editingPlant || !newPlantName.trim()) {
      Alert.alert('请输入植物名称');
      return;
    }
    const nextName = safeText(newPlantName, 60);
    const nextNickname = safeText(newPlantNickname, 60) || nextName;
    const deviceCode = editingPlant.device_code || null;
    const nextImageUrl = editImageUrl || null;
    setBusy(true);
    try {
      // plant_style 由后端转写到设备表，所以只在有设备时提交
      const payload: {
        plant_name: string;
        nickname: string;
        location: string;
        plant_style?: PlantStyle;
        image_url?: string;
      } = {
        plant_name: nextName,
        nickname: nextNickname,
        location: newPlantLocation,
      };
      if (deviceCode && editStyle) payload.plant_style = editStyle;
      if (nextImageUrl !== editInitialImageUrl) payload.image_url = nextImageUrl || '';

      await updateUserPlant(editingPlant.id, payload);
      setPlants(prev => prev.map(p => {
        if (p.id === editingPlant.id) {
          return {
            ...p,
            plant_name: nextName,
            nickname: nextNickname,
            location: newPlantLocation,
            image_url: nextImageUrl || undefined,
          };
        }
        return p;
      }));
      if (deviceCode && editStyle) {
        setDeviceStyles(prev => ({ ...prev, [deviceCode]: editStyle }));
      }
      setShowEditModal(false);
      setEditingPlant(null);
      setNewPlantName('');
      setNewPlantNickname('');
      setNewPlantLocation('other');
      setEditStyle(null);
      setEditImageUrl(null);
      setEditInitialImageUrl(null);
    } catch (error) {
      Alert.alert('失败', getApiErrorMessage(error, '无法更新植物信息'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddPlant = async () => {
    if (busyRef.current) return;
    if (!isLoggedIn) {
      if (onRequireLogin) {
        onRequireLogin();
      }
      return;
    }
    if (!newPlantName.trim()) {
      Alert.alert('请输入植物名称');
      return;
    }
    setBusy(true);
    try {
      const newPlant = await addToMyGarden({
        plant_name: safeText(newPlantName, 60),
        nickname: safeText(newPlantNickname, 60) || safeText(newPlantName, 60),
        location: newPlantLocation,
      });
      setPlants([...plants, newPlant]);
      setShowAddModal(false);
      setNewPlantName('');
      setNewPlantNickname('');
      setNewPlantLocation('other');
    } catch (error) {
      Alert.alert('失败', getApiErrorMessage(error, '无法添加植物'));
    } finally {
      setBusy(false);
    }
  };

  // 卡片上的花盆外观：设备表里有就用它，没有就按植物名推断
  const styleForPlant = (plant: UserPlant): PlantStyle => {
    const known = plant.device_code ? normalizeStyle(deviceStyles[plant.device_code]) : null;
    return known || kindFor(plant.plant_name || '', 0);
  };

  const handlePlantPress = (plant: UserPlant) => {
    if (onNavigate) {
      onNavigate('PlantDetail', { plantId: plant.id });
    }
  };

  const handleAddPlantPress = () => {
    if (!isLoggedIn) {
      Alert.alert(
        '提示',
        '登录后可使用花园功能',
        [
          { text: '取消', style: 'cancel' },
          { text: '去登录', onPress: () => onRequireLogin && onRequireLogin() },
        ]
      );
      return;
    }
    Alert.alert('添加花盆', '推荐扫码，自动识别花盆并配网', [
      { text: '扫码添加花盆', onPress: () => onNavigate?.('PotScan') },
      { text: '手动添加植物', onPress: () => setShowAddModal(true) },
      { text: '取消', style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.headerGradient}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.headerTitle}>
              <Icons.Flower2 size={24} color="#fff" />
              <Text style={styles.headerTitleText}>我的花园</Text>
            </View>
            <TouchableOpacity onPress={handleAddPlantPress} style={styles.addButton}
              accessibilityRole="button"
              accessibilityLabel="添加花盆">
              <Icons.Plus size={16} color={colors.primary} />
              <Text style={styles.addButtonText}>添加花盆</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.headerSubtitle}>
            {plants.length > 0 ? `已养护 ${plants.length} 株植物` : '快来添加你的第一株植物吧'}
          </Text>
        </View>

        {plants.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.locationFilter}>
            <TouchableOpacity
              onPress={() => setSelectedLocation(null)}
              style={[styles.filterChip, !selectedLocation && styles.filterChipActive]}
            >
              <Text style={[styles.filterChipText, !selectedLocation && styles.filterChipTextActive]}>
                全部
              </Text>
            </TouchableOpacity>
            {uniqueLocations.map(loc => (
              <TouchableOpacity
                key={loc}
                onPress={() => setSelectedLocation(loc)}
                style={[styles.filterChip, selectedLocation === loc && styles.filterChipActive]}
              >
                <Text style={[styles.filterChipText, selectedLocation === loc && styles.filterChipTextActive]}>
                  {environmentLabels[loc] || loc} ({locationStats[loc] || 0})
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      {/* 统计卡片 */}
      {isLoggedIn && stats && (
        <View style={styles.statsContainer}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{stats.total_plants}</Text>
            <Text style={styles.statLabel}>植物总数</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{stats.this_month_cares}</Text>
            <Text style={styles.statLabel}>本月养护</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: colors.success }]}>
              {stats.health_distribution.good}
            </Text>
            <Text style={styles.statLabel}>健康</Text>
          </View>
        </View>
      )}

      {/* 日历条 */}
      {isLoggedIn && calendarData && calendarData.days && Object.keys(calendarData.days).length > 0 && (
        <View style={styles.calendarContainer}>
          <Text style={styles.calendarTitle}>养护日历</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {Object.entries(calendarData.days).map(([day, records]) => (
              <TouchableOpacity key={day} style={styles.calendarDay}>
                <Text style={styles.calendarDayText}>{day}</Text>
                <View style={styles.calendarDot} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {!isLoggedIn ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Icons.Flower2 size={40} color={colors['text-tertiary']} />
            </View>
            <Text style={styles.emptyTitle}>登录后使用</Text>
            <Text style={styles.emptySubtitle}>登录后可管理你的花园</Text>
            <TouchableOpacity onPress={() => onRequireLogin && onRequireLogin()} style={styles.emptyAddButton}
              accessibilityRole="button"
              accessibilityLabel="立即登录">
              <Icons.User size={18} color="#fff" />
              <Text style={styles.emptyAddButtonText}>立即登录</Text>
            </TouchableOpacity>
          </View>
        ) : loading ? (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>加载中...</Text>
          </View>
        ) : loadError ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Icons.RefreshCw size={40} color={colors['text-tertiary']} />
            </View>
            <Text style={styles.emptyTitle}>花园加载失败</Text>
            <Text style={styles.emptySubtitle}>{loadError}</Text>
            <TouchableOpacity
              onPress={onRefresh}
              style={styles.emptyAddButton}
              accessibilityRole="button"
              accessibilityLabel="重新加载花园"
            >
              <Icons.RefreshCw size={18} color="#fff" />
              <Text style={styles.emptyAddButtonText}>重新加载</Text>
            </TouchableOpacity>
          </View>
        ) : filteredPlants.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Icons.Flower2 size={40} color={colors['text-tertiary']} />
            </View>
            <Text style={styles.emptyTitle}>花园空空如也</Text>
            <Text style={styles.emptySubtitle}>添加你的第一株植物，开始养护之旅</Text>
            <TouchableOpacity onPress={handleAddPlantPress} style={styles.emptyAddButton}
              accessibilityRole="button"
              accessibilityLabel="添加花盆">
              <Icons.Plus size={18} color="#fff" />
              <Text style={styles.emptyAddButtonText}>添加花盆</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredPlants.map((plant: UserPlant) => {
            const photo = getFullImageUrl(plant.image_url);
            const careRecords = plantCareRecords[plant.id] || [];
            const lastWatering = careRecords.find(r => r.care_type === 'watering');
            const wateringCount = careRecords.filter(r => r.care_type === 'watering').length;
            const wateredDays = lastWatering ? safeDaysSince(lastWatering.created_at) : null;
            const waterLabel = !lastWatering || wateredDays === null
              ? '浇水'
              : wateredDays === 0
                ? '今天已浇'
                : wateredDays === 1
                  ? '昨天浇过'
                  : wateredDays + ' 天前浇过';
            const online = plant.device_code ? deviceOnline[plant.device_code] : undefined;
            // 设备在线状态可能取不到（接口失败或设备从未上报），取不到时不要谎报「状态良好」
            const stateText = !plant.device_code
              ? '未连接设备'
              : online === false
                ? '设备离线'
                : wateredDays !== null && wateredDays >= 7
                  ? '该浇水了'
                  : online === true
                    ? '状态良好'
                    : '状态未知';
            const stateColor = stateText === '该浇水了'
              ? colors.warning
              : stateText === '状态良好'
                ? colors.success
                : stateText === '设备离线'
                  ? colors.error
                  : colors['text-tertiary'];
            return (
              <TouchableOpacity key={plant.id} onPress={() => handlePlantPress(plant)} activeOpacity={0.9} style={styles.plantCardWrap}>
                <View style={styles.plantCard}>
                  <View style={styles.plantHero}>
                    {photo ? (
                      <Image source={{ uri: photo }} style={styles.plantPhoto} resizeMode={'cover'} />
                    ) : (
                      <LinearGradient
                        colors={['#FFF4F7', '#FBE6EC']}
                        start={{ x: 0.1, y: 0 }}
                        end={{ x: 0.9, y: 1 }}
                        style={styles.heroPlain}
                      >
                        <View style={styles.heroArt}>
                          <PotArt kind={styleForPlant(plant)} width={126} />
                        </View>
                      </LinearGradient>
                    )}
                    {photo ? (
                      <LinearGradient
                        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)']}
                        style={styles.heroScrim}
                      />
                    ) : null}
                    <View style={styles.heroTop}>
                      <View style={[styles.heroChip, photo ? styles.heroChipOnPhoto : null]}>
                        <Text
                          style={[styles.heroChipText, photo ? styles.heroChipTextOnPhoto : null]}
                          numberOfLines={1}
                        >
                          {environmentLabels[plant.location || 'other'] || '其他位置'}
                        </Text>
                      </View>
                      <View style={[styles.heroChip, photo ? styles.heroChipOnPhoto : null]}>
                        <View style={[styles.heroDot, { backgroundColor: stateColor }]} />
                        <Text
                          style={[styles.heroChipText, photo ? styles.heroChipTextOnPhoto : null]}
                          numberOfLines={1}
                        >
                          {stateText}
                        </Text>
                      </View>
                      <View style={styles.heroSpacer} />
                      {plant.device_code ? (
                        <TouchableOpacity
                          onPress={(event) => { event.stopPropagation(); setQrPlant(plant); }}
                          style={[styles.heroQr, photo ? styles.heroQrOnPhoto : null]}
                          hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                          accessibilityRole={'button'}
                          accessibilityLabel={'查看花盆二维码'}
                        >
                          <Text style={[styles.heroQrText, photo ? styles.heroQrTextOnPhoto : null]}>二维码</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        onPress={(event) => { event.stopPropagation(); handleDeletePlant(plant); }}
                        style={styles.heroDelete}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityRole={'button'}
                        accessibilityLabel={'删除植物'}
                      >
                        <Icons.X size={15} color={'#fff'} />
                      </TouchableOpacity>
                    </View>
                    <View style={[styles.heroText, photo ? null : styles.heroTextPlain]}>
                      <Text
                        style={[styles.heroNickname, photo ? styles.heroNicknameOnPhoto : null]}
                        numberOfLines={1}
                      >
                        {safeText(plant.nickname || plant.plant_name, 40)}
                      </Text>
                      <Text
                        style={[styles.heroPlantName, photo ? styles.heroPlantNameOnPhoto : null]}
                        numberOfLines={1}
                      >
                        {safeText(plant.plant_name, 60)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.plantInfo}>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoHint} numberOfLines={1}>
                        {wateringCount > 0 ? '已记录 ' + wateringCount + ' 次浇水' : '还没有浇水记录'}
                      </Text>
                      <Text style={styles.infoDate}>
                        {safeFormatDate(plant.created_at, { year: 'numeric', month: '2-digit' }) + ' 入盆'}
                      </Text>
                    </View>
                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        onPress={() => handleWaterPlant(plant.id)}
                        style={[styles.actionBtn, styles.actionBtnWater]}
                        accessibilityRole={'button'}
                        accessibilityLabel={'快速浇水'}
                      >
                        <Icons.Droplets size={16} color={colors.info} />
                        <Text style={[styles.actionBtnText, { color: colors.info }]}>{waterLabel}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleEditPlant(plant)}
                        style={[styles.actionBtn, styles.actionBtnEdit]}
                        accessibilityRole={'button'}
                        accessibilityLabel={'编辑花盆'}
                      >
                        <Icons.Edit2 size={16} color={colors['text-secondary']} />
                        <Text style={[styles.actionBtnText, { color: colors['text-secondary'] }]}>编辑</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <Modal visible={showAddModal} animationType="slide" transparent onRequestClose={() => setShowAddModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>添加新植物</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}
                accessibilityRole="button"
                accessibilityLabel="关闭">
                <Icons.X size={24} color={colors['text-tertiary']} />
              </TouchableOpacity>
            </View>
            <Text style={styles.inputLabel}>植物名称</Text>
            <TextInput
              value={newPlantName}
              onChangeText={setNewPlantName}
              placeholder="例如：绿萝、吊兰"
              style={styles.input}
              placeholderTextColor={colors['text-tertiary']}
              maxLength={60}
              accessibilityLabel="植物名称"
            />
            <Text style={styles.inputLabel}>昵称（选填）</Text>
            <TextInput
              value={newPlantNickname}
              onChangeText={setNewPlantNickname}
              placeholder="例如：小绿、花花"
              style={styles.input}
              placeholderTextColor={colors['text-tertiary']}
              maxLength={60}
              accessibilityLabel="植物昵称"
            />
            <Text style={styles.inputLabel}>位置</Text>
            <View style={styles.locationChips}>
              {Object.entries(environmentLabels).map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  onPress={() => setNewPlantLocation(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: newPlantLocation === key }}
                  accessibilityLabel={'摆放位置 ' + label}
                  style={[styles.locationChip, newPlantLocation === key && styles.locationChipActive]}
                >
                  <Text style={[styles.locationChipText, newPlantLocation === key && styles.locationChipTextActive]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity onPress={handleAddPlant} style={styles.submitButton}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityLabel="添加到花园"
              accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
            >
              <Text style={styles.submitButtonText}>添加到花园</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showEditModal} animationType="slide" transparent onRequestClose={() => setShowEditModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.modalScroll]}>
            <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>编辑植物</Text>
              <TouchableOpacity onPress={() => setShowEditModal(false)}
                accessibilityRole="button"
                accessibilityLabel="关闭">
                <Icons.X size={24} color={colors['text-tertiary']} />
              </TouchableOpacity>
            </View>
            <Text style={styles.inputLabel}>植物名称</Text>
            <TextInput
              value={newPlantName}
              onChangeText={setNewPlantName}
              placeholder="例如：绿萝、吊兰"
              style={styles.input}
              placeholderTextColor={colors['text-tertiary']}
              maxLength={60}
              accessibilityLabel="植物名称"
            />
            <Text style={styles.inputLabel}>昵称（选填）</Text>
            <TextInput
              value={newPlantNickname}
              onChangeText={setNewPlantNickname}
              placeholder="例如：小绿、花花"
              style={styles.input}
              placeholderTextColor={colors['text-tertiary']}
              maxLength={60}
              accessibilityLabel="植物昵称"
            />
            <Text style={styles.inputLabel}>位置</Text>
            <View style={styles.locationChips}>
              {Object.entries(environmentLabels).map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  onPress={() => setNewPlantLocation(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: newPlantLocation === key }}
                  accessibilityLabel={'摆放位置 ' + label}
                  style={[styles.locationChip, newPlantLocation === key && styles.locationChipActive]}
                >
                  <Text style={[styles.locationChipText, newPlantLocation === key && styles.locationChipTextActive]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>花盆照片</Text>
            <View style={styles.coverRow}>
              <View style={styles.coverPreview}>
                {getFullImageUrl(editImageUrl) ? (
                  <Image source={{ uri: getFullImageUrl(editImageUrl)! }} style={styles.coverPreviewImage} resizeMode="cover" />
                ) : (
                  <PotArt kind={editStyle || 'empty'} width={46} />
                )}
              </View>
              <View style={styles.coverActions}>
                <TouchableOpacity
                  onPress={() => handlePickCover('camera')}
                  style={styles.coverButton}
                  disabled={coverBusy}
                  accessibilityRole="button"
                  accessibilityLabel="拍摄花盆照片"
                >
                  <Icons.Camera size={16} color={colors.primary} />
                  <Text style={styles.coverButtonText}>{coverBusy ? '上传中…' : '拍照'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handlePickCover('gallery')}
                  style={styles.coverButton}
                  disabled={coverBusy}
                  accessibilityRole="button"
                  accessibilityLabel="从相册选择花盆照片"
                >
                  <Icons.Image size={16} color={colors.primary} />
                  <Text style={styles.coverButtonText}>相册</Text>
                </TouchableOpacity>
                {editImageUrl ? (
                  <TouchableOpacity
                    onPress={() => setEditImageUrl(null)}
                    style={styles.coverClear}
                    accessibilityRole="button"
                    accessibilityLabel="移除花盆照片"
                  >
                    <Text style={styles.coverClearText}>移除</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            <Text style={styles.inputLabel}>花盆样式</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.styleScroll}>
              <View style={styles.styleRow}>
                {STYLE_KINDS.map(kind => {
                  const active = (editStyle || 'empty') === kind;
                  return (
                    <TouchableOpacity
                      key={kind}
                      onPress={() => setEditStyle(kind)}
                      style={[styles.styleCard, active && styles.styleCardActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={'花盆样式 ' + STYLE_LABELS[kind]}
                    >
                      <PotArt kind={kind} width={56} />
                      <Text style={[styles.styleName, active && styles.styleNameActive]}>
                        {STYLE_LABELS[kind]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {editingPlant?.device_code ? (
              <TouchableOpacity
                onPress={handleReprovision}
                style={styles.reprovisionRow}
                accessibilityRole="button"
                accessibilityLabel="重新配网"
              >
                <Icons.Wifi size={16} color={colors.info} />
                <Text style={styles.reprovisionText}>重新连接 Wi-Fi</Text>
                <Text style={styles.reprovisionHint}>{editingPlant.device_code}</Text>
                <Icons.ChevronRight size={16} color={colors['text-tertiary']} />
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity onPress={handleSaveEdit} style={styles.submitButton}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityLabel="保存修改"
              accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
            >
              <Text style={styles.submitButtonText}>保存修改</Text>
            </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <DeviceQrModal
        visible={!!qrPlant}
        code={qrPlant?.device_code || ''}
        plantName={qrPlant?.plant_name}
        onClose={() => setQrPlant(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerGradient: { backgroundColor: colors.primary, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl * 1.5, paddingBottom: spacing.md },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerTitleText: { fontSize: 24, fontWeight: 'bold', color: '#fff', textShadowColor: 'rgba(0,0,0,0.15)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
  addButtonText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  headerSubtitle: { fontSize: 14, color: 'rgba(255,255,255,0.85)', marginTop: spacing.xs, fontWeight: '500' },
  locationFilter: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  filterChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)', marginRight: spacing.sm },
  filterChipActive: { backgroundColor: '#fff' },
  filterChipText: { fontSize: 12, color: 'rgba(255,255,255,0.8)' },
  filterChipTextActive: { color: colors.primary, fontWeight: '600' },
  statsContainer: { flexDirection: 'row', paddingHorizontal: spacing.lg, marginTop: spacing.md, gap: spacing.sm },
  statCard: { flex: 1, backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, alignItems: 'center' },
  statValue: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  statLabel: { fontSize: 12, color: colors['text-secondary'], marginTop: 2 },
  calendarContainer: { paddingHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm },
  calendarTitle: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: spacing.sm },
  calendarDay: { width: 40, height: 50, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xs, backgroundColor: colors.surface, borderRadius: 8 },
  calendarDayText: { fontSize: 14, color: colors.text },
  calendarDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary, marginTop: 2 },
  list: { flex: 1 },
  listContent: { padding: spacing.lg, paddingBottom: spacing.xxl * 3 },
  loadingContainer: { alignItems: 'center', paddingVertical: spacing.xxl * 2 },
  loadingText: { fontSize: 16, color: colors['text-secondary'] },
  emptyContainer: { alignItems: 'center', paddingVertical: spacing.xxl * 2 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  emptySubtitle: { fontSize: 14, color: colors['text-secondary'], marginBottom: spacing.lg },
  emptyAddButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.primary, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: 12 },
  emptyAddButtonText: { color: '#fff', fontSize: 15, fontWeight: '500' },
  // iOS 的阴影会被 overflow: hidden 裁掉，所以外层负责阴影、内层负责裁圆角
  plantCardWrap: { marginBottom: spacing.lg, borderRadius: 20, backgroundColor: colors.surface, shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 18, elevation: 4 },
  plantCard: { backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden' },
  plantHero: { height: 176, position: 'relative', justifyContent: 'flex-end' },
  heroPlain: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  heroArt: { position: 'absolute', right: -6, bottom: 0 },
  heroScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  plantPhoto: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  heroTop: { position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroChip: { flexDirection: 'row', alignItems: 'center', height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.88)' },
  heroChipOnPhoto: { backgroundColor: 'rgba(0,0,0,0.32)' },
  heroChipText: { fontSize: 11.5, fontWeight: '500', color: colors['text-secondary'] },
  heroChipTextOnPhoto: { color: '#fff' },
  heroDot: { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
  heroSpacer: { flex: 1 },
  heroQr: { height: 24, paddingHorizontal: 9, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.88)' },
  heroQrOnPhoto: { backgroundColor: 'rgba(0,0,0,0.32)' },
  heroQrText: { fontSize: 11.5, fontWeight: '600', color: colors.primaryDark },
  heroQrTextOnPhoto: { color: '#fff' },
  heroDelete: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.28)' },
  heroText: { paddingHorizontal: 14, paddingBottom: 12 },
  heroTextPlain: { paddingRight: 126 },
  heroNickname: { fontSize: 21, fontWeight: '700', color: colors.text, letterSpacing: 0.2 },
  heroNicknameOnPhoto: { color: '#fff' },
  heroPlantName: { marginTop: 3, fontSize: 12.5, color: colors['text-secondary'] },
  heroPlantNameOnPhoto: { color: 'rgba(255,255,255,0.82)' },
  plantInfo: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoHint: { flex: 1, fontSize: 12.5, color: colors['text-secondary'], marginRight: spacing.sm },
  infoDate: { fontSize: 11.5, color: colors['text-tertiary'] },
  actionRow: { flexDirection: 'row', gap: spacing.sm, marginTop: 12 },
  actionBtn: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 12 },
  actionBtnWater: { backgroundColor: colors.infoLight },
  actionBtnEdit: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  actionBtnText: { fontSize: 13, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },
  inputLabel: { fontSize: 14, color: colors['text-secondary'], marginBottom: spacing.xs },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.md, color: colors.text, marginBottom: spacing.md },
  locationChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  locationChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 16, backgroundColor: colors.background },
  locationChipActive: { backgroundColor: colors.primary },
  locationChipText: { fontSize: 12, color: colors['text-secondary'] },
  locationChipTextActive: { color: '#fff' },
  submitButton: { backgroundColor: colors.primary, paddingVertical: spacing.md, borderRadius: 12, alignItems: 'center', marginTop: spacing.sm },
  submitButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  // 编辑弹窗：可滚动内容 + 照片与样式选择
  modalScroll: { maxHeight: '88%' },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  coverPreview: { width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  coverPreviewImage: { width: '100%', height: '100%' },
  coverActions: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  coverButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface },
  coverButtonText: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  coverClear: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  coverClearText: { fontSize: 12, color: colors['text-tertiary'] },
  styleScroll: { marginBottom: spacing.md },
  styleRow: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.md },
  styleCard: { width: 76, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: 'transparent' },
  styleCardActive: { borderColor: colors.primary, backgroundColor: '#fff5f7' },
  styleName: { fontSize: 11, color: colors['text-secondary'], marginTop: 2 },
  styleNameActive: { color: colors.primary, fontWeight: '600' },
  reprovisionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: 12, backgroundColor: colors.infoLight, marginBottom: spacing.md },
  reprovisionText: { fontSize: 14, color: colors.info, fontWeight: '500' },
  reprovisionHint: { flex: 1, fontSize: 12, color: colors['text-tertiary'], textAlign: 'right' },
});
