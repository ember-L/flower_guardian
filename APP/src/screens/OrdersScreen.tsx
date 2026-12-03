import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { getMyOrders, Order } from '../services/storeService';
import { colors, spacing, shadows, alpha, palette, borderRadius, typography, fontWeight } from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import { Icons } from '../components/Icon';

interface OrdersScreenProps extends Partial<NavigationProps> {}

const statusMap: Record<string, { label: string; color: string }> = {
  pending: { label: '待确认', color: colors.warning },
  confirmed: { label: '已确认', color: colors.success },
  shipped: { label: '已发货', color: colors.success },
  completed: { label: '已完成', color: colors.success },
  cancelled: { label: '已取消', color: colors.error },
};

export function OrdersScreen({ onNavigate, onTabChange, onGoBack, isLoggedIn, onRequireLogin }: OrdersScreenProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  // 检查登录状态
  useEffect(() => {
    if (!isLoggedIn && onRequireLogin) {
      onRequireLogin();
    }
  }, [isLoggedIn, onRequireLogin]);

  useEffect(() => {
    if (isLoggedIn) {
      loadOrders();
    }
  }, [isLoggedIn]);

  const loadOrders = async () => {
    if (!isLoggedIn) return;
    try {
      const data = await getMyOrders();
      setOrders(data);
    } catch (error) {
      console.error('Failed to load orders:', error);
    } finally {
      setLoading(false);
    }
  };

  const renderOrder = ({ item }: { item: Order }) => {
    const statusInfo = statusMap[item.status] || { label: item.status, color: colors['text-tertiary'] };

    return (
      <TouchableOpacity
        style={styles.orderCard}
        onPress={() => {
          if (onNavigate) {
            onNavigate('OrderDetail', { orderId: item.id });
          }
        }}
      >
        <View style={styles.orderHeader}>
          <Text style={styles.orderNo}>{item.order_no}</Text>
          <Text style={[styles.status, { color: statusInfo.color }]}>
            {statusInfo.label}
          </Text>
        </View>

        <View style={styles.orderItems}>
          {item.items.map((orderItem, index) => (
            <Text key={index} style={styles.itemText}>
              {orderItem.product_name} x{orderItem.quantity}
            </Text>
          ))}
        </View>

        <View style={styles.orderFooter}>
          <Text style={styles.totalAmount}>¥{item.total_amount}</Text>
          <Text style={styles.date}>
            {new Date(item.created_at).toLocaleDateString()}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const handleGoBack = () => {
    if (onGoBack) {
      onGoBack();
    } else if (onTabChange) {
      // 商城是 Tab，不是子页面：切 Tab 才不会在返回栈里留下一层假的「订单」
      onTabChange('Store');
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* 头部 - 渐变背景 */}
      <View style={styles.headerGradient}>
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="返回" style={styles.backBtn} onPress={onGoBack}>
            <Icons.ArrowLeft size={24} color={palette.roseDeep} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>我的订单</Text>
          <View style={styles.placeholder} />
        </View>
      </View>

      {orders.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>暂无订单</Text>
        </View>
      ) : (
        <FlatList
          data={orders}
          renderItem={renderOrder}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  // 头部不再整块铺粉：粉是「可以做的事」的颜色，页面顶部只留一层暖纸
  headerGradient: { backgroundColor: palette.roseWash, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: spacing.lg, paddingTop: spacing.xl * 1.5, paddingBottom: spacing.lg,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: borderRadius.full, backgroundColor: palette.roseTint,
    justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: {
    ...typography.headline, color: colors.text, flex: 1, textAlign: 'center',
  },
  placeholder: { width: 36 },
  listContent: {
    padding: spacing.md,
  },
  orderCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadows.sm,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  orderNo: {
    fontSize: typography.body.fontSize,
    fontFamily: 'monospace',
    color: colors['text-secondary'],
  },
  status: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
  },
  orderItems: {
    marginBottom: spacing.sm,
  },
  itemText: {
    fontSize: typography.body.fontSize,
    color: colors.text,
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalAmount: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: fontWeight.bold,
    fontVariant: ['tabular-nums'],
    color: colors.primaryInk,
  },
  date: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: typography.bodyLarge.fontSize,
    color: colors['text-tertiary'],
  },
});
