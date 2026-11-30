// 空花盆引导：分三步说明怎样让花盆出现在首页
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../constants/theme';
import { EmptyArt } from './PotArt';

interface PotAddGuideProps {
  visible: boolean;
  onClose: () => void;
  onOpenGarden: () => void;
}

const STEPS = [
  { title: '给花盆上电', desc: '设备连上家里的 WiFi，指示灯常亮就说明已联网' },
  { title: '等它自己出现', desc: '首次上报会自动建档，10 秒左右这里就有读数' },
  { title: '在花园绑定植物', desc: '添加植物、起个名字，卡片就会显示它的状态' },
];

export function PotAddGuide({ visible, onClose, onOpenGarden }: PotAddGuideProps) {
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
              <Text style={styles.subtitle}>按下面三步操作，花盆会自动出现在首页</Text>
            </View>
            <EmptyArt width={70} />
          </View>

          {STEPS.map((step, index) => (
            <View key={step.title} style={styles.step}>
              <View style={styles.stepNo}>
                <Text style={styles.stepNoText}>{index + 1}</Text>
              </View>
              <View style={styles.stepBody}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepDesc}>{step.desc}</Text>
              </View>
            </View>
          ))}

          <Pressable
            onPress={onOpenGarden}
            accessibilityRole="button"
            accessibilityLabel="去花园添加植物"
            style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          >
            <Text style={styles.ctaText}>去花园添加植物</Text>
          </Pressable>

          <Pressable onPress={onClose} accessibilityRole="button" style={styles.later}>
            <Text style={styles.laterText}>稍后再说</Text>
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
    backgroundColor: 'rgba(20,16,14,0.34)',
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
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 12.5,
    lineHeight: 18,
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
    backgroundColor: 'rgba(244,68,102,0.10)',
    marginRight: 12,
    marginTop: 1,
  },
  stepNoText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  stepBody: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.text,
  },
  stepDesc: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 17,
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
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
  later: {
    alignSelf: 'center',
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  laterText: {
    fontSize: 12.5,
    color: colors['text-tertiary'],
  },
});
