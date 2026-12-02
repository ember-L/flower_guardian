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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  addToCart,
  getProductCategories,
  getProducts,
  Product,
} from '../services/storeService';
import { API_BASE_URL } from '../services/config';
import { colors, spacing, shadows, alpha, palette } from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import { Icons } from '../components/Icon';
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
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;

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
    if (mode === 'initial') setState('loading');
    try {
      const [list, cats] = await Promise.all([
        getProducts({ sort }),
        getProductCategories().catch(() => [] as string[]),
      ]);
      setProducts(list);
      setCategories(buildCategoryOptions(cats));
      setErrorText('');
      setState('ready');
    } catch (error) {
      setErrorText(getApiErrorMessage(error, '商品加载失败，请检查网络后重试'));
      setState('error');
    } finally {
      setRefreshing(false);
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
    return (
      <View style={styles.productCard}>
        <TouchableOpacity
          onPress={() => navigateToDetail(item.id)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}，${formatPrice(item.price)} 元，${stock.text}`}
        >
          <View style={styles.imageWrap}>
            <Image
              source={{ uri: toAbsoluteUrl(API_BASE_URL, item.image_url) || undefined }}
              style={styles.productImage}
              resizeMode="cover"
            />
            {soldOut && (
              <View style={styles.soldOutBadge}>
                <Text style={styles.soldOutText}>缺货</Text>
              </View>
            )}
          </View>
          <View style={styles.productInfo}>
            <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
            {tags.length > 0 && (
              <View style={styles.tagRow}>
                {tags.map((tag) => (
                  <Text key={tag} style={styles.tag} numberOfLines={1}>{tag}</Text>
                ))}
              </View>
            )}
            <View style={styles.priceRow}>
              <Text style={styles.productPrice}>¥{formatPrice(item.price)}</Text>
              <Text style={[styles.productStock, stock.tone === 'low' && styles.productStockLow]}>{stock.text}</Text>
            </View>
          </View>
        </TouchableOpacity>
        <View style={styles.addRow}>
          <TouchableOpacity
            style={[styles.addBtn, soldOut && styles.addBtnDisabled]}
            onPress={() => handleAddToCart(item)}
            disabled={soldOut || addingId === item.id}
            accessibilityRole="button"
            accessibilityLabel={`把 ${item.name} 加入购物车`}
            accessibilityState={{ disabled: soldOut || addingId === item.id }}
          >
            {addingId === item.id ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <>
                <Icons.Plus size={14} color={soldOut ? colors['text-tertiary'] : colors.primary} />
                <Text style={[styles.addBtnText, soldOut && styles.addBtnTextDisabled]}>
                  {soldOut ? '暂时缺货' : '加入购物车'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderEmpty = () => {
    if (state === 'loading') return <SkeletonGrid />;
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
      <View style={styles.headerGradient}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>植物商城</Text>
          <View style={styles.headerButtons}>
            <TouchableOpacity style={styles.headerBtn} onPress={navigateToOrders} accessibilityRole="button" accessibilityLabel="我的订单">
              <Icons.FileText size={20} color={colors.white} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerBtn} onPress={navigateToCart} accessibilityRole="button" accessibilityLabel="购物车">
              <Icons.ShoppingCart size={20} color={colors.white} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <View style={styles.searchIcon}>
          <Icons.Search size={18} color={colors.primary} />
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
          <TouchableOpacity onPress={() => setSearch('')} style={styles.clearBtn} accessibilityRole="button" accessibilityLabel="清空搜索" hitSlop={10}>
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
        <Text style={styles.resultCount}>
          {state === 'ready' ? `${visibleProducts.length} 件商品` : ' '}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortOptions}>
          {SORT_OPTIONS.map((option) => {
            const active = option.key === sort;
            return (
              <TouchableOpacity
                key={option.key}
                onPress={() => setSort(option.key)}
                style={styles.sortItem}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.sortText, active && styles.sortTextActive]}>{option.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={visibleProducts}
        renderItem={renderProduct}
        keyExtractor={(item) => item.id.toString()}
        numColumns={2}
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

      {toast && (
        <Animated.View style={[styles.toast, toast.tone === 'warn' && styles.toastWarn, { opacity: toastOpacity }]}>
          <Text style={styles.toastText}>{toast.text}</Text>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

function SkeletonGrid() {
  return (
    <View style={styles.skeletonGrid}>
      {[0, 1, 2, 3].map((key) => (
        <View key={key} style={styles.skeletonCard}>
          <SkeletonBlock style={styles.skeletonImage} />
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
  headerGradient: { backgroundColor: colors.primary, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' },
  header: {
    padding: spacing.lg,
    paddingTop: spacing.xl * 1.5,
    paddingBottom: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.white,
    textShadowColor: alpha(palette.black, 0.15),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  headerButtons: { flexDirection: 'row', gap: spacing.sm },
  headerBtn: {
    padding: spacing.xs,
    backgroundColor: alpha(palette.white, 0.2),
    borderRadius: 12,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: alpha(palette.white, 0.9),
    borderRadius: 24,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: -spacing.md,
    marginBottom: spacing.sm,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  searchIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInput: { flex: 1, marginLeft: spacing.sm, fontSize: 15, color: colors.text },
  clearBtn: { padding: 6 },
  chipScroll: { flexGrow: 0, maxHeight: 40 },
  chipRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: 'center' },
  chip: {
    paddingHorizontal: 14,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors['text-secondary'] },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  resultCount: { fontSize: 12, color: colors['text-tertiary'], minWidth: 56 },
  sortOptions: { gap: spacing.md, alignItems: 'center' },
  sortItem: { paddingVertical: 4 },
  sortText: { fontSize: 12, color: colors['text-secondary'] },
  sortTextActive: { color: colors.primary, fontWeight: '600' },
  listContent: { paddingHorizontal: spacing.xs + 4, paddingBottom: 100 },
  columnWrapper: { gap: spacing.sm },
  productCard: {
    flex: 1,
    margin: spacing.xs,
    backgroundColor: colors.white,
    borderRadius: 12,
    overflow: 'hidden',
    ...shadows.sm,
  },
  imageWrap: { position: 'relative' },
  productImage: { width: '100%', height: 130, backgroundColor: colors.background },
  soldOutBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: alpha(palette.black, 0.55),
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  soldOutText: { color: colors.white, fontSize: 11 },
  productInfo: { padding: spacing.sm, gap: 4 },
  productName: { fontSize: 14, fontWeight: '600', color: colors.text, lineHeight: 19, minHeight: 38 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: {
    fontSize: 10,
    color: colors.primary,
    backgroundColor: colors.primary + '12',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  productPrice: { fontSize: 16, fontWeight: 'bold', color: colors.primary },
  productStock: { fontSize: 11, color: colors['text-tertiary'] },
  productStockLow: { color: colors.warning },
  addRow: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
  },
  addBtn: {
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addBtnDisabled: { borderColor: colors.border, backgroundColor: colors.background },
  addBtnText: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  addBtnTextDisabled: { color: colors['text-tertiary'] },
  stateBox: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  stateTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  stateHint: { fontSize: 13, color: colors['text-tertiary'], textAlign: 'center', lineHeight: 19 },
  stateBtn: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    height: 40,
  },
  stateBtnText: { color: colors.white, fontSize: 14, fontWeight: '600' },
  stateBtnGhost: {
    marginTop: spacing.sm,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    height: 40,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  stateBtnGhostText: { color: colors['text-secondary'], fontSize: 14 },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: spacing.sm },
  skeletonCard: {
    width: '46%',
    margin: '2%',
    backgroundColor: colors.white,
    borderRadius: 12,
    overflow: 'hidden',
    ...shadows.sm,
  },
  skeletonImage: { height: 130, borderRadius: 0 },
  skeletonBody: { padding: spacing.sm, gap: 8 },
  footerHint: { textAlign: 'center', color: colors['text-tertiary'], fontSize: 12, paddingVertical: spacing.lg },
  toast: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: 96,
    backgroundColor: alpha(palette.ink, 0.92),
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  toastWarn: { backgroundColor: alpha(palette.brandPinkDark, 0.94) },
  toastText: { color: colors.white, fontSize: 13, textAlign: 'center' },
});
