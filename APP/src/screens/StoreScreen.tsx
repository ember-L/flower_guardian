import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  ScrollView,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  addToCart,
  getProductCategories,
  getProducts,
  Product,
} from '../services/storeService';
import { API_BASE_URL } from '../services/config';
import {
  colors,
  spacing,
  shadows,
  alpha,
  palette,
  borderRadius,
  fontSize,
  typography,
  fontWeight,
  touchTarget,
} from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import { Icon, Icons } from '../components/Icon';
import { TabHero } from '../components/TabHero';
import { SkeletonBlock } from '../components/Skeleton';
import { toAbsoluteUrl } from '../utils/media';
import { getApiErrorMessage } from '../utils/resilience';
import {
  ALL_CATEGORY,
  SORT_OPTIONS,
  SortKey,
  buildCategoryOptions,
  filterProducts,
  formatPrice,
  parseTags,
  sortProducts,
  stockInfo,
} from '../utils/storeCatalog';

interface StoreScreenProps extends Partial<NavigationProps> {}

type LoadState = 'loading' | 'ready' | 'error';

/** 商品流的版心与列数：640 上限居中（The 640 Rule），列宽固定两列，靠卡宽而不是列数适配宽度。 */
const MAX_CONTENT_WIDTH = 640;
const GRID_GAP = 12;
const COLUMNS = 2;
/** 图片右下角的加购圆钮：视觉 34，命中区靠 hitSlop 补到 50。 */
const FAB_SIZE = 34;
const FAB_INSET = 10;

export function StoreScreen({ onNavigate, isLoggedIn, onRequireLogin }: StoreScreenProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([ALL_CATEGORY]);
  const [state, setState] = useState<LoadState>('loading');
  const [errorText, setErrorText] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL_CATEGORY);
  const [sort, setSort] = useState<SortKey>('recommend');
  const [addingId, setAddingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const latestProductRequest = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;

  const { width: windowWidth } = useWindowDimensions();
  const viewport = Math.max(windowWidth || 375, 320);
  const frameWidth = Math.min(viewport, MAX_CONTENT_WIDTH);
  const gridWidth = frameWidth - spacing.lg * 2;
  const cardWidth = (gridWidth - GRID_GAP) / 2;
  const imageHeight = Math.min(Math.round(cardWidth * 0.82), 200);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' = 'ok') => {
    setToast({ text, tone });
    Animated.timing(toastOpacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastOpacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setToast(null));
    }, 2200);
  }, [toastOpacity]);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const loadProducts = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    const request = ++latestProductRequest.current;
    if (mode === 'initial') setState('loading');
    try {
      const [list, cats] = await Promise.all([
        getProducts({ sort }),
        getProductCategories().catch(() => [] as string[]),
      ]);
      if (request !== latestProductRequest.current) return;
      setProducts(list);
      setCategories(buildCategoryOptions(cats));
      setErrorText('');
      setState('ready');
    } catch (error) {
      if (request !== latestProductRequest.current) return;
      setErrorText(getApiErrorMessage(error, '商品加载失败，请检查网络后重试'));
      setState('error');
    } finally {
      if (request === latestProductRequest.current) setRefreshing(false);
    }
  }, [sort]);

  useEffect(() => {
    loadProducts('initial');
  }, [loadProducts]);

  const visibleProducts = useMemo(
    () => sortProducts(filterProducts(products, { category, search }), sort),
    [products, category, search, sort],
  );

  const navigateToDetail = (productId: number) => {
    if (onNavigate) {
      onNavigate('StoreDetail', { productId });
    } else if (onRequireLogin) {
      onRequireLogin();
    }
  };

  const navigateToCart = () => {
    if (onNavigate) {
      onNavigate('Cart');
    } else if (onRequireLogin) {
      onRequireLogin();
    }
  };

  const navigateToOrders = () => {
    if (onNavigate) {
      onNavigate('Orders');
    } else if (onRequireLogin) {
      onRequireLogin();
    }
  };

  const handleAddToCart = async (product: Product) => {
    if (!isLoggedIn) {
      if (onRequireLogin) onRequireLogin();
      return;
    }
    if (addingId !== null) return;
    setAddingId(product.id);
    try {
      await addToCart(product.id, 1);
      showToast(`已加入购物车 · ${product.name}`, 'ok');
    } catch (error) {
      showToast(getApiErrorMessage(error, '加入购物车失败'), 'warn');
    } finally {
      setAddingId(null);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadProducts('refresh');
  }, [loadProducts]);

  const renderProduct = ({ item }: { item: Product }) => {
    const stock = stockInfo(item.stock);
    const tags = parseTags(item.tags).slice(0, 2);
    const soldOut = stock.tone === 'out';
    const adding = addingId === item.id;
    return (
      <View style={[styles.productCard, { width: cardWidth }]}>
        <TouchableOpacity
          style={styles.cardBody}
          onPress={() => navigateToDetail(item.id)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}，${formatPrice(item.price)} 元，${stock.text}`}
        >
          <View style={styles.imageWrap}>
            <Image
              source={{ uri: toAbsoluteUrl(API_BASE_URL, item.image_url) || undefined }}
              style={[styles.productImage, { height: imageHeight }]}
              resizeMode="cover"
            />
            {soldOut && (
              <View style={styles.soldOutBadge}>
                <Text style={styles.soldOutText}>缺货</Text>
              </View>
            )}
          </View>
          <View style={styles.productInfo}>
            <Text style={styles.productName} numberOfLines={2}>
              {item.name}
            </Text>
            <View style={styles.tagRow}>
              {tags.map((tag) => (
                <Text key={tag} style={styles.tag} numberOfLines={1}>{tag}</Text>
              ))}
            </View>
            <View style={styles.priceRow}>
              <Text style={styles.productPrice}>¥{formatPrice(item.price)}</Text>
              <Text
                style={[styles.productStock, stock.tone === 'low' && styles.productStockLow]}
                numberOfLines={1}
              >
                {stock.text}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* 加购从整宽胶囊收成图片角上的圆钮：一屏不再有十几个粉色长条，卡片也矮了一行。 */}
        <TouchableOpacity
          style={[styles.addFab, { top: imageHeight - FAB_SIZE - FAB_INSET }, soldOut && styles.addFabDisabled]}
          onPress={() => handleAddToCart(item)}
          disabled={soldOut || adding}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={soldOut ? `${item.name} 暂时缺货` : `把 ${item.name} 加入购物车`}
          accessibilityState={{ disabled: soldOut || adding }}
        >
          {adding ? (
            <ActivityIndicator size="small" color={colors.primaryInk} />
          ) : (
            <Icons.Plus size={16} color={soldOut ? colors['text-tertiary'] : colors.text} />
          )}
        </TouchableOpacity>
      </View>
    );
  };

  const renderEmpty = () => {
    if (state === 'loading') return <SkeletonGrid imageHeight={imageHeight} />;
    if (state === 'error') {
      return (
        <View style={styles.stateBox}>
          <Icons.AlertCircle size={40} color={colors['text-tertiary']} />
          <Text style={styles.stateTitle}>没能加载商品</Text>
          <Text style={styles.stateHint}>{errorText}</Text>
          <TouchableOpacity style={styles.stateBtn} onPress={() => loadProducts('initial')} accessibilityRole="button">
            <Icons.RefreshCw size={16} color={colors.white} />
            <Text style={styles.stateBtnText}>重新加载</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (search.trim() || category !== ALL_CATEGORY) {
      return (
        <View style={styles.stateBox}>
          <Icons.Search size={40} color={colors['text-tertiary']} />
          <Text style={styles.stateTitle}>没有匹配的商品</Text>
          <Text style={styles.stateHint}>换个关键词，或把分类切回「全部」</Text>
          <TouchableOpacity
            style={styles.stateBtnGhost}
            onPress={() => { setSearch(''); setCategory(ALL_CATEGORY); }}
            accessibilityRole="button"
          >
            <Text style={styles.stateBtnGhostText}>清空筛选</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.stateBox}>
        <Icons.ShoppingCart size={40} color={colors['text-tertiary']} />
        <Text style={styles.stateTitle}>货架还空着</Text>
        <Text style={styles.stateHint}>商品上架后会出现在这里</Text>
        <TouchableOpacity style={styles.stateBtnGhost} onPress={onRefresh} accessibilityRole="button">
          <Text style={styles.stateBtnGhostText}>刷新看看</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* 宽屏上粉色底通栏、内容仍收在版心：全宽只给背景色（The 640 Rule）。 */}
      <View style={styles.heroBleed}>
        <View style={styles.heroInner}>
          <TabHero
            title="植物商城"
            subtitle="植物与养护用品"
            icon={Icons.Leaf}
            actions={[
              { label: '我的订单', icon: Icons.FileText, onPress: navigateToOrders },
              { label: '购物车', icon: Icons.ShoppingCart, onPress: navigateToCart },
            ]}
          />
        </View>
      </View>

      <View style={styles.frame}>
        <View style={styles.searchContainer}>
          <View style={styles.searchIcon}>
            <Icons.Search size={16} color={colors.primaryInk} />
          </View>
          <TextInput
            style={styles.searchInput}
            placeholder="搜索商品或卖点"
            value={search}
            onChangeText={setSearch}
            placeholderTextColor={colors['text-tertiary']}
            returnKeyType="search"
            accessibilityLabel="搜索商品"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} style={styles.clearBtn} accessibilityRole="button" accessibilityLabel="清空搜索">
              <Icons.X size={16} color={colors['text-tertiary']} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chipRow}
        >
          {categories.map((item) => {
            const active = item === category;
            return (
              <TouchableOpacity
                key={item}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setCategory(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`分类 ${item}`}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.sortRow}>
          <Text style={styles.resultCount} accessibilityLiveRegion="polite">
            {state === 'ready' ? `${visibleProducts.length} 件商品` : ' '}
          </Text>
          <View style={styles.sortOptions}>
            {SORT_OPTIONS.map((option) => {
              const isPrice = option.key === 'price_asc';
              const active = option.key === sort || (isPrice && sort === 'price_desc');
              return (
                <TouchableOpacity
                  key={option.key}
                  onPress={() => setSort(current => isPrice && current === 'price_asc' ? 'price_desc' : option.key)}
                  style={styles.sortItem}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={isPrice && active ? (sort === 'price_asc' ? '价格升序' : '价格降序') : option.label}
                  accessibilityHint={isPrice ? '切换价格排序方向' : undefined}
                >
                  <Text style={[styles.sortText, active && styles.sortTextActive]}>{option.label}</Text>
                  {isPrice && (
                    <View style={styles.sortArrows}>
                      <Icon name="arrow-up" size={12} color={sort === 'price_asc' ? colors.primaryInk : colors['text-tertiary']} />
                      <Icon name="arrow-down" size={12} color={sort === 'price_desc' ? colors.primaryInk : colors['text-tertiary']} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <FlatList
          data={visibleProducts}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={renderProduct}
          keyExtractor={(item) => item.id.toString()}
          numColumns={COLUMNS}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={renderEmpty}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
          ListFooterComponent={
            state === 'ready' && visibleProducts.length > 0 ? (
              <Text style={styles.footerHint}>下拉可以刷新商品</Text>
            ) : null
          }
        />
      </View>

      {toast && (
        <Animated.View style={[styles.toast, toast.tone === 'warn' && styles.toastWarn, { opacity: toastOpacity }]}>
          <Text style={styles.toastText}>{toast.text}</Text>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

function SkeletonGrid({ imageHeight }: { imageHeight: number }) {
  return (
    <View style={styles.skeletonGrid}>
      {[0, 1, 2, 3].map((key) => (
        <View key={key} style={styles.skeletonCard}>
          <SkeletonBlock style={[styles.skeletonImage, { height: imageHeight }]} />
          <View style={styles.skeletonBody}>
            <SkeletonBlock style={{ height: 14, width: '86%' }} />
            <SkeletonBlock style={{ height: 12, width: '56%' }} />
            <SkeletonBlock style={{ height: 16, width: '40%' }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  heroBleed: {
    backgroundColor: palette.roseWash,
    borderBottomLeftRadius: borderRadius.xxl,
    borderBottomRightRadius: borderRadius.xxl,
    overflow: 'hidden',
  },
  heroInner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  // The 640 Rule：内容在宽屏上不铺满，居中成一条竖排的版心。
  frame: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },

  // ── 工具条：搜索、分类、排序 ──────────────────────────────
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  searchIcon: { alignItems: 'center', justifyContent: 'center' },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: touchTarget.comfortable,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...typography.body,
    color: colors.text,
  },
  clearBtn: { minHeight: touchTarget.comfortable, width: touchTarget.comfortable, alignItems: 'center', justifyContent: 'center' },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chipRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: 'center' },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: touchTarget.comfortable,
    borderRadius: borderRadius.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: palette.roseWash, borderColor: colors.primaryInk },
  chipText: { ...typography.label, color: colors['text-secondary'] },
  chipTextActive: { color: colors.primaryInk, fontWeight: fontWeight.semibold },
  sortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  resultCount: { ...typography.caption, color: colors['text-secondary'] },
  sortOptions: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm },
  sortItem: { minHeight: touchTarget.comfortable, minWidth: touchTarget.comfortable, paddingHorizontal: spacing.xs, paddingVertical: spacing.sm, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  sortArrows: { flexDirection: 'row' },
  sortText: { ...typography.label, color: colors['text-secondary'] },
  sortTextActive: { color: colors.primaryInk, fontWeight: fontWeight.semibold },

  // ── 商品流 ──────────────────────────────────────────────
  listContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: 100 },
  // alignItems: stretch 让同一排的卡片等高，价格才会落在同一条基线上。
  columnWrapper: { gap: GRID_GAP, marginBottom: GRID_GAP, alignItems: 'stretch' },
  productCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  imageWrap: { position: 'relative' },
  productImage: { width: '100%', backgroundColor: colors.background },
  soldOutBadge: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.sm,
    backgroundColor: alpha(palette.black, 0.55),
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  soldOutText: { color: colors.white, fontSize: typography.caption.fontSize },

  cardBody: { flexGrow: 1 },
  productInfo: { flexGrow: 1, paddingHorizontal: spacing.md, paddingTop: spacing.sm + 2, paddingBottom: spacing.md, gap: spacing.xs },
  productName: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    lineHeight: typography.body.lineHeight,
  },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, alignItems: 'center' },
  tag: {
    fontSize: fontSize.xs,
    color: colors.primaryInk,
    backgroundColor: alpha(colors.primary, 0.08),
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },

  // 价格贴卡片底部：同一排两张卡名字行数不同，价格仍然齐平。
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 'auto',
    paddingTop: spacing.xs,
  },
  productPrice: { fontSize: typography.subhead.fontSize, fontWeight: fontWeight.bold, color: colors.primaryInk },
  productStock: { flexShrink: 1, fontSize: typography.caption.fontSize, color: colors['text-tertiary'] },
  productStockLow: { color: colors.warning },

  // 加购圆钮浮在图片右下角：命中区由 hitSlop 补到 50，视觉上不抢价格的粉。
  addFab: {
    position: 'absolute',
    right: FAB_INSET,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  addFabDisabled: { backgroundColor: colors.background, borderColor: colors.border },

  stateBox: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  stateTitle: { fontSize: typography.bodyLarge.fontSize, fontWeight: fontWeight.semibold, color: colors.text },
  stateHint: { fontSize: typography.label.fontSize, color: colors['text-tertiary'], textAlign: 'center', lineHeight: typography.label.lineHeight },
  stateBtn: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.lg,
    height: touchTarget.minimum,
  },
  stateBtnText: { color: colors.white, fontSize: typography.body.fontSize, fontWeight: fontWeight.semibold },
  stateBtnGhost: {
    marginTop: spacing.sm,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.lg,
    height: touchTarget.minimum,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  stateBtnGhostText: { color: colors['text-secondary'], fontSize: typography.body.fontSize },

  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingTop: spacing.sm, rowGap: GRID_GAP },
  skeletonCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  skeletonImage: { borderRadius: 0 },
  skeletonBody: { padding: spacing.md, gap: spacing.sm },

  footerHint: { textAlign: 'center', color: colors['text-tertiary'], fontSize: typography.label.fontSize, paddingVertical: spacing.lg },

  toast: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: 96,
    maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2,
    alignSelf: 'center',
    backgroundColor: alpha(palette.ink, 0.92),
    borderRadius: borderRadius.lg,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  toastWarn: { backgroundColor: alpha(palette.brandPinkDark, 0.94) },
  toastText: { color: colors.white, fontSize: typography.label.fontSize, textAlign: 'center' },
});
