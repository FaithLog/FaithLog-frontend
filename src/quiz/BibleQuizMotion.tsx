import {useEffect, useState} from 'react';
import {AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View} from 'react-native';
import {IconexIcon, type IconexIconName} from '../components/IconexIcon';
import {colors, radius, typography} from '../theme';
import {getQuizBookAsset, getQuizRewardAsset} from './quizAssets';

type Scene = 'start' | 'correct' | 'incorrect' | 'expired' | 'skipped' | 'complete';

const scenes = {
  start: {ink: colors.faith, background: colors.faithSoft, icon: null},
  correct: {ink: colors.success, background: colors.successSoft, icon: 'check'},
  incorrect: {ink: colors.danger, background: colors.dangerSoft, icon: 'close'},
  expired: {ink: colors.warning, background: colors.warningSoft, icon: 'danger'},
  skipped: {ink: colors.warning, background: colors.warningSoft, icon: 'send'},
  complete: {ink: colors.warning, background: colors.warningSoft, icon: null},
} as const satisfies Record<Scene, {ink: string; background: string; icon: IconexIconName | null}>;

export function useQuizMotionEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let mounted = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduced => {
      changed = true;
      setEnabled(!reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (mounted && !changed) setEnabled(!reduced);
    }).catch(() => undefined);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}

export function BibleQuizScene({scene, motion, label}: {scene: Scene; motion: boolean; label?: string}) {
  const [progress] = useState(() => new Animated.Value(1));
  const tone = scenes[scene];
  const celebratory = scene === 'correct' || scene === 'complete';

  useEffect(() => {
    if (!motion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: scene === 'complete' ? 640 : 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [motion, progress, scene]);

  const scale = progress.interpolate({
    inputRange: [0, 0.62, 1],
    outputRange: [0.84, celebratory ? 1.12 : 1.02, 1],
  });
  const slide = progress.interpolate({
    inputRange: [0, 0.3, 0.54, 0.76, 1],
    outputRange: scene === 'incorrect' ? [0, -4, 4, -2, 0] : [6, 3, 1, 0, 0],
  });

  return <View style={[styles.banner, {backgroundColor: tone.background}]} accessibilityLiveRegion={label ? 'polite' : 'none'}>
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={[styles.emblem, {transform: [{scale}, {translateX: slide}]}]}>
      {tone.icon ? <IconexIcon name={tone.icon} size={25} color={tone.ink} /> :
        <Image source={scene === 'complete' ? getQuizRewardAsset() : getQuizBookAsset()} style={styles.artwork} resizeMode="contain" />}
      {celebratory && motion ? [-1, 1].map(direction => <Animated.View key={direction} style={[styles.spark, {
        backgroundColor: tone.ink,
        opacity: progress.interpolate({inputRange: [0, 0.35, 1], outputRange: [0, 0.9, 0]}),
        transform: [
          {translateX: progress.interpolate({inputRange: [0, 1], outputRange: [direction * 6, direction * 27]})},
          {translateY: progress.interpolate({inputRange: [0, 1], outputRange: [2, -17]})},
          {rotate: '45deg'},
        ],
      }]} />) : null}
    </Animated.View>
    {label ? <Text style={[styles.label, {color: tone.ink}]}>{label}</Text> : null}
  </View>;
}

export function BibleQuizTimer({seconds, duration, deadline, motion}: {
  seconds: number; duration: number; deadline: number; motion: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(1));
  const [pulse] = useState(() => new Animated.Value(1));
  const warning = seconds <= 5;
  const ink = seconds <= 2 ? colors.danger : warning ? colors.warning : colors.faith;

  useEffect(() => {
    const remaining = Math.max(0, deadline - Date.now());
    progress.setValue(Math.min(1, remaining / duration));
    if (!motion) return;
    const animation = Animated.timing(progress, {
      toValue: 0, duration: remaining, easing: Easing.linear, useNativeDriver: false, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [deadline, duration, motion, progress]);

  useEffect(() => {
    pulse.setValue(1);
    if (!motion || !warning) return;
    const animation = Animated.sequence([
      Animated.timing(pulse, {toValue: 1.14, duration: 150, useNativeDriver: true, isInteraction: false}),
      Animated.timing(pulse, {toValue: 1, duration: 220, useNativeDriver: true, isInteraction: false}),
    ]);
    animation.start();
    return () => animation.stop();
  }, [motion, pulse, warning]);

  const width = motion
    ? progress.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%'], extrapolate: 'clamp'})
    : `${Math.min(100, seconds * 100_000 / duration)}%` as const;

  return <View style={styles.timer} accessibilityRole="timer"
    accessibilityLabel="남은 시간" accessibilityValue={{min: 0, max: Math.ceil(duration / 1000), now: seconds, text: `${seconds}초`}}>
    <View style={styles.track}>
      <Animated.View style={[styles.fill, {width, backgroundColor: ink}]} />
    </View>
    <Animated.Text style={[styles.label, {color: ink, transform: [{scale: pulse}]}]}>{seconds}초</Animated.Text>
  </View>;
}

const styles = StyleSheet.create({
  banner: {borderRadius: radius.control, minHeight: 60, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8},
  emblem: {width: 70, height: 56, justifyContent: 'center', alignItems: 'center'},
  artwork: {width: 66, height: 56},
  spark: {width: 6, height: 6, position: 'absolute', top: 20, left: 32},
  label: {...typography.caption, fontWeight: '700', fontVariant: ['tabular-nums']},
  timer: {flexDirection: 'row', gap: 12, alignItems: 'center'},
  track: {flex: 1, height: 8, borderRadius: radius.pill, backgroundColor: colors.borderSoft, overflow: 'hidden'},
  fill: {height: '100%', borderRadius: radius.pill},
});
