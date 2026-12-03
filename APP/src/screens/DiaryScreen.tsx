// 养花日记页面 - 美化版
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Text,
  Image,
  ActivityIndicator,
  RefreshControl,
  Pressable,
  FlatList,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Icon } from '../components/Icon';
import { colors, spacing, borderRadius, shadows, duration, touchTarget, alpha, palette, typography, fontWeight } from '../constants/theme';
import { gardenPalette } from '../theme/domain';
import { getDiaries, getMyPlants, deleteDiary, Plant } from '../services/diaryService';
import { deleteMyPlant } from '../services/plantService';
import type { NavigationProps } from '../navigation/AppNavigator';

// 路由由 AppNavigator 注入；沿用仓内惯例，只声明实际需要的字段，其余按需可选
interface DiaryScreenProps extends Partial<NavigationProps> {
  onGoBack: () => void;
  onNavigate: (page: string, params?: any) => void;
}

interface DisplayDiary {
  id: number | string;
  plantName: string;
  date: string;
  dateLabel: string;
  content: string;
  likes: number;
  comments: number;
  compareWithPrevious?: boolean;
  images: string[];
  userPlantId?: number;  // 植物 ID，用于过滤
}

interface EmptyStateProps {
  icon: string;
  title: string;
  subtitle: string;
  actionText?: string;
  onAction?: () => void;
}

const EmptyState: React.FC<EmptyStateProps> = React.memo(({
  icon,
  title,
  subtitle,
  actionText,
  onAction,
}) => (
  <View style={emptyStyles.container}>
    <View style={emptyStyles.iconContainer}>
      <Icon name={icon} size={48} color={colors['text-light']} />
    </View>
    <Text style={emptyStyles.title}>{title}</Text>
    <Text style={emptyStyles.subtitle}>{subtitle}</Text>
    {actionText && onAction && (
      <TouchableOpacity style={emptyStyles.button} onPress={onAction}>
        <Icon name="plus" size={18} color={colors.white} />
        <Text style={emptyStyles.buttonText}>{actionText}</Text>
      </TouchableOpacity>
    )}
  </View>
));

EmptyState.displayName = 'EmptyState';

const emptyStyles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  iconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  title: {
    ...typography.subhead,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: typography.body.fontSize,
    color: colors['text-secondary'],
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.full,
    ...shadows.md,
  },
  buttonText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
});

const formatDate = (dateString: string): { date: string; label: string } => {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return { date: '今天', label: '刚刚' };
  if (diffDays === 1) return { date: '昨天', label: '昨天' };
  if (diffDays === 2) return { date: '前天', label: '前天' };
  if (diffDays < 7) return { date: `${diffDays}天前`, label: `${diffDays}天前` };

  return {
    date: date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' }),
    label: date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' }),
  };
};

export function DiaryScreen({ onGoBack, onNavigate, isLoggedIn, onRequireLogin }: DiaryScreenProps & { isLoggedIn?: boolean; onRequireLogin?: () => void }) {
  const [selectedTab, setSelectedTab] = useState(0);
  const [diaries, setDiaries] = useState<DisplayDiary[]>([]);
  const [allDiaries, setAllDiaries] = useState<DisplayDiary[]>([]);  // 保存原始日记数据
  const [plants, setPlants] = useState<Plant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPlantFilter, setSelectedPlantFilter] = useState<number | null>(null);  // 植物过滤

  // 使用 useFocusEffect 每次页面获得焦点时检查登录状态
  useFocusEffect(
    useCallback(() => {
      if (!isLoggedIn && onRequireLogin) {
        onRequireLogin();
      }
    }, [isLoggedIn, onRequireLogin])
  );

  const loadData = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    try {
      const [plantsData, diariesData] = await Promise.all([
        getMyPlants(),
        getDiaries(),
      ]);

      setPlants(plantsData);

      if (diariesData && diariesData.length > 0) {
        const displayDiaries: DisplayDiary[] = diariesData.map((d) => {
          const dateInfo = formatDate(d.created_at);
          return {
            id: d.id,
            plantName: d.plant_name || '我的植物',
            date: dateInfo.date,
            dateLabel: dateInfo.label,
            content: d.content || '',
            likes: 0,
            comments: 0,
            compareWithPrevious: !!d.height || !!d.leaf_count,
            images: d.images || [],
            userPlantId: d.user_plant_id,  // 保存植物 ID 用于过滤
          };
        });
        setAllDiaries(displayDiaries);
        // 根据当前过滤条件筛选
        filterDiaries(displayDiaries, selectedPlantFilter);
      } else {
        setAllDiaries([]);
        setDiaries([]);
      }
    } catch (error: any) {
      console.error('Failed to load diaries:', error);
      // 401/422 未授权，跳转到登录页面
      if ((error?.response?.status === 401 || error?.response?.status === 422) && onRequireLogin) {
        onRequireLogin();
      }
      setAllDiaries([]);
      setDiaries([]);
      setPlants([]);
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, selectedPlantFilter]);

  // 根据植物过滤日记
  const filterDiaries = (allDiaryList: DisplayDiary[], plantId: number | null) => {
    if (plantId === null) {
      setDiaries(allDiaryList);
    } else {
      setDiaries(allDiaryList.filter(d => d.userPlantId === plantId));
    }
  };

  // 处理植物过滤变化
  const handlePlantFilterChange = (plantId: number | null) => {
    setSelectedPlantFilter(plantId);
    filterDiaries(allDiaries, plantId);
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleWriteDiary = () => {
    onNavigate('WriteDiary');
  };

  const handleDiaryPress = (diary: DisplayDiary) => {
    if (typeof diary.id === 'number') {
      onNavigate('DiaryDetail', { diaryId: diary.id });
    }
  };

  const handleGrowthRecordPress = (plantId?: number) => {
    onNavigate('GrowthCurve', { preselectedPlantId: plantId });
  };

  const handleDeletePlant = (plant: Plant) => {
    Alert.alert(
      '删除植物',
      `确定要删除"${plant.name}"吗？删除后将无法恢复。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteMyPlant(plant.id);
              setPlants((prev) => prev.filter((p) => p.id !== plant.id));
            } catch (error) {
              console.error('Failed to delete plant:', error);
              Alert.alert('删除失败', '无法删除植物，请稍后重试。');
            }
          },
        },
      ]
    );
  };

  const handleDeleteDiary = (diary: DisplayDiary) => {
    Alert.alert(
      '删除日记',
      '确定要删除这篇日记吗？此操作无法撤销。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            try {
              if (typeof diary.id === 'number') {
                await deleteDiary(diary.id);
                setDiaries((prev) => prev.filter((d) => d.id !== diary.id));
              }
            } catch (error) {
              console.error('Failed to delete diary:', error);
              Alert.alert('删除失败', '无法删除日记，请稍后重试。');
            }
          },
        },
      ]
    );
  };

  const renderDiaryCard = ({ item }: { item: DisplayDiary }) => (
    <Pressable
      style={({ pressed }) => [styles.diaryCard, pressed && styles.diaryCardPressed]}
      onPress={() => handleDiaryPress(item)}
      android_ripple={{ color: colors.primaryLight + '20' }}
    >
      {/* Header */}
      <View style={styles.diaryHeader}>
        <View style={styles.diaryUser}>
          <View style={styles.diaryAvatar}>
            <Icon name="flower2" size={16} color={gardenPalette.plant} />
          </View>
          <View>
            <Text style={styles.diaryPlantName}>{item.plantName}</Text>
            <Text style={styles.diaryDate}>{item.dateLabel}</Text>
          </View>
        </View>
        {item.compareWithPrevious && (
          <View style={styles.growthBadge}>
            <Icon name="trending-up" size={10} color={colors.success} />
            <Text style={styles.growthBadgeText}>新变化</Text>
          </View>
        )}
      </View>

      {/* Content */}
      <Text style={styles.diaryContent} numberOfLines={3}>
        {item.content}
      </Text>

      {/* Images */}
      {item.images && item.images.length > 0 && (
        <View style={styles.imageGallery}>
          {item.images.slice(0, 3).map((uri, index) => (
            uri && typeof uri === 'string' && uri.trim().length > 0 ? (
              <Image
                key={index}
                source={{ uri }}
                style={[
                  styles.galleryImage,
                  item.images.length === 1 && styles.galleryImageSingle,
                ]}
              />
            ) : null
          ))}
          {item.images.length > 3 && (
            <View style={styles.moreImagesOverlay}>
              <Text style={styles.moreImagesText}>+{item.images.length - 3}</Text>
            </View>
          )}
        </View>
      )}

      {/* Footer */}
      <View style={styles.diaryFooter}>
        <View style={styles.statItem}>
          <Icon name="heart" size={14} color={colors['text-light']} />
          <Text style={styles.statText}>{item.likes}</Text>
        </View>
        <View style={styles.statItem}>
          <Icon name="message-circle" size={14} color={colors['text-light']} />
          <Text style={styles.statText}>{item.comments}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="分享日记" style={styles.shareButton} onLongPress={() => handleDeleteDiary(item)}>
          <Icon name="share" size={14} color={colors['text-secondary']} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="删除日记" style={styles.deleteButton} onPress={() => handleDeleteDiary(item)}>
          <Icon name="trash" size={14} color={colors.error} />
        </TouchableOpacity>
      </View>
    </Pressable>
  );

  const renderPlantCard = ({ item }: { item: Plant }) => (
    <Pressable
      style={({ pressed }) => [styles.plantCard, pressed && styles.cardPressed]}
      onPress={() => handleGrowthRecordPress(item.id)}
      android_ripple={{ color: colors.primaryLight + '20' }}
    >
      <View style={styles.plantIcon}>
        <Icon name="flower2" size={24} color={gardenPalette.plant} />
      </View>
      <View style={styles.plantInfo}>
        <Text style={styles.plantName}>{item.name}</Text>
        <Text style={styles.plantHint}>点击查看生长曲线</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="删除植物" style={styles.plantDeleteButton} onPress={() => handleDeletePlant(item)}>
        <Icon name="trash" size={18} color={colors.error} />
      </TouchableOpacity>
      <Icon name="chevron-right" size={20} color={colors['text-light']} />
    </Pressable>
  );

  const renderHeader = () => {
    // 获取当前选中的植物名称
    const getCurrentPlantName = () => {
      if (selectedTab === 0 && selectedPlantFilter !== null) {
        const plant = plants.find(p => p.id === selectedPlantFilter);
        return plant?.name || '该植物';
      }
      return null;
    };

    const currentPlantName = getCurrentPlantName();

    return (
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button" accessibilityLabel="返回"
          style={styles.backButton}
          onPress={onGoBack}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Icon name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>
            {selectedTab === 0
              ? currentPlantName || '养花日记'
              : '生长记录'}
          </Text>
          <Text style={styles.headerSubtitle}>
            {selectedTab === 0
              ? currentPlantName ? `记录${currentPlantName}的成长` : '记录植物的成长点滴'
              : '查看植物生长趋势'}
          </Text>
        </View>
        <View style={styles.headerRight}>
          {selectedTab === 0 && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="写日记" style={styles.writeButton} onPress={handleWriteDiary}>
              <Icon name="plus" size={18} color={colors.white} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderTabs = () => (
    <View style={styles.tabsContainer}>
      <View style={styles.tabs}>
        <Pressable
          style={[styles.tab, selectedTab === 0 && styles.tabActive]}
          onPress={() => setSelectedTab(0)}
          android_ripple={{ color: colors.primaryLight + '20', borderless: true }}
        >
          <Icon
            name="book"
            size={16}
            color={selectedTab === 0 ? colors.primary : colors['text-secondary']}
          />
          <Text style={[styles.tabText, selectedTab === 0 && styles.tabTextActive]}>
            我的日记
          </Text>
          {selectedTab === 0 && <View style={styles.tabIndicator} />}
        </Pressable>
        <Pressable
          style={[styles.tab, selectedTab === 1 && styles.tabActive]}
          onPress={() => setSelectedTab(1)}
          android_ripple={{ color: colors.primaryLight + '20', borderless: true }}
        >
          <Icon
            name="trending-up"
            size={16}
            color={selectedTab === 1 ? colors.primary : colors['text-secondary']}
          />
          <Text style={[styles.tabText, selectedTab === 1 && styles.tabTextActive]}>
            生长记录
          </Text>
          {selectedTab === 1 && <View style={styles.tabIndicator} />}
        </Pressable>
      </View>
    </View>
  );

  const renderFloatingButton = () => (
    <TouchableOpacity
      accessibilityRole="button" accessibilityLabel="写日记"
      style={styles.fab}
      onPress={handleWriteDiary}
      activeOpacity={duration.normal / 1000}
    >
      <Icon name="plus" size={24} color={colors.white} />
    </TouchableOpacity>
  );

  // Loading state
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        {renderHeader()}
        {renderTabs()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>加载中...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Tab 0: 我的日记
  if (selectedTab === 0) {
    // 渲染植物过滤标签
    const renderPlantFilter = () => {
      if (plants.length === 0) return null;
      return (
        <View style={styles.plantFilterContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.plantFilterScroll}>
            <TouchableOpacity
              style={[styles.plantFilterChip, selectedPlantFilter === null && styles.plantFilterChipActive]}
              onPress={() => handlePlantFilterChange(null)}
            >
              <Text style={[styles.plantFilterText, selectedPlantFilter === null && styles.plantFilterTextActive]}>
                全部
              </Text>
            </TouchableOpacity>
            {plants.map((plant) => (
              <TouchableOpacity
                key={plant.id}
                style={[styles.plantFilterChip, selectedPlantFilter === plant.id && styles.plantFilterChipActive]}
                onPress={() => handlePlantFilterChange(plant.id)}
              >
                <Text style={[styles.plantFilterText, selectedPlantFilter === plant.id && styles.plantFilterTextActive]}>
                  {plant.name || '植物'}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      );
    };

    return (
      <SafeAreaView style={styles.container}>
        {renderHeader()}
        {renderTabs()}
        {renderPlantFilter()}
        <FlatList
          data={diaries}
          renderItem={renderDiaryCard}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={diaries.length === 0 ? styles.emptyList : styles.list}
          ListEmptyComponent={
            <EmptyState
              icon="book"
              title="暂无日记"
              subtitle="开始记录植物的成长故事"
              actionText="写第一篇日记"
              onAction={handleWriteDiary}
            />
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        />
        {diaries.length > 0 && renderFloatingButton()}
      </SafeAreaView>
    );
  }

  // Tab 1: 生长记录
  return (
    <SafeAreaView style={styles.container}>
      {renderHeader()}
      {renderTabs()}
      <FlatList
        data={plants}
        renderItem={renderPlantCard}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={plants.length === 0 ? styles.emptyList : styles.list}
        ListEmptyComponent={
          <EmptyState
            icon="sprout"
            title="暂无植物"
            subtitle="添加植物后即可记录生长数据"
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    ...typography.subhead,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  headerSubtitle: {
    fontSize: typography.label.fontSize,
    color: colors['text-secondary'],
    marginTop: 2,
  },
  headerRight: {
    width: touchTarget.minimum,
    alignItems: 'flex-end',
  },
  writeButton: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.sm,
  },

  // Tabs
  tabsContainer: {
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: borderRadius.lg,
    padding: spacing.xs,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.xs,
    position: 'relative',
  },
  tabActive: {
    backgroundColor: colors.white,
    ...shadows.sm,
  },
  tabText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.medium,
    color: colors['text-secondary'],
  },
  tabTextActive: {
    color: colors.primaryInk,
    fontWeight: fontWeight.semibold,
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: '50%',
    transform: [{ translateX: -50 }],
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },

  // Plant Filter
  plantFilterContainer: {
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  plantFilterScroll: {
    paddingRight: spacing.md,
  },
  plantFilterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    backgroundColor: colors.background,
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  plantFilterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  plantFilterText: {
    fontSize: typography.label.fontSize,
    color: colors['text-secondary'],
  },
  plantFilterTextActive: {
    color: colors.white,
    fontWeight: fontWeight.semibold,
  },

  // List
  list: {
    padding: spacing.md,
  },
  emptyList: {
    flex: 1,
  },

  // Loading
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: typography.body.fontSize,
    color: colors['text-secondary'],
  },

  // Diary Card
  diaryCard: {
    backgroundColor: colors.white,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadows.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  diaryCardPressed: {
    backgroundColor: colors.background,
  },
  diaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  diaryUser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  diaryAvatar: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    backgroundColor: gardenPalette.wash,
    justifyContent: 'center',
    alignItems: 'center',
  },
  diaryPlantName: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  diaryDate: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
    marginTop: 2,
  },
  growthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.successLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.sm,
  },
  growthBadgeText: {
    fontSize: typography.caption.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.success,
  },
  diaryContent: {
    fontSize: typography.body.fontSize,
    color: colors['text-secondary'],
    lineHeight: typography.body.lineHeight,
    marginBottom: spacing.sm,
  },
  imageGallery: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  galleryImage: {
    width: 80,
    height: 80,
    borderRadius: borderRadius.md,
    backgroundColor: colors.background,
  },
  galleryImageSingle: {
    width: '100%',
    height: 180,
  },
  moreImagesOverlay: {
    position: 'absolute',
    right: 0,
    width: 80,
    height: 80,
    borderRadius: borderRadius.md,
    backgroundColor: alpha(palette.black, 0.5),
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreImagesText: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  diaryFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: spacing.lg,
  },
  statText: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
  shareButton: {
    marginLeft: 'auto',
    padding: spacing.xs,
  },
  deleteButton: {
    padding: spacing.xs,
    marginLeft: spacing.sm,
  },

  // Plant Card
  plantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadows.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardPressed: {
    backgroundColor: colors.background,
  },
  plantIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: gardenPalette.wash,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  plantInfo: {
    flex: 1,
  },
  plantName: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: 2,
  },
  plantHint: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
  plantDeleteButton: {
    padding: spacing.xs,
    marginRight: spacing.xs,
  },

  // FAB
  fab: {
    position: 'absolute',
    bottom: spacing.xl + 60,
    right: spacing.md,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.lg,
    elevation: 8,
  },
});
