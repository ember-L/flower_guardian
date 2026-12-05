// 我的屏幕 - 使用纯 StyleSheet
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Text, Alert, Image } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icons } from '../components/Icon';
import { colors, spacing, borderRadius, typography, fontWeight, palette } from '../constants/theme';
import { NavigationProps } from '../navigation/AppNavigator';
import { getCurrentUser } from '../services/auth';
import { GardenStats, getGardenStats } from '../services/plantService';

interface ProfileScreenProps extends Partial<NavigationProps> {}

// 菜单图标的色相不承载任何含义 —— 八个入口八种颜色，只是把调色板摊开给人看。
// 统一收进玫瑰家族；最后两个（设置、反馈）留灰，用来区分「常用」与「偶尔」。
const menuSections = [
  { title: '养护记录', items: [
    { id: '1', icon: Icons.BookOpen, title: '养花日记', subtitle: '记录植物成长', screen: 'Diary', color: palette.rose },
    { id: '5', icon: Icons.Bell, title: '提醒管理', subtitle: '智能提醒设置', screen: 'Reminder', color: palette.rose },
  ] },
  { title: '植物工具', items: [
    { id: '2', icon: Icons.Stethoscope, title: '病症诊断', subtitle: 'AI诊断病虫害', screen: 'Diagnosis', color: palette.rose },
    { id: '3', icon: Icons.History, title: '诊断历史', subtitle: '查看历史诊断记录', screen: 'DiagnosisHistory', color: palette.rose },
    { id: '4', icon: Icons.Sparkles, title: '新手推荐', subtitle: '场景问答选植物', screen: 'Recommendation', color: palette.rose },
  ] },
  { title: '账户与支持', items: [
    { id: '6', icon: Icons.MapPin, title: '地址管理', subtitle: '收货地址管理', screen: 'Address', color: palette.rose },
    { id: '8', icon: Icons.Settings, title: '设置', subtitle: '偏好设置', screen: 'Settings', color: colors['text-secondary'] },
    { id: '9', icon: Icons.HelpCircle, title: '帮助反馈', subtitle: '联系我们', screen: 'Help', color: colors['text-secondary'] },
  ] },
];

export function ProfileScreen({ onNavigate, currentTab, onTabChange, isLoggedIn: propIsLoggedIn, onRequireLogin, onLogout }: ProfileScreenProps) {
  const [displayUser, setDisplayUser] = useState<any>(null);
  const [stats, setStats] = useState<GardenStats | null>(null);
  const insets = useSafeAreaInsets();
  // 底栏是绝对定位的，滚动内容要自己让出「64 + 安全区」的高度，否则页脚被压住
  const scrollBottomPad = 64 + insets.bottom + spacing.md;

  useEffect(() => {
    if (propIsLoggedIn) {
      getCurrentUser().then(user => setDisplayUser(user));
      // 加载花园统计数据
      getGardenStats().then(setStats).catch(() => setStats(null));
    } else {
      setDisplayUser(null);
      setStats(null);
    }
  }, [propIsLoggedIn]);

  // 计算用户等级
  const getUserLevel = (plantCount: number) => {
    if (plantCount >= 20) return { level: 10, title: '植物大师' };
    if (plantCount >= 15) return { level: 9, title: '绿植达人' };
    if (plantCount >= 10) return { level: 8, title: '种植专家' };
    if (plantCount >= 7) return { level: 7, title: '养护高手' };
    if (plantCount >= 5) return { level: 6, title: '园丁之星' };
    if (plantCount >= 3) return { level: 5, title: '进阶园丁' };
    if (plantCount >= 2) return { level: 4, title: '新手园丁' };
    if (plantCount >= 1) return { level: 3, title: '种花新手' };
    return { level: 1, title: '养花小白' };
  };

  const plantCount = stats?.total_plants || 0;
  const userLevel = getUserLevel(plantCount);

  const isLoggedIn = propIsLoggedIn;
  const handleLoginPress = () => {
    if (onRequireLogin) {
      onRequireLogin();
    }
  };

  const handleLogoutPress = () => {
    Alert.alert('退出登录', '确定要退出登录吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确定',
        style: 'destructive',
        onPress: () => {
          if (onLogout) {
            onLogout();
          }
        },
      },
    ]);
  };

  const handleMenuPress = (screen: string) => {
    if (onNavigate) {
      const screenMap: Record<string, 'Diagnosis' | 'Recommendation' | 'Reminder' | 'EncyclopediaDetail' | 'Diary' | 'DiagnosisHistory' | 'Address'> = {
        'Diary': 'Diary',
        'Diagnosis': 'Diagnosis',
        'DiagnosisHistory': 'DiagnosisHistory',
        'Recommendation': 'Recommendation',
        'Reminder': 'Reminder',
        'EncyclopediaDetail': 'EncyclopediaDetail',
        'Address': 'Address',
      };
      onNavigate(screenMap[screen] || null);
    }
  };
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollBottomPad }]}
      >
        {/* 用户信息 */}
        <View style={styles.profileHeader}>
          {isLoggedIn ? (
            <>
              <View style={styles.profileRow}>
                <View style={styles.avatarContainer}>
                  <View style={styles.avatar}>
                    {displayUser?.avatar && typeof displayUser.avatar === 'string' && displayUser.avatar.trim().length > 0 ? (
                      <Image source={{ uri: displayUser.avatar }} style={styles.avatarImage} />
                    ) : (
                      <Icons.User size={40} color={colors.white} />
                    )}
                  </View>
                  <View style={styles.avatarBadge}>
                    <Icons.Sparkles size={14} color={colors.warning} />
                  </View>
                </View>
                <View style={styles.profileInfo}>
                  <View style={styles.nameRow}>
                    <Text style={styles.userName}>{displayUser?.username || displayUser?.email?.split('@')[0] || '养花小白'}</Text>
                    <View style={styles.levelBadge}><Text style={styles.levelText}>Lv.{userLevel.level} {userLevel.title}</Text></View>
                  </View>
                  <Text style={styles.plantCount}>已养护 {plantCount} 盆植物</Text>
                </View>
              </View>
            </>
          ) : (
            <>
              <TouchableOpacity onPress={handleLoginPress} style={styles.loginButton} activeOpacity={0.8}>
                <Icons.User size={36} color={colors.primary} />
                <Text style={styles.loginButtonText}>点击登录</Text>
                <Text style={styles.loginButtonSubtext}>登录后可保存植物和记录</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* 快捷统计 */}
        {isLoggedIn && stats && (
          <View style={styles.statsCard}>
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: palette.roseTint }]}><Icons.Clock size={18} color={palette.rose} /></View>
              <Text style={styles.statNumber}>{stats.this_month_cares}</Text>
              <Text style={styles.statLabel}>本月养护</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: palette.roseTint }]}><Icons.CheckCircle size={18} color={palette.rose} /></View>
              <Text style={styles.statNumber}>{stats.health_distribution?.good || 0}</Text>
              <Text style={styles.statLabel}>健康植物</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: palette.roseTint }]}><Icons.Heart size={18} color={palette.rose} /></View>
              <Text style={styles.statNumber}>{stats.health_distribution?.fair || 0}</Text>
              <Text style={styles.statLabel}>正常植物</Text>
            </View>
          </View>
        )}

        {menuSections.map(({ title, items }) => (
          <View key={title} style={styles.menuSection}>
            <Text style={styles.menuSectionTitle} accessibilityRole="header">{title}</Text>
            <View style={styles.menuRows}>
              {items.map((item, index) => (
                <TouchableOpacity key={item.id} style={[styles.menuItem, index > 0 && styles.menuItemBorder]} activeOpacity={0.7} onPress={() => handleMenuPress(item.screen)} accessibilityRole="button">
                  <View style={[styles.menuIcon, { backgroundColor: item.color === palette.rose ? palette.roseTint : colors.divider }]}><item.icon size={20} color={item.color} /></View>
                  <View style={styles.menuContent}><Text style={styles.menuTitle}>{item.title}</Text><Text style={styles.menuSubtitle}>{item.subtitle}</Text></View>
                  <Icons.ChevronRight size={18} color={colors['text-tertiary']} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}

        {/* 退出登录按钮 */}
        {isLoggedIn && (
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogoutPress} activeOpacity={0.7}>
            <Text style={styles.logoutText}>退出登录</Text>
          </TouchableOpacity>
        )}

        {/* 版本信息 */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>护花使者 v1.0.0</Text>
          <Text style={styles.footerText}>让养花不再凭感觉</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  // The 640 Rule：纵向滚动内容统一收进 640 并居中
  scrollContent: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  profileHeader: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
    // 统计卡不再压到头部边缘，改用一块连续的粉色氛围底把两张卡连起来
    borderBottomLeftRadius: borderRadius.xxl,
    borderBottomRightRadius: borderRadius.xxl,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center' },
  avatarContainer: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 80, height: 80, borderRadius: borderRadius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: 80, height: 80, borderRadius: borderRadius.full },
  avatarBadge: { position: 'absolute', bottom: -2, right: -2, width: 28, height: 28, borderRadius: borderRadius.full, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  loginButton: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.lg },
  loginButtonText: { ...typography.title, fontWeight: fontWeight.bold, color: colors.primaryInk, marginTop: spacing.md },
  loginButtonSubtext: { fontSize: typography.body.fontSize, color: colors['text-secondary'], marginTop: spacing.xs },
  profileInfo: { marginLeft: spacing.lg, alignItems: 'flex-start', flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  userName: { ...typography.headline, color: colors.text },
  levelBadge: { backgroundColor: colors.warning, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: borderRadius.full, alignItems: 'center', marginTop: spacing.sm },
  levelText: { color: colors.white, fontSize: typography.label.fontSize, fontWeight: fontWeight.semibold },
  plantCount: { fontSize: typography.body.fontSize, color: colors['text-tertiary'], marginTop: spacing.xs },
  statsCard: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statIcon: { width: 36, height: 36, borderRadius: borderRadius.full, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  statNumber: { ...typography.title, fontWeight: fontWeight.bold, color: colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: typography.label.fontSize, color: colors['text-tertiary'], marginTop: 2 },
  statDivider: { width: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  menuSection: { marginTop: spacing.xl, marginHorizontal: spacing.lg, gap: spacing.sm },
  menuRows: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  menuSectionTitle: {
    ...typography.subhead,
    color: colors.text,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm },
  menuItemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  menuIcon: { width: 36, height: 36, borderRadius: borderRadius.md, alignItems: 'center', justifyContent: 'center' },
  menuContent: { flex: 1 },
  menuTitle: { fontSize: typography.body.fontSize, fontWeight: fontWeight.semibold, color: colors.text },
  menuSubtitle: { fontSize: typography.label.fontSize, color: colors['text-secondary'], marginTop: 2 },
  footer: { alignItems: 'center', paddingTop: spacing.xl, paddingBottom: spacing.sm, gap: 2 },
  footerText: { fontSize: typography.label.fontSize, color: colors['text-tertiary'] },
  logoutButton: { marginHorizontal: spacing.lg, marginTop: spacing.xl, backgroundColor: colors.error + '10', minHeight: 48, justifyContent: 'center', paddingVertical: spacing.md, borderRadius: borderRadius.control, alignItems: 'center' },
  logoutText: { color: colors.error, fontSize: typography.bodyLarge.fontSize, fontWeight: fontWeight.semibold },
});
