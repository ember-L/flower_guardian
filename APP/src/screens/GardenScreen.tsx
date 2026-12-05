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
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icons } from '../components/Icon';
import { TabHero } from '../components/TabHero';
import { colors, spacing, palette, alpha, borderRadius, typography, fontWeight, textScale, touchTarget } from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import { UserPlant, getMyPlants, addToMyGarden, updateUserPlant, uploadPotCover, GardenStats, CalendarData, getGardenStats, getCareCalendar, getCareRecords, addCareRecord, CareRecord } from '../services/plantService';
import { getDevices, getPlantAlertReport, type PlantAlertReport } from '../services/deviceService';
import { takePhoto, selectFromGallery } from '../services/recognitionService';
import { API_BASE_URL } from '../services/config';
import { toAbsoluteUrl } from '../utils/media';
import { GardenPotHero, GardenPotSensors, gardenPotPanel, gardenLocations as environmentLabels } from '../components/GardenPotOverview';
import { gardenPalette } from '../theme/domain';
import { PotArt } from '../components/PotArt';
import { STYLE_KINDS, STYLE_LABELS, normalizeStyle, kindFor, PlantStyle } from '../utils/potStyle';
import { potViewFromDevice, PotView } from '../utils/potView';
import { getApiErrorMessage, safeDaysSince, safeFormatDate, safeFormatDateTime, safeText } from '../utils/resilience';

function formatAlertDuration(seconds: number) {
  if (seconds < 60) return '不足 1 分钟';
  if (seconds % 86400 === 0) return `${seconds / 86400} 天`;
  if (seconds % 3600 === 0) return `${seconds / 3600} 小时`;
  return `${Math.floor(seconds / 60)} 分钟`;
}

interface GardenScreenProps extends Partial<NavigationProps> {}

export function GardenScreen({ onNavigate, currentTab, onTabChange, isLoggedIn, onRequireLogin, onLogout }: GardenScreenProps) {
  // 平板/横屏（≥700）走两列：640 版心里单列会把一张卡拉成 640 宽，插画与文字之间空出半屏
  const { width: windowWidth } = useWindowDimensions();
  const twoColumns = windowWidth >= 700;
  const [plants, setPlants] = useState<UserPlant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [showAlertReport, setShowAlertReport] = useState(false);
  const [alertReport, setAlertReport] = useState<PlantAlertReport | null>(null);
  const [reportError, setReportError] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [plantCareRecords, setPlantCareRecords] = useState<Record<number, CareRecord[]>>({});
  const [editingPlant, setEditingPlant] = useState<UserPlant | null>(null);
  // 花盆样式存在设备表上，这里缓存一份 device_code → plant_style
  const [deviceStyles, setDeviceStyles] = useState<Record<string, string>>({});
  const [deviceViews, setDeviceViews] = useState<Record<string, PotView>>({});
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

  const loadAlertReport = async () => {
    setReportError('');
    setReportLoading(true);
    try {
      setAlertReport(await getPlantAlertReport());
    } catch (error) {
      setReportError(getApiErrorMessage(error, '无法加载预警报告，请重试'));
    } finally {
      setReportLoading(false);
    }
  };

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
        const views: Record<string, PotView> = {};
        devices.forEach((d, index) => {
          if (d.plant_style) styles[d.code] = d.plant_style;
          views[d.code] = potViewFromDevice(d, index);
        });
        setDeviceStyles(styles);
        setDeviceViews(views);
      } catch {
        setDeviceStyles({});
        setDeviceViews({});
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

  const handleEditPlant = (plant: UserPlant) => {
    setEditingPlant(plant);
    setNewPlantName(plant.plant_name || '');
    setNewPlantNickname(plant.nickname || '');
    setNewPlantLocation(plant.location || 'other');
    setEditStyle(plant.device_code ? normalizeStyle(deviceStyles[plant.device_code]) : kindFor(plant.plant_name || '', 0));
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

  /**
   * 一张花盆卡：身份 + 读数 + 页脚。
   * 两列模式（平板/横屏）下会被分到左右两栏，单列时就是普通的一行。
   */
  const renderPlantCard = (plant: UserPlant) => {
    const records = plantCareRecords[plant.id] || [];
    const wateredDays = safeDaysSince(records.find(record => record.care_type === 'watering')?.created_at);
    const view = plant.device_code ? deviceViews[plant.device_code] : undefined;
    const waterLabel = wateredDays === null ? '暂无浇水记录'
      : wateredDays === 0 ? '今天已浇水'
      : wateredDays === 1 ? '昨天已浇水'
      : wateredDays >= 7 && view?.online !== false ? `建议浇水 · ${wateredDays} 天前浇过`
      : `上次浇水 · ${wateredDays} 天前`;
    // 设备离线时不催浇水：离线读数是过期的，拿它下「该浇水了」的结论会让人白浇一盆
    const needsWater = view?.online !== false && (view?.tone === 'warn' || (wateredDays !== null && wateredDays >= 7));
    const plantLabel = safeText(plant.nickname, 40) || safeText(plant.plant_name, 60) || '花盆';
    return (
      <View key={plant.id} style={styles.plantCard}>
        <TouchableOpacity
          onPress={() => handlePlantPress(plant)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={plantLabel + '，查看花盆详情'}
          accessibilityHint="打开环境监测和养护档案"
        >
          <GardenPotHero plant={plant} view={view} onReprovision={(code) => onNavigate?.('PotSetup', { code })} />
          {plant.device_code ? <GardenPotSensors view={view} connected /> : null}
        </TouchableOpacity>
        <View style={styles.cardFooter}>
          <View style={styles.footerInfo}>
            <View style={styles.footerStatus}>
              <Icons.History size={13} color={needsWater ? gardenPalette.alert : gardenPalette.muted} />
              <Text style={[styles.footerText, needsWater && styles.footerTextAlert]}>{waterLabel}</Text>
            </View>
            <Text style={styles.footerMeta} numberOfLines={1}>
              {safeFormatDate(plant.created_at, { year: 'numeric', month: '2-digit' })} 入盆
            </Text>
          </View>
          <View style={styles.footerActions}>
            <TouchableOpacity
              onPress={() => handleWaterPlant(plant.id)}
              disabled={isSubmitting}
              style={[styles.waterBtn, needsWater && styles.waterBtnActive, isSubmitting && styles.actionDisabled]}
              accessibilityRole="button"
              accessibilityLabel={'为' + plantLabel + '记录浇水'}
            >
              <Icons.Droplets size={16} color={needsWater ? colors.white : gardenPalette.accentInk} />
              <Text style={[styles.waterBtnText, needsWater && styles.waterBtnTextActive]} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                记录浇水
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleEditPlant(plant)}
              style={[styles.editBtn, styles.cardEditBtn]}
              accessibilityRole="button"
              accessibilityLabel={'编辑' + plantLabel}
              accessibilityHint="修改名称、位置和照片"
            >
              <Icons.Edit2 size={17} color={gardenPalette.muted} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <TabHero
        title="我的花园"
        subtitle={plants.length > 0 ? `已养护 ${plants.length} 株植物` : '添加花盆，记录植物养护'}
        icon={Icons.Flower2}
        actions={[...(isLoggedIn ? [{ label: '预警报告', icon: Icons.Bell, onPress: () => {
          setAlertReport(null);
          setShowAlertReport(true);
          void loadAlertReport();
        } }] : []), { label: '添加花盆', icon: Icons.Plus, onPress: handleAddPlantPress }]}
      />

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {/* 养护概况：一句话读完，不再用三张卡片把页头挤成仪表盘 */}
        {isLoggedIn && stats && plants.length > 0 && (
          <View style={styles.summaryLine}>
            <Icons.Sprout size={14} color={gardenPalette.muted} />
            <Text style={styles.summaryText} numberOfLines={2}>
              {stats.total_plants ?? plants.length} 株植物 · 本月养护 {stats.this_month_cares ?? 0} 次
              {/* 后端没返回 health_distribution 时不能让整页白屏：缺字段就当 0 */}
              {(stats.health_distribution?.good ?? 0) > 0 ? ` · ${stats.health_distribution.good} 株状态良好` : ''}
            </Text>
          </View>
        )}

        {/* 日历条 */}
        {isLoggedIn && calendarData && calendarData.days && Object.keys(calendarData.days).length > 0 && (
          <View style={styles.calendarContainer}>
            {/* 只写「3」读不出是几月几号：每颗胶囊自带月/日，单条记录也站得住 */}
            <View style={styles.calendarHeader}>
              <Text accessibilityRole="header" style={styles.calendarTitle}>养护日历</Text>
              <Text style={styles.calendarMonth}>{calendarData.year} 年</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.calendarTrack}>
              {Object.entries(calendarData.days).map(([day, entries]) => (
                <View
                  key={day}
                  style={styles.calendarDay}
                  accessibilityLabel={`${calendarData.month} 月 ${day} 日，${entries?.length ?? 0} 次养护`}
                >
                  <Text style={styles.calendarDayText}>{calendarData.month}/{day}</Text>
                  <View style={styles.calendarDot} />
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {plants.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.locationFilter} contentContainerStyle={styles.locationFilterContent}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: !selectedLocation }}
              onPress={() => setSelectedLocation(null)}
              style={[styles.filterChip, !selectedLocation && styles.filterChipActive]}
            >
              <Text style={[styles.filterChipText, !selectedLocation && styles.filterChipTextActive]} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                全部
              </Text>
            </TouchableOpacity>
            {uniqueLocations.map(loc => (
              <TouchableOpacity
                key={loc}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedLocation === loc }}
                onPress={() => setSelectedLocation(loc)}
                style={[styles.filterChip, selectedLocation === loc && styles.filterChipActive]}
              >
                <Text style={[styles.filterChipText, selectedLocation === loc && styles.filterChipTextActive]} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>
                  {environmentLabels[loc] || loc} ({locationStats[loc] || 0})
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {!isLoggedIn ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Icons.Flower2 size={40} color={gardenPalette.accentInk} />
            </View>
            <Text style={styles.emptyTitle}>登录后使用</Text>
            <Text style={styles.emptySubtitle}>登录后可管理你的花园</Text>
            <TouchableOpacity onPress={() => onRequireLogin && onRequireLogin()} style={styles.emptyAddButton}
              accessibilityRole="button"
              accessibilityLabel="立即登录">
              <Icons.User size={18} color={colors.white} />
              <Text style={styles.emptyAddButtonText}>立即登录</Text>
            </TouchableOpacity>
          </View>
        ) : loading ? (
          // 骨架屏按真实卡片的形状铺：一屏两盆，加载完不会跳版
          <View accessibilityLabel="正在加载花园">
            {[0, 1].map(index => (
              <View key={index} style={styles.plantCard}>
                <View style={styles.skeletonHero}>
                  <View style={styles.skeletonCopy}>
                    <View style={[styles.skeletonBar, { width: 84, height: 11 }]} />
                    <View style={[styles.skeletonBar, { width: 120, height: 20, marginTop: 8 }]} />
                    <View style={[styles.skeletonBar, { width: 64, height: 12, marginTop: 6 }]} />
                  </View>
                  <View style={styles.skeletonArt} />
                </View>
                <View style={styles.skeletonFooter}>
                  <View style={[styles.skeletonBar, { width: 96, height: 12 }]} />
                  <View style={[styles.skeletonBar, { width: 76, height: 32, borderRadius: borderRadius.full }]} />
                </View>
              </View>
            ))}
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
              <Icons.RefreshCw size={18} color={colors.white} />
              <Text style={styles.emptyAddButtonText}>重新加载</Text>
            </TouchableOpacity>
          </View>
        ) : filteredPlants.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <Icons.Flower2 size={40} color={gardenPalette.accentInk} />
            </View>
            <Text style={styles.emptyTitle}>花园空空如也</Text>
            <Text style={styles.emptySubtitle}>添加你的第一株植物，开始养护之旅</Text>
            <TouchableOpacity onPress={handleAddPlantPress} style={styles.emptyAddButton}
              accessibilityRole="button"
              accessibilityLabel="添加花盆">
              <Icons.Plus size={18} color={colors.white} />
              <Text style={styles.emptyAddButtonText}>添加花盆</Text>
            </TouchableOpacity>
          </View>
        ) : (
          twoColumns ? (
            // 两列用「分栏」而不是「同行等高」：有读数的卡更高，硬拉齐会在矮卡里留一块白
            <View style={styles.cardColumns}>
              <View style={styles.cardColumn}>
                {filteredPlants.filter((_, index) => index % 2 === 0).map(renderPlantCard)}
              </View>
              <View style={styles.cardColumn}>
                {filteredPlants.filter((_, index) => index % 2 === 1).map(renderPlantCard)}
              </View>
            </View>
          ) : (
            filteredPlants.map(renderPlantCard)
          )
        )}
      </ScrollView>

      <Modal visible={showAlertReport} animationType="slide" transparent onRequestClose={() => setShowAlertReport(false)}>
        <View style={styles.modalOverlay}>
          <SafeAreaView edges={['bottom']} style={[styles.modalContent, styles.modalScroll]} accessibilityViewIsModal>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} accessibilityRole="header">植物预警报告</Text>
              <TouchableOpacity style={styles.editBtn} onPress={() => setShowAlertReport(false)} accessibilityRole="button" accessibilityLabel="关闭预警报告">
                <Icons.X size={24} color={gardenPalette.muted} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.reportList} refreshControl={
              <RefreshControl refreshing={reportLoading} onRefresh={loadAlertReport} colors={[colors.primary]} />
            }>
              {reportLoading && !alertReport ? <Text style={styles.reportCaption}>正在加载预警报告…</Text> : null}
              {reportError ? <TouchableOpacity accessibilityRole="button" onPress={loadAlertReport}>
                <Text style={styles.reportWarning}>{reportError} · 点此重试</Text>
              </TouchableOpacity> : null}
              {alertReport && <>
                <Text style={styles.reportCaption}>读数持续越界达到设定时长后发送通知。恢复正常或读数中断会结束本轮监测。</Text>
                {alertReport.pots.length === 0 && <Text style={styles.reportCaption}>绑定花盆并设置植物后，将在这里开始监测。</Text>}
                {alertReport.pots.map(pot => {
                  const hours = Math.floor(pot.elapsed_seconds / 3600);
                  const status = {
                    normal: '湿度达标',
                    observing: `持续低湿 · ${Math.floor(hours / 24)} 天 ${hours % 24} 小时`,
                    alert: `已触发预警 · 持续低湿 ${Math.floor(hours / 24)} 天 ${hours % 24} 小时`,
                    unavailable: '暂无有效读数或设备离线',
                    disabled: '预警已关闭',
                  }[pot.status];
                  return <View key={pot.device_code} style={styles.reportRow}>
                    <Text style={styles.reportName}>{pot.plant_name}</Text>
                    <Text style={styles.reportCaption}>{pot.rule_name} · 低于 {pot.threshold}% 持续 {pot.duration_days} 天</Text>
                    <Text style={pot.status === 'alert' ? styles.reportWarning : styles.reportCaption}>{status}</Text>
                    {pot.environment?.map(sensor => {
                      const lowRule = sensor.minimum === null ? ''
                        : `${sensor.metric === 'light_lux' ? '白天' : ''}低于 ${sensor.minimum}${sensor.unit} 持续 ${formatAlertDuration(sensor.low_seconds)} / `;
                      const direction = sensor.direction === 'below' ? '偏低' : '偏高';
                      const elapsed = formatAlertDuration(sensor.elapsed_seconds);
                      const sensorStatus = {
                        normal: '未越界',
                        observing: `${direction} · 已持续 ${elapsed}`,
                        alert: `已触发预警 · ${direction} ${elapsed}`,
                        unavailable: '暂无有效读数',
                        disabled: '预警已关闭',
                      }[sensor.status];
                      return <View key={sensor.metric} style={styles.reportMetric}>
                        <Text style={styles.reportName}>{sensor.label}</Text>
                        <Text style={styles.reportCaption}>{lowRule}高于 {sensor.maximum}{sensor.unit} 持续 {formatAlertDuration(sensor.high_seconds)}</Text>
                        <Text style={sensor.status === 'alert' ? styles.reportWarning : styles.reportCaption}>{sensorStatus}</Text>
                      </View>;
                    })}
                  </View>;
                })}
                <Text style={styles.modalTitle} accessibilityRole="header">最近预警</Text>
                {alertReport.events.length === 0 && !alertReport.environment_events?.length && (
                  <Text style={styles.reportCaption}>暂无历史预警</Text>
                )}
                {[...alertReport.events, ...(alertReport.environment_events ?? [])]
                  .sort((a, b) => b.triggered_at.localeCompare(a.triggered_at) || b.id - a.id)
                  .slice(0, 30)
                  .map(event => {
                    const label = 'label' in event ? event.label : '持续缺水';
                    const condition = 'label' in event
                      ? `${event.direction === 'below' ? '低于' : '高于'} ${event.threshold}${event.unit} 持续 ${formatAlertDuration(event.duration_seconds)}`
                      : `低于 ${event.threshold}% 持续 ${event.duration_days} 天`;
                    return <View key={event.id} style={styles.reportRow}>
                      <Text style={styles.reportName}>{event.plant_name} · {label}</Text>
                      <Text style={styles.reportCaption}>{condition}</Text>
                      <Text style={styles.reportCaption}>触发于 {safeFormatDateTime(event.triggered_at)}</Text>
                      {event.resolved_at && <Text style={styles.reportCaption}>结束于 {safeFormatDateTime(event.resolved_at)}</Text>}
                    </View>;
                  })}
              </>}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>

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
                {toAbsoluteUrl(API_BASE_URL, editImageUrl) ? (
                  <Image source={{ uri: toAbsoluteUrl(API_BASE_URL, editImageUrl) }} style={styles.coverPreviewImage} resizeMode="cover" />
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

            <Text style={styles.inputLabel}>植物类型</Text>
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

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: gardenPalette.background },
  locationFilter: { flexGrow: 0, marginBottom: spacing.md },
  locationFilterContent: { gap: spacing.sm, alignItems: 'center' },
  filterChip: { minHeight: touchTarget.comfortable, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: borderRadius.control, backgroundColor: gardenPalette.surface, borderWidth: 1, borderColor: gardenPalette.line },
  filterChipActive: { backgroundColor: gardenPalette.wash, borderColor: gardenPalette.accentInk },
  // 未选中的位置是「可选项」，不该也穿粉色：粉色只留给当前这一个
  filterChipText: { fontSize: typography.body.fontSize, color: gardenPalette.ink },
  filterChipTextActive: { color: gardenPalette.accentInk, fontWeight: fontWeight.bold },
  summaryLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.sm },
  summaryText: { flex: 1, fontSize: typography.label.fontSize, color: gardenPalette.muted, lineHeight: typography.label.lineHeight },
  calendarContainer: { marginBottom: spacing.md },
  calendarHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm },
  calendarTitle: { fontSize: typography.body.fontSize, fontWeight: fontWeight.semibold, color: colors.text },
  calendarMonth: { fontSize: typography.label.fontSize, color: gardenPalette.muted, fontVariant: ['tabular-nums'] },
  calendarTrack: { gap: spacing.sm, paddingRight: spacing.lg },
  // 日历只是「哪几天动过手」的索引，不该占掉半屏：矮胶囊 + 一个点就够了
  calendarDay: { minWidth: 40, minHeight: 36, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.surface, borderWidth: 1, borderColor: gardenPalette.line, borderRadius: borderRadius.full },
  calendarDayText: { fontSize: typography.body.fontSize, fontWeight: fontWeight.bold, color: colors.text, fontVariant: ['tabular-nums'] },
  calendarDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: gardenPalette.accent },
  list: { flex: 1 },
  listContent: { padding: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xxl * 3, width: '100%', maxWidth: 640, alignSelf: 'center' },
  skeletonHero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  skeletonCopy: { flex: 1, minWidth: 0 },
  skeletonBar: { borderRadius: 6, backgroundColor: gardenPalette.faint },
  skeletonArt: { width: 96, height: 108, borderRadius: borderRadius.xl, backgroundColor: gardenPalette.faint },
  skeletonFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: gardenPalette.line },
  emptyContainer: { alignItems: 'center', padding: spacing.xl, backgroundColor: gardenPalette.surface, borderRadius: borderRadius.xl, borderWidth: 1, borderColor: gardenPalette.line },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: gardenPalette.wash, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  emptyTitle: { ...typography.subhead, fontWeight: fontWeight.bold, color: gardenPalette.ink, marginBottom: spacing.xs },
  emptySubtitle: { ...typography.body, textAlign: 'center', color: gardenPalette.muted, marginBottom: spacing.lg },
  // 花园的动作色和全 App 是同一个粉：这一页没有「自己的绿」，
  // 绿色只出现在花叶图标和花盆插画里，不参与按钮与面板
  emptyAddButton: { minHeight: touchTarget.comfortable, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: gardenPalette.accent, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: borderRadius.full },
  emptyAddButtonText: { color: colors.white, fontSize: typography.body.fontSize, fontWeight: fontWeight.semibold },
  // 两列只在平板/横屏生效：列宽各占一半，卡片高度由内容决定，允许同行不齐
  // 两列分栏：每栏各自堆叠，卡与卡之间只隔 16，行与行不必对齐
  cardColumns: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 },
  cardColumn: { flex: 1, minWidth: 0 },
  plantCard: { ...gardenPotPanel, marginBottom: spacing.lg },
  cardFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: gardenPalette.line },
  footerInfo: { flex: 1, minWidth: 96, gap: 2 },
  footerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  footerStatus: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  footerText: { fontSize: typography.label.fontSize, color: gardenPalette.ink, flexShrink: 1 },
  footerTextAlert: { color: gardenPalette.alert, fontWeight: fontWeight.semibold },
  footerMeta: { fontSize: typography.caption.fontSize, color: gardenPalette.muted },
  waterBtn: { minHeight: touchTarget.comfortable, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: spacing.md, borderRadius: borderRadius.full, borderWidth: 1, borderColor: gardenPalette.wash, backgroundColor: gardenPalette.wash },
  waterBtnActive: { backgroundColor: gardenPalette.accentInk, borderColor: gardenPalette.accentInk },
  waterBtnText: { fontSize: typography.label.fontSize, fontWeight: fontWeight.bold, color: gardenPalette.accentInk },
  waterBtnTextActive: { color: colors.white },
  editBtn: { width: touchTarget.minimum, height: touchTarget.minimum, alignItems: 'center', justifyContent: 'center', borderRadius: borderRadius.full },
  cardEditBtn: { width: touchTarget.comfortable, height: touchTarget.comfortable, backgroundColor: gardenPalette.background },
  actionDisabled: { opacity: 0.7 },
  modalOverlay: { flex: 1, backgroundColor: alpha(palette.black, 0.5), justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  modalTitle: { ...typography.subhead, fontWeight: fontWeight.bold, color: colors.text },
  inputLabel: { fontSize: typography.body.fontSize, color: colors['text-secondary'], marginBottom: spacing.xs },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.md, color: colors.text, marginBottom: spacing.md },
  locationChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  // 位置选择与详情页同一套胶囊：描边 + 选中变玫瑰浅底粉墨字，不用粉底白字抢主行动
  locationChip: { paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderRadius: borderRadius.full, borderWidth: 1, borderColor: gardenPalette.line, backgroundColor: gardenPalette.surface },
  locationChipActive: { backgroundColor: gardenPalette.wash, borderColor: gardenPalette.accentInk },
  locationChipText: { fontSize: typography.label.fontSize, color: gardenPalette.muted, fontWeight: fontWeight.semibold },
  locationChipTextActive: { color: gardenPalette.accentInk, fontWeight: fontWeight.bold },
  submitButton: { minHeight: touchTarget.comfortable, justifyContent: 'center', backgroundColor: gardenPalette.accent, paddingVertical: spacing.md, borderRadius: borderRadius.full, alignItems: 'center', marginTop: spacing.sm },
  submitButtonText: { color: colors.white, fontSize: typography.bodyLarge.fontSize, fontWeight: fontWeight.semibold },
  // 编辑弹窗：可滚动内容 + 照片与样式选择
  reportList: { gap: spacing.md, paddingBottom: spacing.md },
  reportMetric: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: gardenPalette.line, paddingTop: spacing.xs, gap: spacing.xs },
  reportRow: { padding: spacing.md, gap: spacing.xs, borderWidth: 1, borderColor: gardenPalette.line, borderRadius: borderRadius.lg },
  reportName: { ...typography.body, fontWeight: fontWeight.semibold, color: gardenPalette.ink },
  reportCaption: { ...typography.label, color: gardenPalette.muted },
  reportWarning: { ...typography.label, color: gardenPalette.alert },
  modalScroll: { maxHeight: '88%' },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  coverPreview: { width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  coverPreviewImage: { width: '100%', height: '100%' },
  coverActions: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  coverButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 10, borderWidth: 1, borderColor: gardenPalette.accentInk, backgroundColor: colors.surface },
  coverButtonText: { fontSize: typography.label.fontSize, color: gardenPalette.accentInk, fontWeight: fontWeight.semibold },
  coverClear: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  coverClearText: { fontSize: typography.label.fontSize, color: colors['text-tertiary'] },
  styleScroll: { marginBottom: spacing.md },
  styleRow: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.md },
  styleCard: { width: 76, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: 'transparent' },
  styleCardActive: { borderColor: gardenPalette.accentInk, backgroundColor: palette.roseVeil },
  styleName: { fontSize: typography.caption.fontSize, color: colors['text-secondary'], marginTop: 2 },
  styleNameActive: { color: gardenPalette.accentInk, fontWeight: fontWeight.semibold },
  reprovisionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: 12, backgroundColor: colors.infoLight, marginBottom: spacing.md },
  reprovisionText: { fontSize: typography.body.fontSize, color: colors.info, fontWeight: fontWeight.medium },
  reprovisionHint: { flex: 1, fontSize: typography.label.fontSize, color: colors['text-tertiary'], textAlign: 'right' },
});
