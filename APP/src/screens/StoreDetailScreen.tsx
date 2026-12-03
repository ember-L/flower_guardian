import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TextInput,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getProductDetail, Product, createOrder } from '../services/storeService';
import { getAddresses, Address } from '../services/addressService';
import { colors, spacing, shadows, fontSize, typography, fontWeight } from '../constants/theme';
import { API_BASE_URL } from '../services/config';
import { toAbsoluteUrl } from '../utils/media';
import { NavigationProps } from '../navigation/AppNavigator';
import { Icons } from '../components/Icon';
import { SkeletonBlock } from '../components/Skeleton';
import { getApiErrorMessage } from '../utils/resilience';
import { formatPrice, parseTags, stockInfo } from '../utils/storeCatalog';

interface StoreDetailScreenProps extends Partial<NavigationProps> {
  productId?: number;
}

export function StoreDetailScreen({ onGoBack, productId, isLoggedIn, onRequireLogin, onNavigate }: StoreDetailScreenProps) {
  const [product, setProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [deliveryType, setDeliveryType] = useState<'express' | 'pickup'>('express');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [remark, setRemark] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAddressList, setShowAddressList] = useState(false);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (productId) {
      loadProduct();
    }
    if (isLoggedIn) {
      loadAddresses();
    }
  }, [productId, isLoggedIn]);

  const loadProduct = async () => {
    setLoadState('loading');
    try {
      const data = await getProductDetail(productId!);
      setProduct(data);
      setLoadState('ready');
    } catch (error) {
      setLoadError(getApiErrorMessage(error, '商品详情加载失败，请检查网络后重试'));
      setLoadState('error');
    }
  };

  const loadAddresses = async () => {
    try {
      const data = await getAddresses();
      setAddresses(data);
      // 自动选择默认地址
      const defaultAddr = data.find((a: Address) => a.is_default);
      if (defaultAddr) {
        setSelectedAddressId(defaultAddr.id);
        setContactName(defaultAddr.name);
        setContactPhone(defaultAddr.phone);
      }
    } catch (error) {
      console.error('Failed to load addresses:', error);
    }
  };

  const handleAddressSelect = (address: Address) => {
    setSelectedAddressId(address.id);
    setContactName(address.name);
    setContactPhone(address.phone);
    setShowAddressList(false);
  };

  const getSelectedAddress = () => {
    return addresses.find((a: Address) => a.id === selectedAddressId);
  };

  const handleOrder = async () => {
    if (!isLoggedIn) {
      if (onRequireLogin) {
        onRequireLogin();
      }
      return;
    }
    if (!contactName || !contactPhone) {
      Alert.alert('提示', '请选择收货地址');
      return;
    }

    const selectedAddress = getSelectedAddress();
    const fullAddress = selectedAddress
      ? `${selectedAddress.province || ''}${selectedAddress.city || ''}${selectedAddress.district || ''}${selectedAddress.detail_address}`
      : '';

    setLoading(true);
    try {
      await createOrder({
        items: [{ product_id: product!.id, quantity: quantityValue }],
        delivery_type: deliveryType,
        delivery_address: deliveryType === 'express' ? fullAddress : undefined,
        contact_name: contactName,
        contact_phone: contactPhone,
        remark: remark || undefined,
      });
      Alert.alert('成功', '订单创建成功！', [
        { text: '确定', onPress: () => onGoBack && onGoBack() },
      ]);
    } catch (error: any) {
      Alert.alert('错误', error.response?.data?.detail || '下单失败');
    } finally {
      setLoading(false);
    }
  };

  if (!product || loadState === 'loading') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={onGoBack} accessibilityRole="button" accessibilityLabel="返回">
            <Icons.ArrowLeft size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>商品详情</Text>
          <View style={styles.topBarSpacer} />
        </View>
        <View style={styles.stateBox}>
          <SkeletonBlock style={styles.stateImage} />
          <View style={styles.stateLines}>
            <SkeletonBlock style={{ height: 20, width: '72%' }} />
            <SkeletonBlock style={{ height: 16, width: '38%' }} />
            <SkeletonBlock style={{ height: 13, width: '90%' }} />
            <SkeletonBlock style={{ height: 13, width: '80%' }} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (loadState === 'error') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={onGoBack} accessibilityRole="button" accessibilityLabel="返回">
            <Icons.ArrowLeft size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>商品详情</Text>
          <View style={styles.topBarSpacer} />
        </View>
        <View style={styles.stateBox}>
          <Icons.AlertCircle size={40} color={colors['text-tertiary']} />
          <Text style={styles.stateTitle}>没能打开这件商品</Text>
          <Text style={styles.stateHint}>{loadError}</Text>
          <TouchableOpacity style={styles.stateBtn} onPress={loadProduct} accessibilityRole="button">
            <Icons.RefreshCw size={16} color={colors.white} />
            <Text style={styles.stateBtnText}>重新加载</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const handleGoBack = () => {
    if (onGoBack) {
      onGoBack();
    }
  };

  const stock = stockInfo(product.stock);
  const tags = parseTags(product.tags);
  const unitPrice = Number.parseFloat(String(product.price ?? '0')) || 0;
  const maxQuantity = Math.max(0, Number(product.stock) || 0);
  const quantityValue = Math.min(Math.max(1, Number.parseInt(quantity, 10) || 1), Math.max(1, maxQuantity));

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onGoBack} accessibilityRole="button" accessibilityLabel="返回">
          <Icons.ArrowLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle} numberOfLines={1}>商品详情</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Image
          source={{ uri: toAbsoluteUrl(API_BASE_URL, product.image_url) || undefined }}
          style={styles.image}
          resizeMode="cover"
        />

        <View style={styles.info}>
          <Text style={styles.name}>{product.name}</Text>
          <View style={styles.priceRow}>
            <Text style={styles.price}>¥{formatPrice(product.price)}</Text>
            <Text style={[styles.stock, stock.tone === 'low' && styles.stockLow]}>{stock.text}</Text>
          </View>
          {tags.length > 0 && (
            <View style={styles.tagRow}>
              {tags.map((tag) => (
                <Text key={tag} style={styles.tag}>{tag}</Text>
              ))}
            </View>
          )}
          {product.description && (
            <Text style={styles.description}>{product.description}</Text>
          )}
        </View>

        <View style={styles.form}>
          <Text style={styles.sectionTitle}>下单信息</Text>

          <View style={styles.inputRow}>
            <Text style={styles.label}>数量</Text>
            <View style={styles.stepper}>
              <TouchableOpacity
                style={[styles.stepperBtn, quantityValue <= 1 && styles.stepperBtnDisabled]}
                onPress={() => setQuantity(String(Math.max(1, quantityValue - 1)))}
                disabled={quantityValue <= 1}
                accessibilityRole="button"
                accessibilityLabel="减少数量"
              >
                <Icons.Minus size={18} color={quantityValue <= 1 ? colors['text-tertiary'] : colors.primary} />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{quantityValue}</Text>
              <TouchableOpacity
                style={[styles.stepperBtn, quantityValue >= maxQuantity && styles.stepperBtnDisabled]}
                onPress={() => setQuantity(String(Math.min(maxQuantity, quantityValue + 1)))}
                disabled={quantityValue >= maxQuantity}
                accessibilityRole="button"
                accessibilityLabel="增加数量"
              >
                <Icons.Plus size={18} color={quantityValue >= maxQuantity ? colors['text-tertiary'] : colors.primary} />
              </TouchableOpacity>
              <Text style={styles.stepperHint}>{maxQuantity > 0 ? `最多 ${maxQuantity} 件` : '缺货'}</Text>
            </View>
          </View>

          <View style={styles.inputRow}>
            <Text style={styles.label}>配送方式</Text>
            <View style={styles.deliveryOptions}>
              <TouchableOpacity
                style={[
                  styles.option,
                  deliveryType === 'express' && styles.optionActive,
                ]}
                onPress={() => setDeliveryType('express')}
              >
                <Text
                  style={[
                    styles.optionText,
                    deliveryType === 'express' && styles.optionTextActive,
                  ]}
                >
                  快递
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.option,
                  deliveryType === 'pickup' && styles.optionActive,
                ]}
                onPress={() => setDeliveryType('pickup')}
              >
                <Text
                  style={[
                    styles.optionText,
                    deliveryType === 'pickup' && styles.optionTextActive,
                  ]}
                >
                  到店自提
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {deliveryType === 'express' && (
            <View style={styles.inputRow}>
              <Text style={styles.label}>收货地址</Text>
              {addresses.length > 0 ? (
                <TouchableOpacity
                  style={styles.addressSelector}
                  onPress={() => setShowAddressList(!showAddressList)}
                >
                  {selectedAddressId ? (
                    <View>
                      <Text style={styles.addressText}>
                        {getSelectedAddress()?.name} {getSelectedAddress()?.phone}
                      </Text>
                      <Text style={styles.addressDetail}>
                        {getSelectedAddress()?.province}{getSelectedAddress()?.city}{getSelectedAddress()?.district}{getSelectedAddress()?.detail_address}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.placeholderText}>请选择收货地址</Text>
                  )}
                  <Icons.ChevronRight size={20} color={colors['text-tertiary']} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.addAddressBtn}
                  onPress={() => onNavigate && onNavigate('AddressEdit')}
                >
                  <Icons.Plus size={18} color={colors.primary} />
                  <Text style={styles.addAddressText}>添加收货地址</Text>
                </TouchableOpacity>
              )}
              {showAddressList && (
                <View style={styles.addressList}>
                  {addresses.map((addr: Address) => (
                    <TouchableOpacity
                      key={addr.id}
                      style={[
                        styles.addressItem,
                        selectedAddressId === addr.id && styles.addressItemSelected,
                      ]}
                      onPress={() => handleAddressSelect(addr)}
                    >
                      <View>
                        <Text style={styles.addressText}>{addr.name} {addr.phone}</Text>
                        <Text style={styles.addressDetail}>
                          {addr.province}{addr.city}{addr.district}{addr.detail_address}
                        </Text>
                      </View>
                      {addr.is_default && (
                        <View style={styles.defaultTag}>
                          <Text style={styles.defaultTagText}>默认</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity
                    style={styles.addNewAddress}
                    onPress={() => {
                      setShowAddressList(false);
                      onNavigate && onNavigate('AddressEdit');
                    }}
                  >
                    <Icons.Plus size={16} color={colors.primary} />
                    <Text style={styles.addNewAddressText}>添加新地址</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          <View style={styles.inputRow}>
            <Text style={styles.label}>联系人</Text>
            <TextInput
              style={styles.input}
              value={contactName}
              onChangeText={setContactName}
              placeholder="请输入联系人姓名"
              placeholderTextColor={colors['text-tertiary']}
            />
          </View>

          <View style={styles.inputRow}>
            <Text style={styles.label}>联系电话</Text>
            <TextInput
              style={styles.input}
              value={contactPhone}
              onChangeText={setContactPhone}
              keyboardType="phone-pad"
              placeholder="请输入联系电话"
              placeholderTextColor={colors['text-tertiary']}
            />
          </View>

          <View style={styles.inputRow}>
            <Text style={styles.label}>备注</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={remark}
              onChangeText={setRemark}
              multiline
              placeholder="请输入备注"
              placeholderTextColor={colors['text-tertiary']}
            />
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        <View style={styles.bottomTotal}>
          <Text style={styles.bottomTotalLabel}>合计</Text>
          <Text style={styles.bottomTotalValue}>¥{formatPrice(unitPrice * quantityValue)}</Text>
        </View>
        <TouchableOpacity
          style={[styles.orderButton, (loading || maxQuantity === 0) && styles.orderButtonDisabled]}
          onPress={handleOrder}
          disabled={loading || maxQuantity === 0}
          accessibilityRole="button"
        >
          <Text style={styles.orderButtonText}>
            {loading ? '提交中...' : maxQuantity === 0 ? '暂时缺货' : '提交订单'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  topBarTitle: {
    flex: 1,
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  topBarSpacer: {
    width: 40,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingBottom: spacing.md,
  },
  image: {
    width: '100%',
    height: 300,
    backgroundColor: colors.background,
  },
  info: {
    padding: spacing.md,
    backgroundColor: colors.white,
    marginBottom: spacing.md,
  },
  name: {
    ...typography.title,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  price: {
    ...typography.headline,
    color: colors.primaryInk,
    marginVertical: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
  stock: {
    fontSize: typography.body.fontSize,
    color: colors['text-tertiary'],
  },
  description: {
    fontSize: typography.body.fontSize,
    color: colors['text-secondary'],
    marginTop: spacing.md,
    lineHeight: typography.body.lineHeight,
  },
  form: {
    padding: spacing.md,
    backgroundColor: colors.white,
  },
  sectionTitle: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.md,
  },
  inputRow: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: typography.body.fontSize,
    color: colors['text-secondary'],
    marginBottom: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.sm,
    color: colors.text,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  deliveryOptions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  option: {
    flex: 1,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    alignItems: 'center',
  },
  optionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  optionText: {
    color: colors['text-secondary'],
  },
  optionTextActive: {
    color: colors.white,
  },
  addressSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.sm,
    backgroundColor: colors.white,
  },
  addressText: {
    fontSize: typography.body.fontSize,
    color: colors.text,
    fontWeight: fontWeight.medium,
  },
  addressDetail: {
    fontSize: typography.label.fontSize,
    color: colors['text-secondary'],
    marginTop: 2,
  },
  placeholderText: {
    fontSize: typography.body.fontSize,
    color: colors['text-tertiary'],
  },
  addAddressBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    padding: spacing.sm,
    borderStyle: 'dashed',
  },
  addAddressText: {
    fontSize: typography.body.fontSize,
    color: colors.primaryInk,
    marginLeft: spacing.xs,
  },
  addressList: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.white,
    maxHeight: 200,
  },
  addressItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  addressItemSelected: {
    backgroundColor: colors.primary + '10',
  },
  defaultTag: {
    backgroundColor: colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  defaultTagText: {
    color: colors.white,
    fontSize: fontSize.xs,
  },
  addNewAddress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
  },
  addNewAddressText: {
    fontSize: typography.body.fontSize,
    color: colors.primaryInk,
    marginLeft: spacing.xs,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginVertical: spacing.sm,
  },
  stockLow: {
    color: colors.warning,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: spacing.xs,
  },
  tag: {
    fontSize: typography.caption.fontSize,
    color: colors.primaryInk,
    backgroundColor: colors.primary + '12',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepperBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    borderColor: colors.border,
  },
  stepperValue: {
    minWidth: 48,
    textAlign: 'center',
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  stepperHint: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  bottomTotal: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  bottomTotalLabel: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
  bottomTotalValue: {
    ...typography.title,
    fontWeight: fontWeight.bold,
    color: colors.primaryInk,
    fontVariant: ['tabular-nums'],
  },
  orderButton: {
    flex: 1,
    backgroundColor: colors.primary,
    padding: spacing.md,
    borderRadius: 24,
    alignItems: 'center',
  },
  orderButtonDisabled: {
    opacity: 0.6,
  },
  orderButtonText: {
    color: colors.white,
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
  },
  stateBox: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.sm,
  },
  stateImage: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    marginBottom: spacing.lg,
  },
  stateLines: {
    width: '100%',
    gap: 10,
  },
  stateTitle: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginTop: spacing.sm,
  },
  stateHint: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
    textAlign: 'center',
    lineHeight: typography.label.lineHeight,
  },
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
  stateBtnText: {
    color: colors.white,
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
  },
});