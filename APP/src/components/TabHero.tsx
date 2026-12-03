import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { borderRadius, colors, palette, spacing, touchTarget, typography } from '../constants/theme';
import type { Icons } from './Icon';

type HeroIcon = typeof Icons.BookOpen;

interface TabHeroProps {
  title: string;
  subtitle: string;
  icon: HeroIcon;
  actions?: { label: string; icon: HeroIcon; onPress: () => void }[];
  /**
   * 页头右侧的自定义操作，跟在 actions 后面同一排。
   * 需要自带状态的操作（例如百科的拍照识别）放这里，而不是再起一张卡。
   */
  children?: React.ReactNode;
}

export function TabHero({ title, subtitle, icon: Icon, actions, children }: TabHeroProps) {
  return (
    <View style={styles.hero}>
      <View style={styles.row}>
        <View style={styles.icon}>
          <Icon size={24} color={palette.roseDeep} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
        {actions?.map(({ label, icon: ActionIcon, onPress }) => (
          <TouchableOpacity
            key={label}
            style={styles.action}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
          >
            <ActionIcon size={20} color={palette.roseDeep} />
          </TouchableOpacity>
        ))}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    backgroundColor: palette.roseWash,
    borderBottomLeftRadius: borderRadius.xxl,
    borderBottomRightRadius: borderRadius.xxl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  icon: {
    width: touchTarget.comfortable,
    height: touchTarget.comfortable,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.lg,
    backgroundColor: palette.roseTint,
  },
  copy: {
    flex: 1,
    marginLeft: spacing.xs,
    gap: spacing.xs,
  },
  title: { ...typography.headline, color: colors.text },
  subtitle: { ...typography.label, color: colors['text-secondary'] },
  action: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.control,
    borderWidth: 1,
    borderColor: palette.roseLine,
    backgroundColor: colors.surface,
  },
});
