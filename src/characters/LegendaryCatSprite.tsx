import {Image, View} from 'react-native';

const columns = 12;
export const motions = {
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
export type Motion = keyof typeof motions;
export const reactions = ['happy', 'greet', 'bow', 'stretch', 'sleep'] as const;

export function LegendaryCatSprite({motion = 'idle', elapsed = 0, size = 96, frame, silhouette = false}: {
  motion?: Motion; elapsed?: number; size?: number; frame?: number; silhouette?: boolean;
}) {
  const atlas = require('../../assets/characters/bible-friends/legendary-cat/motions.png');
  const clip = motions[motion];
  const duration = clip.durations.reduce<number>((total, ms) => total + ms, 0);
  let remaining = Math.max(0, elapsed);
  if (motion === 'idle' || motion === 'walk' || motion === 'held') remaining %= duration;
  let index = 0;
  for (const ms of clip.durations) {
    if (remaining < ms || index === clip.durations.length - 1) break;
    remaining -= ms;
    index++;
  }
  return <View style={{width: size, height: size, overflow: 'hidden'}}>
    <Image accessible={false} source={atlas} resizeMode="stretch" fadeDuration={0}
      tintColor={silhouette ? '#000000' : undefined}
      style={{position: 'absolute', width: size * columns, height: size * Object.keys(motions).length,
        left: -(frame ?? index) * size, top: -clip.row * size}} />
  </View>;
}
