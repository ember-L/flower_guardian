// 空花盆引导：分三步说明怎样让花盆出现在首页
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, alpha, palette, fontSize, typography, fontWeight, textScale } from '../constants/theme';
import { EmptyArt } from './PotArt';

interface PotAddGuideProps {
  visible: boolean;
  onClose: () => void;
  onScan: () => void;
  onOpenGarden: () => void;
}

const STEPS = [
  { title: '给花盆上电，LED 双闪', desc: '设备会开启配网热点，等待手机连接' },
  { title: '用 App 扫码认领花盆', desc: '点下方“扫码添加花盆”，扫花盆随附的二维码即可' },
  { title: '配网并选择植物', desc: '填好家里的 WiFi，再挑一个喜欢的花盆样式' },
];

export function PotAddGuide({ visible, onClose, onScan, onOpenGarden }: PotAddGuideProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="关闭引导">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          <View style={styles.head}>
            <View style={styles.headText}>
              <Text style={styles.title}>添加你的第一盆</Text>
              <Text style={styles.subtitle}>扫码认领花盆，按下面三步完成设置</Text>
            </View>
            <EmptyArt width={70} />
          </View>

          {STEPS.map((step, index) => (
            <View key={step.title} style={styles.step}>
              <View style={styles.stepNo}>
                <Text style={styles.stepNoText} numberOfLines={1} maxFontSizeMultiplier={textScale.chrome}>{index + 1}</Text>
              </View>
              <View style={styles.stepBody}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepDesc}>{step.desc}</Text>
              </View>
            </View>
          ))}

          <Pressable
            onPress={onScan}
            accessibilityRole="button"
            accessibilityLabel="扫码添加花盆"
            style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          >
            <Text style={styles.ctaText}>扫码添加花盆</Text>
          </Pressable>

          <Pressable
            onPress={onOpenGarden}
            accessibilityRole="button"
            accessibilityLabel="先看看花园"
            style={({ pressed }) => [styles.secondary, pressed && styles.secondaryPressed]}
          >
            <Text style={styles.secondaryText}>先看看花园</Text>
          </Pressable>

          <Pressable onPress={onClose} accessibilityRole="button" style={styles.later}>
            <Text style={styles.laterText}>暂不添加</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: alpha(palette.shellInk, 0.34),
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 22,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 14,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headText: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    ...typography.title,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 6,
    fontSize: fontSize.sm,
    lineHeight: typography.label.lineHeight,
    color: colors['text-tertiary'],
  },
  step: {
    flexDirection: 'row',
    marginTop: 16,
  },
  stepNo: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(palette.brandPinkShadow, 0.1),
    marginRight: 12,
    marginTop: 1,
  },
  stepNoText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.primaryInk,
  },
  stepBody: {
    flex: 1,
  },
  stepTitle: {
    fontSize: fontSize.md,
    lineHeight: typography.body.lineHeight,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  stepDesc: {
    marginTop: 3,
    fontSize: typography.label.fontSize,
    lineHeight: typography.label.lineHeight,
    color: colors['text-secondary'],
  },
  cta: {
    marginTop: 22,
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  ctaPressed: {
    backgroundColor: colors.primaryDark,
  },
  ctaText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  secondary: {
    marginTop: 10,
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryPressed: {
    backgroundColor: colors.divider,
  },
  secondaryText: {
    fontSize: typography.body.fontSize,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  later: {
    alignSelf: 'center',
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  laterText: {
    fontSize: typography.label.fontSize,
    color: colors['text-tertiary'],
  },
});