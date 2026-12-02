import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Image, Platform, StyleSheet } from 'react-native';
import { colors } from '../constants/theme';
import { palette } from '../theme/tokens';

const easeOut = Easing.bezier(0.22, 1, 0.36, 1);
const useNativeDriver = Platform.OS !== 'web';

export function LaunchSplash({ onFinish }: { onFinish: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let active = true;
    const animation = Animated.parallel([
      Animated.timing(scale, { toValue: 1.09, duration: 480, easing: easeOut, useNativeDriver }),
      Animated.timing(titleOpacity, { toValue: 1, duration: 320, delay: 130, easing: easeOut, useNativeDriver }),
      Animated.timing(opacity, { toValue: 0, duration: 220, delay: 580, easing: easeOut, useNativeDriver }),
    ]);
    const finish = () => {
      if (!active) return;
      active = false;
      onFinish();
    };
    // A stalled accessibility query or animation must not keep the launch screen up.
    const deadline = setTimeout(finish, 1200);
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', reduced => {
      if (reduced) finish();
    });
    const appState = AppState.addEventListener('change', state => {
      if (state === 'background') finish();
    });

    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (!active) return;
      if (reduced || AppState.currentState === 'background') {
        finish();
      } else {
        animation.start(finish);
      }
    }).catch(finish);

    return () => {
      active = false;
      clearTimeout(deadline);
      motion.remove();
      appState.remove();
      animation.stop();
    };
  }, [onFinish, opacity, scale, titleOpacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.overlay, { opacity }]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Image
          source={require('../../assets/splash-icon.png')}
          style={styles.logo}
          resizeMode="contain"
          fadeDuration={0}
        />
      </Animated.View>
      <Animated.Text style={[styles.title, { opacity: titleOpacity }]}>护花使者</Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { width: 124, height: 124 },
  title: {
    position: 'absolute',
    top: '50%',
    marginTop: 74,
    maxWidth: '90%',
    textAlign: 'center',
    color: palette.launchInk,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 2,
  },
});
