// 百科/发现屏幕 - 现代化设计
import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Text, TextInput, ActivityIndicator, Alert, Image, Animated, useWindowDimensions, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icons } from '../components/Icon';
import { TabHero } from '../components/TabHero';
import { colors, spacing, borderRadius, shadows, fontSize, fontWeight, palette, typography, textScale, touchTarget } from '../constants/theme';
import { difficultyColors } from '../theme/domain';
import { NavigationProps } from '../navigation/AppNavigator';
import { getPlants, getPlantCategories, getPopularPlants, Plant, PlantCategory } from '../services/plantService';
import { API_BASE_URL } from '../services/config';
import { IdentifyEntry, IdentifyOutcome } from '../components/IdentifyEntry';
import { findEncyclopediaMatch } from '../utils/encyclopediaMatch';
import { useReducedMotion } from '../utils/resilience';

interface EncyclopediaScreenProps extends Partial<NavigationProps> {}

// 获取完整的图片URL
const getFullImageUrl = (url: string | undefined): string | undefined => {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.startsWith('http')) return trimmed;
  return `${API_BASE_URL}${trimmed}`;
};

const difficultyLevels = [
  { id: '1', name: '入门', color: difficultyColors.beginner, value: 1 },
  { id: '2', name: '初级', color: difficultyColors.elementary, value: 2 },
  { id: '3', name: '中级', color: difficultyColors.intermediate, value: 3 },
  { id: '4', name: '高级', color: difficultyColors.advanced, value: 4 },
  { id: '5', name: '专家', color: difficultyColors.expert, value: 5 },
];

const pitfallsData = [
  { id: '1', title: '浇水过多', desc: '80%的植物死于浇水过多', icon: 'Droplets' },
  { id: '2', title: '光照不当', desc: '喜阳植物放室内会徒长', icon: 'Sun' },
  { id: '3', title: '施肥过度', desc: '薄肥勤施，切忌浓肥', icon: 'Sparkles' },
];

const CATEGORY_ICONS: Record<string, any> = {
  'leaf': Icons.Leaf,
  'sprout': Icons.Sprout,
  'flower2': Icons.Flower2,
  'tree': Icons.Plant,
  'cactus': Icons.Plant,
  'default': Icons.Leaf,
};

// 筛选结果默认只铺 12 张（三列四行）。观叶植物有 31 种，
// 一屏全铺开会把「热门植物」「避坑指南」顶到看不见的地方去。
const RESULTS_PAGE_SIZE = 12;

// 结果卡：图片打底、名称压在图上。按下去整张卡缩到 0.96，
// 松手回弹——这是唯一需要动效的地方，列表本身不动。
function ResultCard({
  plant,
  width,
  careLabel,
  careColor,
  imageFailed,
  reducedMotion,
  onPress,
  onImageError,
}: {
  plant: Plant;
  width: ViewStyle['width'];
  careLabel: string;
  careColor: string;
  imageFailed: boolean;
  reducedMotion: boolean;
  onPress: () => void;
  onImageError: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const press = (toValue: number) => {
    if (reducedMotion) return;
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  };
  const rawImage = plant?.image_url && typeof plant.image_url === 'string' ? plant.image_url.trim() : '';
  const imageUrl = rawImage.length > 0 ? getFullImageUrl(rawImage) : undefined;

  return (
    <Animated.View style={[styles.resultCard, { width }, { transform: [{ scale }] }]}>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        onPressIn={() => press(0.96)}
        onPressOut={() => press(1)}
        accessibilityRole="button"
        accessibilityLabel={`${plant.name}，${plant.category || '植物'}详情`}
      >
        <View style={styles.resultCardMedia}>
          {imageUrl && !imageFailed ? (
            <Image source={{ uri: imageUrl }} style={styles.resultCardImage} onError={onImageError} />
          ) : (
            <View style={styles.resultCardFallback}>
              <Icons.Leaf size={26} color={palette.rose} />
            </View>
          )}
        </View>
        <View style={styles.resultCardBody}>
          <Text style={styles.resultCardName} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{plant.name}</Text>
          <View style={styles.resultCardMetaRow}>
            <View style={[styles.resultCardDot, { backgroundColor: careColor }]} />
            <Text style={styles.resultCardMeta} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{careLabel}</Text>
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

export function EncyclopediaScreen({ onNavigate, currentTab, onTabChange }: EncyclopediaScreenProps) {
  const [plants, setPlants] = useState<Plant[]>([]);
  const [categories, setCategories] = useState<PlantCategory[]>([]);
  const [popularPlants, setPopularPlants] = useState<Plant[]>([]);
  const [browseLoading, setBrowseLoading] = useState(true);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedDifficulty, setSelectedDifficulty] = useState<number | null>(null);
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [resultsError, setResultsError] = useState(false);
  const requestId = useRef(0);
  const { width, fontScale } = useWindowDimensions();
  const resultCardWidth = width < 360 || fontScale > 1.3 ? '48%' : '31%';
  const hasFilter = Boolean(submittedSearch || selectedDifficulty || selectedCategory);
  const [imageErrors, setImageErrors] = useState<Record<number, boolean>>({});
  const [resultTotal, setResultTotal] = useState(0);
  const [showingAll, setShowingAll] = useState(false);
  const reducedMotion = useReducedMotion();
  const gridEnter = useRef(new Animated.Value(1)).current;

  // 展开时让新露出的那几行淡进来：内容到达，而不是页面跳了一下
  useEffect(() => {
    if (!showingAll || reducedMotion) {
      gridEnter.setValue(1);
      return;
    }
    gridEnter.setValue(0.55);
    Animated.timing(gridEnter, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [showingAll, reducedMotion, gridEnter]);

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    try {
      const [categoriesData, popularData] = await Promise.all([
        getPlantCategories(),
        getPopularPlants(10),
      ]);
      setCategories(categoriesData.categories || []);
      setPopularPlants(popularData.items || []);
    } catch (error: any) {
      console.error('加载数据失败:', error);
      const errorMsg = error.response?.data?.detail || error.message || '网络错误';
      Alert.alert('加载失败', `无法获取数据: ${errorMsg}\n\n请检查后端服务是否启动`);
    } finally {
      setBrowseLoading(false);
    }
  };

  const loadPlants = async (params: { category?: string; care_level?: number; search?: string }) => {
    const id = ++requestId.current;
    setResultsLoading(true);
    setResultsError(false);
    setShowingAll(false);
    try {
      // 一次把整类拉全（后端上限 100），前端只渲染前 12 张，
      // 「查看全部」就地展开，不用再打一次网络。
      const data = await getPlants({ limit: 100, ...params });
      if (id === requestId.current) {
        setPlants(data.items);
        setResultTotal(data.total ?? data.items.length);
      }
    } catch {
      if (id === requestId.current) setResultsError(true);
    } finally {
      if (id === requestId.current) setResultsLoading(false);
    }
  };

  const applyFilters = (search: string, category: string | null, difficulty: number | null) => {
    setSubmittedSearch(search);
    setSelectedCategory(category);
    setSelectedDifficulty(difficulty);
    if (search || category || difficulty) {
      void loadPlants({ search: search || undefined, category: category ?? undefined, care_level: difficulty ?? undefined });
    } else {
      requestId.current += 1;
      setPlants([]);
      setResultTotal(0);
      setShowingAll(false);
    }
  };

  const handleSearch = () => applyFilters(searchText.trim(), selectedCategory, selectedDifficulty);
  const handleCategoryPress = (category: string | null) => applyFilters(submittedSearch, category, selectedDifficulty);
  const handleDifficultyPress = (level: number | null) => applyFilters(submittedSearch, selectedCategory, level);

  const handlePlantPress = (plant: Plant) => {
    if (onNavigate) {
      onNavigate('EncyclopediaDetail', { plantId: plant.id });
    }
  };

  // 页头相机识别完，按名字找百科条目；找不到就直说，别把用户丢在原地
  const handleRecognized = async (outcome: IdentifyOutcome) => {
    const match = await findEncyclopediaMatch(outcome.name);
    if (match) {
      handlePlantPress(match);
      return;
    }
    Alert.alert(
      '百科里还没有这条',
      `暂时没有「${outcome.name}」的百科条目，可以换个角度重拍，或到首页把它加入花园。`,
    );
  };

  const getDifficultyName = (level?: number) => {
    if (!level) return '入门';
    const diff = difficultyLevels.find(d => d.value === level);
    return diff?.name || '入门';
  };

  const getDifficultyColor = (level?: number) => {
    if (!level) return difficultyColors.beginner;
    const diff = difficultyLevels.find(d => d.value === level);
    return diff?.color || difficultyColors.beginner;
  };

  const renderCategoryIcon = (iconKey?: string, isSelected?: boolean) => {
    const IconComponent = CATEGORY_ICONS[iconKey || ''] || CATEGORY_ICONS.default;
    return <IconComponent size={24} color={isSelected ? colors.white : palette.roseDeep} />;
  };

  return (
    <SafeAreaView style={styles.container}>
      <TabHero
        title="养护百科"
        subtitle="查找植物与养护方法"
        icon={Icons.BookOpen}
      >
        {/* 拍照识别就是页头右侧的一颗相机图标，和花园的「+」、商城的购物车同一位置 */}
        <IdentifyEntry onRecognized={handleRecognized} />
      </TabHero>

      <ScrollView showsVerticalScrollIndicator={false} style={styles.scrollView} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.content}>
          {/* 搜索与筛选 */}
          <View style={styles.searchContainer}>
            <View style={styles.searchIconWrapper}>
              <Icons.Search size={20} color={colors.primary} />
            </View>
            <TextInput
              placeholder="搜索植物名称"
              placeholderTextColor={colors['text-tertiary']}
              style={styles.searchInput}
              value={searchText}
              onChangeText={setSearchText}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
              accessibilityLabel="搜索植物名称"
            />
            {searchText.length > 0 && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="清除搜索" onPress={() => {
                setSearchText('');
                if (submittedSearch) applyFilters('', selectedCategory, selectedDifficulty);
              }} style={styles.clearButton}>
                <Icons.X size={18} color={colors['text-tertiary']} />
              </TouchableOpacity>
            )}
          </View>

          {/* 难度筛选 - 水平滚动 */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Icons.Activity size={18} color={colors.primary} />
              <Text style={styles.sectionTitle} accessibilityRole="header">难度筛选</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.difficultyContainer}>
              <TouchableOpacity
                style={[
                  styles.difficultyChip,
                  selectedDifficulty === null && styles.difficultyChipActive
                ]}
                activeOpacity={0.7}
                onPress={() => handleDifficultyPress(null)}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedDifficulty === null }}
              >
                <Text style={[
                  styles.difficultyChipText,
                  selectedDifficulty === null && styles.difficultyChipTextActive
                ]}>全部</Text>
              </TouchableOpacity>
              {difficultyLevels.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.difficultyChip,
                    selectedDifficulty === item.value && styles.difficultyChipActive
                  ]}
                  activeOpacity={0.7}
                  onPress={() => handleDifficultyPress(item.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedDifficulty === item.value }}
                >
                  <View style={[styles.difficultyDot, { backgroundColor: item.color }]} />
                  <Text style={[
                    styles.difficultyChipText,
                    selectedDifficulty === item.value && styles.difficultyChipTextActive
                  ]}>{item.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* 植物分类 */}
          <View style={styles.filterSection}>
            <View style={styles.sectionHeaderRow}>
              <Icons.Grid size={18} color={colors.primary} />
              <Text style={styles.sectionTitle} accessibilityRole="header">植物分类</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
              <TouchableOpacity
                style={[
                  styles.categoryCard,
                  selectedCategory === null && styles.categoryCardSelected
                ]}
                activeOpacity={0.8}
                onPress={() => handleCategoryPress(null)}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedCategory === null }}
              >
                <View style={[
                  styles.categoryIconWrapper,
                  selectedCategory === null && styles.categoryIconWrapperActive
                ]}>
                  <Icons.Grid size={24} color={selectedCategory === null ? colors.white : palette.roseDeep} />
                </View>
                <Text style={[
                  styles.categoryName,
                  selectedCategory === null && styles.categoryNameActive
                ]}>全部</Text>
                <Text style={styles.categoryCount}>{categories.reduce((sum, c) => sum + c.count, 0)} 种</Text>
              </TouchableOpacity>
              {categories.map((item) => (
                <TouchableOpacity
                  key={item.value}
                  style={[
                    styles.categoryCard,
                    selectedCategory === item.value && styles.categoryCardSelected
                  ]}
                  activeOpacity={0.8}
                  onPress={() => handleCategoryPress(item.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedCategory === item.value }}
                >
                  <View style={[
                    styles.categoryIconWrapper,
                    selectedCategory === item.value && styles.categoryIconWrapperActive
                  ]}>
                    {renderCategoryIcon(item.icon, selectedCategory === item.value)}
                  </View>
                  <Text style={[
                    styles.categoryName,
                    selectedCategory === item.value && styles.categoryNameActive
                  ]}>{item.name}</Text>
                  <Text style={styles.categoryCount}>{item.count} 种</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* 筛选结果 */}
          {hasFilter && (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Icons.Tag size={18} color={colors.primary} />
                <Text style={styles.sectionTitle} accessibilityRole="header">{submittedSearch ? '搜索结果' : '筛选结果'}</Text>
                {!resultsLoading && !resultsError && (
                  <Text style={styles.categoryCountText} accessibilityLiveRegion="polite">
                    {plants.length < resultTotal ? `${plants.length} / 共 ${resultTotal} 种` : `共 ${resultTotal} 种`}
                  </Text>
                )}
                {!resultsLoading && !resultsError && showingAll && (
                  <TouchableOpacity
                    style={styles.resultToggle}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: true }}
                    onPress={() => setShowingAll(false)}
                  >
                    <Text style={styles.resultToggleText}>收起</Text>
                    <Icons.ChevronUp size={14} color={colors.primaryInk} />
                  </TouchableOpacity>
                )}
              </View>
              {resultsLoading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator color={colors.primary} accessibilityLabel="正在加载植物" />
                </View>
              ) : resultsError ? (
                <TouchableOpacity style={styles.resultRetry} accessibilityRole="button" onPress={() => applyFilters(submittedSearch, selectedCategory, selectedDifficulty)}>
                  <Text style={styles.resultRetryText}>植物列表加载失败，重试</Text>
                </TouchableOpacity>
              ) : plants.length === 0 ? (
                <Text style={styles.resultEmpty}>没有符合条件的植物，请调整搜索词或筛选。</Text>
              ) : (
                <>
                  <Animated.View style={[styles.categoryPlantsGrid, { opacity: gridEnter }]}>
                    {(showingAll ? plants : plants.slice(0, RESULTS_PAGE_SIZE)).map((plant) => (
                      <ResultCard
                        key={plant.id}
                        plant={plant}
                        width={resultCardWidth}
                        careLabel={getDifficultyName(plant.care_level)}
                        careColor={getDifficultyColor(plant.care_level)}
                        imageFailed={Boolean(imageErrors[plant.id])}
                        reducedMotion={reducedMotion}
                        onPress={() => handlePlantPress(plant)}
                        onImageError={() => setImageErrors(prev => ({ ...prev, [plant.id]: true }))}
                      />
                    ))}
                  </Animated.View>
                  {!showingAll && plants.length > RESULTS_PAGE_SIZE && (
                    <TouchableOpacity
                      style={styles.resultMore}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: false }}
                      onPress={() => setShowingAll(true)}
                    >
                      <Text style={styles.resultMoreText}>
                        还有 {plants.length - RESULTS_PAGE_SIZE} 种
                      </Text>
                      <Icons.ChevronDown size={15} color={colors.primaryInk} />
                    </TouchableOpacity>
                  )}
                </>
              )}
            </View>
          )}

          {/* 热门植物 - 横向滚动 */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Icons.Star size={18} color={colors.accent} />
              <Text style={styles.sectionTitle}>热门植物</Text>
              <View style={styles.hotBadge}>
                <Icons.TrendingUp size={12} color={colors.white} />
                <Text style={styles.hotBadgeText}>TOP 10</Text>
              </View>
            </View>
            {browseLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
            ) : popularPlants.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.plantsScrollContent}>
                {popularPlants.slice(0, 10).map((plant, index) => (
                  <TouchableOpacity
                    key={plant.id}
                    style={styles.plantCard}
                    activeOpacity={0.8}
                    onPress={() => handlePlantPress(plant)}
                  >
                    <View style={styles.plantCardRank}>
                      <Text style={styles.plantRankText}>#{index + 1}</Text>
                    </View>
                    <View style={styles.plantImageContainer}>
                      {plant.image_url && typeof plant.image_url === 'string' && plant.image_url.trim().length > 0 && !imageErrors[plant.id] ? (
                        <Image
                          source={{ uri: getFullImageUrl(plant.image_url) }}
                          style={styles.plantImage}
                          onError={() => setImageErrors(prev => ({ ...prev, [plant.id]: true }))}
                        />
                      ) : (
                        <View style={styles.plantImagePlaceholder}>
                          <Icons.Leaf size={32} color={palette.rose} />
                        </View>
                      )}
                    </View>
                    <Text style={styles.plantName} numberOfLines={1}>{plant.name}</Text>
                    <View style={styles.plantMetaRow}>
                      <Text style={styles.plantCategory}>{plant.category || '室内植物'}</Text>
                      <View style={[styles.difficultyBadge, { backgroundColor: getDifficultyColor(plant.care_level) + '20' }]}>
                        <Text style={[styles.difficultyText, { color: getDifficultyColor(plant.care_level) }]}>
                          {getDifficultyName(plant.care_level)}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.emptyContainer}>
                <Icons.FileText size={48} color={colors['text-tertiary']} />
                <Text style={styles.emptyText}>暂无植物数据</Text>
              </View>
            )}
          </View>

          {/* 养护图标说明 */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Icons.Info size={18} color={colors.primary} />
              <Text style={styles.sectionTitle}>养护图标说明</Text>
            </View>
            <View style={styles.legendCard}>
              <View style={styles.legendGrid}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendIcon, { backgroundColor: colors.warning + '20' }]}>
                    <Icons.Sun size={22} color={colors.warning} />
                  </View>
                  <Text style={styles.legendLabel}>喜阳</Text>
                  <Text style={styles.legendDesc}>喜充足光照</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendIcon, { backgroundColor: colors.info + '20' }]}>
                    <Icons.CloudRain size={22} color={colors.info} />
                  </View>
                  <Text style={styles.legendLabel}>喜湿</Text>
                  <Text style={styles.legendDesc}>喜湿润环境</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendIcon, { backgroundColor: palette.roseTint }]}>
                    <Icons.Thermometer size={22} color={palette.roseDeep} />
                  </View>
                  <Text style={styles.legendLabel}>耐寒</Text>
                  <Text style={styles.legendDesc}>耐低温</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendIcon, { backgroundColor: colors.error + '20' }]}>
                    <Icons.AlertCircle size={22} color={colors.error} />
                  </View>
                  <Text style={styles.legendLabel}>有毒</Text>
                  <Text style={styles.legendDesc}>需注意安全</Text>
                </View>
              </View>
            </View>
          </View>

          {/* 避坑指南 */}
          <View style={[styles.section, styles.lastSection]}>
            <View style={styles.pitfallHeader}>
              <View style={styles.pitfallHeaderIcon}>
                <Icons.AlertTriangle size={20} color={colors.white} />
              </View>
              <View>
                <Text style={styles.pitfallTitle}>避坑指南</Text>
                <Text style={styles.pitfallSubtitle}>新手必看，这些坑不要踩</Text>
              </View>
            </View>
            <View style={styles.pitfallsList}>
              {pitfallsData.map((pitfall, index) => (
                <View key={pitfall.id} style={styles.pitfallCard}>
                  <View style={styles.pitfallNumberBadge}>
                    <Text style={styles.pitfallNumber}>{index + 1}</Text>
                  </View>
                  <View style={styles.pitfallContent}>
                    <Text style={styles.pitfallItemTitle}>{pitfall.title}</Text>
                    <Text style={styles.pitfallItemDesc}>{pitfall.desc}</Text>
                  </View>
                  <Icons.ChevronRight size={18} color={colors['text-tertiary']} />
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scrollView: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: spacing.md, paddingBottom: spacing.xxl * 3 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: spacing.lg,
    paddingLeft: spacing.md,
  },
  searchIconWrapper: { alignItems: 'center', justifyContent: 'center' },
  searchInput: { flex: 1, minWidth: 0, minHeight: touchTarget.comfortable, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, ...typography.body, color: colors.text },
  clearButton: { width: touchTarget.comfortable, minHeight: touchTarget.comfortable, alignItems: 'center', justifyContent: 'center' },
  // Section
  section: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  filterSection: { marginTop: spacing.md, paddingHorizontal: spacing.lg },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.subhead,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  // 难度筛选
  difficultyContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  difficultyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.comfortable,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  difficultyChipActive: {
    backgroundColor: palette.roseWash,
    borderColor: colors.primaryInk,
  },
  difficultyChipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors['text-secondary'],
  },
  difficultyChipTextActive: {
    color: colors.primaryInk,
    fontWeight: fontWeight.semibold,
  },
  difficultyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  categoryRow: { flexDirection: 'row', gap: spacing.sm },
  categoryCard: {
    minWidth: 92,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryCardSelected: { backgroundColor: palette.roseWash, borderColor: colors.primaryInk },
  categoryIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    backgroundColor: palette.roseTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  categoryIconWrapperActive: {
    backgroundColor: colors.primaryInk,
  },
  categoryName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.text,
    textAlign: 'center',
  },
  categoryNameActive: {
    color: colors.primaryInk,
    fontWeight: fontWeight.semibold,
  },
  categoryCount: {
    fontSize: fontSize.xs,
    color: colors['text-tertiary'],
    marginTop: 2,
  },
  // 热门植物
  plantsScrollContent: {
    paddingRight: spacing.lg,
    gap: spacing.md,
  },
  plantCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.sm,
    width: 130,
    ...shadows.sm,
    alignItems: 'center',
  },
  plantCardRank: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    zIndex: 1,
  },
  plantRankText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
  plantImageContainer: {
    width: 80,
    height: 80,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    marginTop: spacing.md,
  },
  plantImage: {
    width: '100%',
    height: '100%',
  },
  plantImagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: palette.roseTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plantName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  plantMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  plantCategory: {
    fontSize: fontSize.xs,
    color: colors['text-tertiary'],
    flex: 1,
  },
  difficultyBadge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  difficultyText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  // Loading & Empty
  loadingContainer: {
    padding: spacing.xxl,
    alignItems: 'center',
  },
  emptyContainer: {
    padding: spacing.xxl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: fontSize.md,
    color: colors['text-tertiary'],
    marginTop: spacing.md,
  },
  hotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    marginLeft: 'auto',
    gap: 2,
  },
  hotBadgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
  // 分类植物列表
  resultEmpty: { ...typography.body, color: colors['text-secondary'], paddingVertical: spacing.md },
  resultRetry: { minHeight: touchTarget.comfortable, justifyContent: 'center' },
  resultRetryText: { ...typography.body, color: colors.primaryInk },
  categoryCountText: {
    fontSize: fontSize.sm,
    color: colors['text-tertiary'],
    marginLeft: spacing.xs,
  },
  resultToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginLeft: 'auto',
    minHeight: touchTarget.minimum,
    paddingLeft: spacing.sm,
  },
  resultToggleText: {
    ...typography.label,
    color: colors.primaryInk,
  },
  categoryPlantsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  resultCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    ...shadows.sm,
  },
  resultCardMedia: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: palette.roseTint,
  },
  resultCardImage: {
    width: '100%',
    height: '100%',
  },
  resultCardFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultCardBody: {
    paddingHorizontal: spacing.sm,
    paddingTop: 6,
    paddingBottom: spacing.sm,
    gap: 3,
  },
  resultCardName: {
    ...typography.body,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  resultCardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  // 难度点是唯一带色的东西：入门到专家本来就有颜色语义，不用另造一套
  resultCardDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  resultCardMeta: {
    ...typography.caption,
    color: colors['text-tertiary'],
  },
  // 「还有 N 种」是列表的下沿，不是按钮：一行字加一个箭头，居中
  resultMore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: touchTarget.comfortable,
    marginTop: spacing.sm,
  },
  resultMoreText: {
    ...typography.label,
    color: colors.primaryInk,
  },
  // 图标说明
  legendCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    ...shadows.sm,
  },
  legendGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  legendItem: {
    alignItems: 'center',
  },
  legendIcon: {
    width: 52,
    height: 52,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  legendLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  legendDesc: {
    fontSize: fontSize.xs,
    color: colors['text-tertiary'],
    marginTop: 2,
  },
  // 避坑指南
  pitfallHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  pitfallHeaderIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  pitfallTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  pitfallSubtitle: {
    fontSize: fontSize.sm,
    color: colors['text-tertiary'],
  },
  pitfallsList: {
    gap: spacing.md,
  },
  pitfallCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadows.sm,
  },
  pitfallNumberBadge: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    backgroundColor: colors.error + '15',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  pitfallNumber: {
    color: colors.error,
    fontWeight: fontWeight.bold,
    fontSize: fontSize.sm,
  },
  pitfallContent: {
    flex: 1,
  },
  pitfallItemTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    color: colors.text,
  },
  pitfallItemDesc: {
    fontSize: fontSize.sm,
    color: colors['text-tertiary'],
    marginTop: 2,
  },
  lastSection: {
    marginBottom: spacing.xxl * 2,
  },
});
