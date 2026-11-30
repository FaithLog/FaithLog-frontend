import {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, Image, Pressable, Text, View} from 'react-native';

import {companionStyles as s} from '../companions/companionStyles';

const size = 120;
const columns = 12;
const motions = {
  idle: {row: 0, durations: [1750, 95, 100, 95]},
  walk: {row: 1, durations: [76, 76, 76, 76, 76, 76, 76, 76]},
  happy: {row: 2, durations: [110, 110, 160, 110, 130]},
  held: {row: 3, durations: [140, 140, 160, 140, 140]},
  land: {row: 4, durations: [100, 115, 125, 150]},
  greet: {row: 5, durations: [90, 100, 110, 110, 110, 110, 110, 100, 90]},
  bow: {row: 6, durations: [110, 120, 140, 220, 140, 120, 110]},
  stretch: {row: 7, durations: [130, 130, 130, 150, 190, 150, 130, 130, 130]},
  sleep: {row: 8, durations: [160, 180, 240, 230, 230, 240, 180, 160]},
} as const;
type Motion = keyof typeof motions;
const reactions = ['happy', 'greet', 'bow', 'stretch', 'sleep'] as const;
const basics = [['walk', '걷기'], ['held', '들리기'], ['land', '착지']] as const;

export function LegendaryCatMotionPreview() {
  const atlas = require('../../assets/characters/bible-friends/legendary-cat/motions.png');
  const [playback, setPlayback] = useState<{motion: Motion; frame: number}>({motion: 'idle', frame: 0});
  const [reduceMotion, setReduceMotion] = useState(false);
  const nextReaction = useRef(0);
  const {motion, frame} = playback;
  const clip = motions[motion];

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (mounted) setReduceMotion(enabled);
    }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      listener.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const timer = setTimeout(() => {
      setPlayback(current => {
        if (current !== playback) return current;
        return frame + 1 < clip.durations.length
          ? {motion, frame: frame + 1}
          : {motion: 'idle', frame: 0};
      });
    }, clip.durations[frame]);
    return () => clearTimeout(timer);
  }, [clip, frame, motion, playback, reduceMotion]);

  function reactToTap() {
    const reaction = reactions[nextReaction.current]!;
    nextReaction.current = (nextReaction.current + 1) % reactions.length;
    setPlayback({motion: reaction, frame: reduceMotion ? 3 : 0});
  }

  return <View style={s.card}>
    <Text style={s.name}>전설 고양이 미리보기</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="전설 고양이 터치 반응 보기"
      onPress={reactToTap} style={{alignSelf: 'center', width: size, height: size, overflow: 'hidden'}}>
      <Image accessible={false} source={atlas} resizeMode="stretch" fadeDuration={0}
        style={{position: 'absolute', width: size * columns, height: size * Object.keys(motions).length,
          left: -frame * size, top: -clip.row * size}} />
    </Pressable>
    <Text style={s.caption}>고양이를 누를 때마다 다른 반응을 볼 수 있어요.</Text>
    <View style={s.row}>
      {basics.map(([key, label]) => <Pressable key={key} accessibilityRole="button"
        accessibilityLabel={`전설 고양이 ${label} 모션 보기`}
        onPress={() => setPlayback({motion: key, frame: reduceMotion ? 1 : 0})} style={{padding: 12}}>
        <Text style={s.name}>{label}</Text>
      </Pressable>)}
    </View>
  </View>;
}
