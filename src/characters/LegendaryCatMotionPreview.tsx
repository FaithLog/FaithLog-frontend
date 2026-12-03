import {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, Pressable, Text, View} from 'react-native';

import {LegendaryCatSprite, motions, reactions, type Motion} from './LegendaryCatSprite';
import {companionStyles as s} from '../companions/companionStyles';

const size = 120;
const basics = [['walk', '걷기'], ['held', '들리기'], ['land', '착지']] as const;

export function LegendaryCatMotionPreview() {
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
      <LegendaryCatSprite motion={motion} frame={frame} size={size} />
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
