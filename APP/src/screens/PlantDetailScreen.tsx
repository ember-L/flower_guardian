// 植物详情页面
import React, { useState, useEffect } from 'react';
import {
  View,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Text,
  TextInput,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, Icons } from '../components/Icon';
import { DeviceQrModal } from '../components/DeviceQrModal';
import { GardenPotHero, GardenPotSensors, gardenLocations } from '../components/GardenPotOverview';
import { gardenPalette } from '../theme/domain';
import { getDevice, unbindDevice } from '../services/deviceService';
import { potViewFromDevice, type PotView } from '../utils/potView';
import { getApiErrorMessage, safeFormatDate } from '../utils/resilience';
import { colors, spacing, alpha, palette, borderRadius, typography, fontWeight, textScale } from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import {
  UserPlant,
  CareRecord,
  GrowthRecord,
  HealthRecord,
  getUserPlant,
  getCareRecords,
  addCareRecord,
  getGrowthRecords,
  addGrowthRecord,
  getHealthRecords,
  addHealthRecord,
  updateUserPlant,
  deleteMyPlant,
} from '../services/plantService';

interface PlantDetailScreenProps extends Partial<NavigationProps> {}

const careTypes = [
  { value: 'watering', label: '浇水' },
  { value: 'fertilizing', label: '施肥' },
  { value: 'repotting', label: '换盆' },
  { value: 'pruning', label: '修剪' },
  { value: 'pest_control', label: '杀虫' },
];

const healthStatuses = [
  { value: 'good', label: '健康', color: colors.success },
  { value: 'fair', label: '一般', color: colors.warning },
  { value: 'sick', label: '生病', color: colors.error },
  { value: 'critical', label: '濒死', color: colors.error },
];

const recordTabs = [
  { value: 'care', label: '养护记录' },
  { value: 'growth', label: '生长追踪' },
  { value: 'health', label: '健康记录' },
] as const;

export function PlantDetailScreen({
  route,
  onGoBack,
}: PlantDetailScreenProps) {
  const plantId = route?.params?.plantId;
  const [plant, setPlant] = useState<UserPlant | null>(null);
  const [deviceView, setDeviceView] = useState<PotView>();
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [showQr, setShowQr] = useState(false);
  const deviceCode = plant?.device_code;
  const [careRecords, setCareRecords] = useState<CareRecord[]>([]);
  const [growthRecords, setGrowthRecords] = useState<GrowthRecord[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'care' | 'growth' | 'health'>('care');
  const [showAddModal, setShowAddModal] = useState(false);
  const [addType, setAddType] = useState<'care' | 'growth' | 'health'>('care');

  // 表单状态
  const [careType, setCareType] = useState('watering');
  const [careNotes, setCareNotes] = useState('');
  const [growthHeight, setGrowthHeight] = useState('');
  const [growthLeafCount, setGrowthLeafCount] = useState('');
  const [growthDescription, setGrowthDescription] = useState('');
  const [healthStatus, setHealthStatus] = useState('good');
  const [pestInfo, setPestInfo] = useState('');
  const [treatment, setTreatment] = useState('');
  const [savingLocation, setSavingLocation] = useState(false);

  useEffect(() => {
    loadData();
  }, [plantId]);

  useEffect(() => {
    if (!deviceCode) return;
    let active = true;
    setDeviceLoading(true);
    getDevice(deviceCode)
      .then(device => { if (active) setDeviceView(potViewFromDevice(device, 0)); })
      .catch(() => { if (active) setDeviceView(undefined); })
      .finally(() => { if (active) setDeviceLoading(false); });
    return () => { active = false; };
  }, [deviceCode]);

  const loadData = async () => {
    if (!plantId) {
      setLoadError('未找到这盆植物');
      return;
    }
    setLoadError('');
    try {
      const [plantData, careData, growthData, healthData] = await Promise.all([
        getUserPlant(plantId),
        getCareRecords(plantId),
        getGrowthRecords(plantId),
        getHealthRecords(plantId),
      ]);
      setPlant(plantData);
      setCareRecords(careData);
      setGrowthRecords(growthData);
      setHealthRecords(healthData);
    } catch (error) {
      setLoadError(getApiErrorMessage(error, '无法加载植物信息，请重试'));
    }
  };

  const handleAddCareRecord = async () => {
    try {
      await addCareRecord(plantId, { care_type: careType, notes: careNotes });
      const newRecords = await getCareRecords(plantId);
      setCareRecords(newRecords);
      setShowAddModal(false);
      resetForm();
      Alert.alert('成功', '已添加养护记录');
    } catch (error) {
      Alert.alert('失败', '无法添加记录');
    }
  };

  const handleAddGrowthRecord = async () => {
    try {
      await addGrowthRecord(plantId, {
        height: growthHeight ? parseInt(growthHeight) : undefined,
        leaf_count: growthLeafCount ? parseInt(growthLeafCount) : undefined,
        description: growthDescription,
      });
      const newRecords = await getGrowthRecords(plantId);
      setGrowthRecords(newRecords);
      setShowAddModal(false);
      resetForm();
      Alert.alert('成功', '已添加生长记录');
    } catch (error) {
      Alert.alert('失败', '无法添加记录');
    }
  };

  const handleAddHealthRecord = async () => {
    try {
      await addHealthRecord(plantId, {
        health_status: healthStatus,
        pest_info: pestInfo,
        treatment: treatment,
      });
      const newRecords = await getHealthRecords(plantId);
      setHealthRecords(newRecords);
      setShowAddModal(false);
      resetForm();
      Alert.alert('成功', '已添加健康记录');
    } catch (error) {
      Alert.alert('失败', '无法添加记录');
    }
  };

  const handleLocationChange = async (loc: string) => {
    if (savingLocation || loc === (plant?.location || 'other')) return;
    setSavingLocation(true);
    try {
      await updateUserPlant(plantId, { location: loc });
      setPlant(current => current && { ...current, location: loc });
    } catch (error) {
      Alert.alert('更新失败', getApiErrorMessage(error, '无法更新植物位置，请重试'));
    } finally {
      setSavingLocation(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleteError('');
    setDeleting(true);
    try {
      if (deviceCode) {
        try {
          await unbindDevice(deviceCode);
        } catch {
          setDeleteError('花盆解绑失败，植物未删除，请稍后重试。');
          return;
        }
        setPlant(current => current && { ...current, device_code: null });
        setDeviceView(undefined);
        setDeviceLoading(false);
      }
      await deleteMyPlant(plantId);
      setShowDelete(false);
      onGoBack?.();
    } catch (error) {
      setDeleteError(deviceCode ? '花盆已解绑，但植物删除失败，可重试删除。' : getApiErrorMessage(error, '无法删除植物'));
    } finally {
      setDeleting(false);
    }
  };

  const resetForm = () => {
    setCareType('watering');
    setCareNotes('');
    setGrowthHeight('');
    setGrowthLeafCount('');
    setGrowthDescription('');
    setHealthStatus('good');
    setPestInfo('');
    setTreatment('');
  };

  const getCareTypeLabel = (type: string) => {
    return careTypes.find(c => c.value === type)?.label || type;
  };

  const getHealthStatusConfig = (status: string) => {
    return healthStatuses.find(h => h.value === status) || healthStatuses[0];
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={onGoBack} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="返回花园">
        <Icons.ChevronLeft size={23} color={gardenPalette.ink} />
      </TouchableOpacity>
      <Text style={styles.headerTitle} accessibilityRole="header">花盆详情</Text>
      {plant ? (
        <TouchableOpacity onPress={() => setShowMenu(show => !show)} style={styles.headerButton} accessibilityState={{ expanded: showMenu }} accessibilityRole="button" accessibilityLabel="更多操作">
          <Icon name="more" size={22} color={gardenPalette.ink} />
        </TouchableOpacity>
      ) : <View style={styles.headerButton} />}
    </View>
  );

  if (!plant) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.loadingContainer}>
          {loadError ? (
            <>
              <Text style={styles.emptyText}>{loadError}</Text>
              {plantId ? <TouchableOpacity onPress={loadData} style={styles.addRecordButton} accessibilityRole="button">
                <Text style={styles.addRecordText}>重新加载</Text>
              </TouchableOpacity> : null}
            </>
          ) : <ActivityIndicator accessibilityLabel="正在加载花盆详情" color={gardenPalette.accentInk} />}
        </View>
      </SafeAreaView>
    );
  }

  const view = deviceView?.key === deviceCode ? deviceView : undefined;
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {header}
      {showMenu ? (
        <View style={styles.menu}>
          {deviceCode ? (
            <TouchableOpacity style={styles.menuItem} onPress={() => { setShowMenu(false); setShowQr(true); }} accessibilityRole="button">
              <Icons.Grid size={18} color={gardenPalette.ink} />
              <Text style={styles.menuText}>查看花盆二维码</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.menuItem} onPress={() => { setShowMenu(false); setDeleteError(''); setShowDelete(true); }} accessibilityRole="button">
            <Icons.Trash2 size={18} color={gardenPalette.alert} />
            <Text style={[styles.menuText, styles.destructiveText]}>删除植物</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <ScrollView style={styles.content} contentContainerStyle={styles.contentSpacing} showsVerticalScrollIndicator={false}>
        <View style={styles.panel}>
          <GardenPotHero plant={plant} view={view} detail loading={!!deviceCode && deviceLoading} />
          <View style={styles.locationSection}>
            <Text style={styles.locationTitle}>摆放位置</Text>
            <View style={styles.locationChips}>
              {Object.entries(gardenLocations).map(([value, label]) => {
                const selected = (plant.location || 'other') === value;
                return (
                  <TouchableOpacity
                    key={value}
                    onPress={() => handleLocationChange(value)}
                    disabled={savingLocation}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: savingLocation }}
                    style={[styles.locationChip, selected && styles.locationChipActive]}
                  >
                    <Text style={[styles.locationChipText, selected && styles.locationChipTextActive]} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <View style={styles.panel}>
          <GardenPotSensors view={view} detail loading={!!deviceCode && deviceLoading} />
        </View>

        <View style={styles.archiveHeading}>
          <View style={styles.archiveIcon}><Icons.ClipboardList size={20} color={gardenPalette.accentInk} /></View>
          <View style={styles.archiveCopy}>
            <Text style={styles.sectionTitle} accessibilityRole="header">养护档案</Text>
            <Text style={styles.sectionSubtitle}>记录日常养护与植物变化</Text>
          </View>
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {recordTabs.map(({ value, label }) => {
            const selected = activeTab === value;
            return (
              <TouchableOpacity key={value} onPress={() => setActiveTab(value)} style={[styles.tab, selected && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected }}>
                <Text style={[styles.tabText, selected && styles.tabTextActive]} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 养护记录 Tab */}
        {activeTab === 'care' && (
          <View style={styles.tabContent}>
            <TouchableOpacity
              onPress={() => {
                setAddType('care');
                setShowAddModal(true);
              }}
              style={styles.addRecordButton}
              accessibilityRole="button"
            >
              <Icons.Plus size={18} color={gardenPalette.accentInk} />
              <Text style={styles.addRecordText}>添加养护记录</Text>
            </TouchableOpacity>

            {careRecords.length === 0 ? (
              <Text style={styles.emptyText}>暂无养护记录</Text>
            ) : (
              careRecords.map(record => (
                <View key={record.id} style={styles.recordCard}>
                  <View style={styles.recordHeader}>
                    <Text style={styles.recordType}>{getCareTypeLabel(record.care_type)}</Text>
                    <Text style={styles.recordDate}>
                      {safeFormatDate(record.created_at)}
                    </Text>
                  </View>
                  {record.notes && <Text style={styles.recordNotes}>{record.notes}</Text>}
                </View>
              ))
            )}
          </View>
        )}

        {/* 生长记录 Tab */}
        {activeTab === 'growth' && (
          <View style={styles.tabContent}>
            <TouchableOpacity
              onPress={() => {
                setAddType('growth');
                setShowAddModal(true);
              }}
              style={styles.addRecordButton}
              accessibilityRole="button"
            >
              <Icons.Plus size={18} color={gardenPalette.accentInk} />
              <Text style={styles.addRecordText}>添加生长记录</Text>
            </TouchableOpacity>

            {growthRecords.length === 0 ? (
              <Text style={styles.emptyText}>暂无生长记录</Text>
            ) : (
              growthRecords.map(record => (
                <View key={record.id} style={styles.recordCard}>
                  <View style={styles.recordHeader}>
                    <Text style={styles.recordDate}>
                      {safeFormatDate(record.record_date)}
                    </Text>
                  </View>
                  <View style={styles.growthStats}>
                    {record.height && (
                      <Text style={styles.growthStat}>高度: {record.height}cm</Text>
                    )}
                    {record.leaf_count && (
                      <Text style={styles.growthStat}>叶数: {record.leaf_count}</Text>
                    )}
                    {record.flower_count && (
                      <Text style={styles.growthStat}>花苞: {record.flower_count}</Text>
                    )}
                  </View>
                  {record.description && (
                    <Text style={styles.recordNotes}>{record.description}</Text>
                  )}
                </View>
              ))
            )}
          </View>
        )}

        {/* 健康记录 Tab */}
        {activeTab === 'health' && (
          <View style={styles.tabContent}>
            <TouchableOpacity
              onPress={() => {
                setAddType('health');
                setShowAddModal(true);
              }}
              style={styles.addRecordButton}
              accessibilityRole="button"
            >
              <Icons.Plus size={18} color={gardenPalette.accentInk} />
              <Text style={styles.addRecordText}>添加健康记录</Text>
            </TouchableOpacity>

            {healthRecords.length === 0 ? (
              <Text style={styles.emptyText}>暂无健康记录</Text>
            ) : (
              healthRecords.map(record => {
                const statusConfig = getHealthStatusConfig(record.health_status);
                return (
                  <View key={record.id} style={styles.recordCard}>
                    <View style={styles.recordHeader}>
                      <View style={[styles.statusBadge, { backgroundColor: statusConfig.color }]}>
                        <Text style={styles.statusBadgeText} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{statusConfig.label}</Text>
                      </View>
                      <Text style={styles.recordDate}>
                        {safeFormatDate(record.created_at)}
                      </Text>
                    </View>
                    {record.pest_info && (
                      <Text style={styles.recordNotes}>病虫害: {record.pest_info}</Text>
                    )}
                    {record.treatment && (
                      <Text style={styles.recordNotes}>治疗措施: {record.treatment}</Text>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      <DeviceQrModal visible={showQr && !!deviceCode} code={deviceCode || ''} plantName={plant.plant_name} onClose={() => setShowQr(false)} />

      <Modal visible={showDelete} transparent animationType="fade" onRequestClose={() => { if (!deleting) setShowDelete(false); }}>
        <View style={styles.modalOverlay}>
          <SafeAreaView edges={['bottom']} style={styles.modalContent} accessibilityViewIsModal>
            <Text style={styles.modalTitle} accessibilityRole="header">确认删除植物？</Text>
            <Text style={styles.deleteMessage}>{deviceCode
              ? '这盆植物的养护记录会删除，花盆设备将解绑。历史传感器读数会保留。'
              : '这盆植物的养护记录会删除。'}</Text>
            {deleteError ? <Text accessibilityRole="alert" style={[styles.deleteMessage, styles.destructiveText]}>{deleteError}</Text> : null}
            <View style={styles.deleteActions}>
              <TouchableOpacity style={[styles.addRecordButton, styles.deleteAction]} disabled={deleting} onPress={() => setShowDelete(false)} accessibilityRole="button">
                <Text style={styles.addRecordText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.addRecordButton, styles.deleteAction, styles.deleteConfirm]} disabled={deleting} onPress={handleDelete} accessibilityRole="button">
                <Text style={styles.submitButtonText}>{deleting ? '正在删除…' : '确认删除'}</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {/* 添加记录弹窗 */}
      <Modal visible={showAddModal} animationType="slide" transparent onRequestClose={() => setShowAddModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                添加{addType === 'care' ? '养护' : addType === 'growth' ? '生长' : '健康'}记录
              </Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="关闭记录表单">
                <Icons.X size={22} color={gardenPalette.ink} />
              </TouchableOpacity>
            </View>

            {/* 养护记录表单 */}
            {addType === 'care' && (
              <>
                <Text style={styles.inputLabel}>养护类型</Text>
                <View style={styles.typeChips}>
                  {careTypes.map(type => (
                    <TouchableOpacity
                      key={type.value}
                      onPress={() => setCareType(type.value)}
                      style={[styles.typeChip, careType === type.value && styles.typeChipActive]}
                    >
                      <Text style={[styles.typeChipText, careType === type.value && styles.typeChipTextActive]}>
                        {type.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.inputLabel}>备注</Text>
                <TextInput
                  value={careNotes}
                  onChangeText={setCareNotes}
                  placeholder="可选备注"
                  style={styles.input}
                  multiline
                />
                <TouchableOpacity onPress={handleAddCareRecord} style={styles.submitButton}>
                  <Text style={styles.submitButtonText}>保存</Text>
                </TouchableOpacity>
              </>
            )}

            {/* 生长记录表单 */}
            {addType === 'growth' && (
              <>
                <Text style={styles.inputLabel}>高度 (cm)</Text>
                <TextInput
                  value={growthHeight}
                  onChangeText={setGrowthHeight}
                  placeholder="可选"
                  keyboardType="numeric"
                  style={styles.input}
                />
                <Text style={styles.inputLabel}>叶数</Text>
                <TextInput
                  value={growthLeafCount}
                  onChangeText={setGrowthLeafCount}
                  placeholder="可选"
                  keyboardType="numeric"
                  style={styles.input}
                />
                <Text style={styles.inputLabel}>描述</Text>
                <TextInput
                  value={growthDescription}
                  onChangeText={setGrowthDescription}
                  placeholder="可选描述"
                  style={styles.input}
                  multiline
                />
                <TouchableOpacity onPress={handleAddGrowthRecord} style={styles.submitButton}>
                  <Text style={styles.submitButtonText}>保存</Text>
                </TouchableOpacity>
              </>
            )}

            {/* 健康记录表单 */}
            {addType === 'health' && (
              <>
                <Text style={styles.inputLabel}>健康状态</Text>
                <View style={styles.typeChips}>
                  {healthStatuses.map(status => (
                    <TouchableOpacity
                      key={status.value}
                      onPress={() => setHealthStatus(status.value)}
                      style={[
                        styles.typeChip,
                        healthStatus === status.value && { backgroundColor: status.color },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeChipText,
                          healthStatus === status.value && styles.typeChipTextActive,
                        ]}
                      >
                        {status.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.inputLabel}>病虫害信息</Text>
                <TextInput
                  value={pestInfo}
                  onChangeText={setPestInfo}
                  placeholder="可选"
                  style={styles.input}
                />
                <Text style={styles.inputLabel}>治疗措施</Text>
                <TextInput
                  value={treatment}
                  onChangeText={setTreatment}
                  placeholder="可选"
                  style={styles.input}
                />
                <TouchableOpacity onPress={handleAddHealthRecord} style={styles.submitButton}>
                  <Text style={styles.submitButtonText}>保存</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: gardenPalette.background },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  headerTitle: { ...typography.title, flex: 1, textAlign: 'center', color: gardenPalette.ink },
  headerButton: { width: 44, height: 44, borderRadius: borderRadius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: gardenPalette.wash },
  content: { flex: 1 },
  contentSpacing: { paddingHorizontal: 16, paddingTop: 5, paddingBottom: 24, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
  panel: { backgroundColor: gardenPalette.surface, borderRadius: 22, borderWidth: 1, borderColor: gardenPalette.line, overflow: 'hidden' },
  locationSection: { paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  locationTitle: { fontSize: typography.label.fontSize, fontWeight: fontWeight.bold, color: gardenPalette.ink },
  locationChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  locationChip: { paddingHorizontal: 9, minHeight: 44, justifyContent: 'center', borderRadius: 11, backgroundColor: gardenPalette.background },
  locationChipActive: { backgroundColor: gardenPalette.accent },
  locationChipText: { fontSize: typography.label.fontSize, color: gardenPalette.accentInk, fontWeight: fontWeight.semibold },
  locationChipTextActive: { color: colors.white },
  archiveHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  archiveCopy: { flex: 1, gap: 2 },
  archiveIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: gardenPalette.wash },
  sectionTitle: { ...typography.title, fontWeight: fontWeight.bold, color: gardenPalette.ink },
  sectionSubtitle: { fontSize: typography.label.fontSize, color: gardenPalette.muted },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: borderRadius.control, backgroundColor: gardenPalette.wash },
  tab: { flex: 1, minHeight: 44, paddingHorizontal: 4, justifyContent: 'center', alignItems: 'center', borderRadius: 10 },
  tabActive: { backgroundColor: gardenPalette.surface },
  tabText: { fontSize: typography.label.fontSize, textAlign: 'center', color: gardenPalette.muted },
  tabTextActive: { color: gardenPalette.accentInk, fontWeight: fontWeight.bold },
  tabContent: { gap: 8 },
  addRecordButton: { minHeight: 44, padding: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, backgroundColor: gardenPalette.wash },
  addRecordText: { color: gardenPalette.accentInk, fontWeight: fontWeight.bold },
  emptyText: { textAlign: 'center', color: gardenPalette.muted, paddingVertical: spacing.lg },
  recordCard: { borderWidth: 1, borderColor: gardenPalette.line, backgroundColor: gardenPalette.surface, borderRadius: borderRadius.control, padding: 12 },
  recordHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  recordType: { fontSize: typography.body.fontSize, fontWeight: fontWeight.bold, color: gardenPalette.ink },
  recordDate: { fontSize: typography.label.fontSize, color: gardenPalette.muted },
  recordNotes: { fontSize: typography.body.fontSize, color: gardenPalette.muted, marginTop: spacing.xs },
  growthStats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  growthStat: { fontSize: typography.body.fontSize, color: colors['text-secondary'] },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: 8 },
  statusBadgeText: { fontSize: typography.label.fontSize, color: colors.white },
  modalOverlay: { flex: 1, backgroundColor: alpha(palette.black, 0.5), justifyContent: 'flex-end' },
  modalContent: { backgroundColor: gardenPalette.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg },
  menu: { alignSelf: 'flex-end', marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 6, backgroundColor: gardenPalette.surface, borderWidth: 1, borderColor: gardenPalette.line, borderRadius: borderRadius.control },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, borderRadius: 12 },
  menuText: { color: gardenPalette.ink, fontSize: typography.body.fontSize, fontWeight: fontWeight.semibold, flexShrink: 1 },
  destructiveText: { color: gardenPalette.alert },
  deleteMessage: { color: gardenPalette.muted, fontSize: typography.body.fontSize, lineHeight: typography.body.lineHeight, marginTop: 8 },
  deleteActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  deleteAction: { flex: 1 },
  deleteConfirm: { backgroundColor: gardenPalette.alert },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  modalTitle: { ...typography.subhead, fontWeight: fontWeight.bold, color: gardenPalette.ink, flexShrink: 1 },
  inputLabel: { fontSize: typography.body.fontSize, color: colors['text-secondary'], marginBottom: spacing.xs, marginTop: spacing.sm },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.md, color: colors.text, marginBottom: spacing.sm },
  typeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  typeChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 20, backgroundColor: colors.background },
  typeChipActive: { backgroundColor: gardenPalette.accent },
  typeChipText: { fontSize: typography.body.fontSize, color: colors['text-secondary'] },
  typeChipTextActive: { color: colors.white },
  submitButton: { backgroundColor: gardenPalette.accent, paddingVertical: spacing.md, borderRadius: 12, alignItems: 'center', marginTop: spacing.lg },
  submitButtonText: { color: colors.white, fontSize: typography.bodyLarge.fontSize, fontWeight: fontWeight.semibold },
});
