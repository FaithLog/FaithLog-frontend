import {Image, View} from 'react-native';

import type {WinterCompanionId} from './bibleFriendDesignCatalog';
import {getBibleFriendDesignMotionLayout} from './bibleFriendDesignMotionLayout';
import {motions, type reactions} from './LegendaryCatSprite';
import type {BibleFriendMotion} from './bibleFriendMotionTimeline';

export function WinterCompanionSprite({designId, motion, elapsedMs, size, silhouette, reaction, reduceMotion}: {
  designId: WinterCompanionId; motion: BibleFriendMotion; elapsedMs: number; size: number; silhouette: boolean; reaction?: typeof reactions[number]; reduceMotion?: boolean;
}) {
  const reindeer = designId === 'winter-reindeer:unique';
  let source = reindeer
    ? require('../../assets/characters/bible-friends/winter/reindeer.png')
    : require('../../assets/characters/bible-friends/winter/owl.png');
  const layout = getBibleFriendDesignMotionLayout(motion, elapsedMs, size);
  let {left, top} = layout;
  if (reaction && reaction !== 'happy') {
    source = reindeer
      ? require('../../assets/characters/bible-friends/winter/reindeer-reactions.png')
      : require('../../assets/characters/bible-friends/winter/owl-reactions.png');
    const row = {bow: 0, greet: 1, sleep: 2, stretch: 3}[reaction];
    const duration = motions[reaction].durations.reduce<number>((sum, ms) => sum + ms, 0);
    const frame = reduceMotion ? 2 : Math.min(3, Math.floor(elapsedMs / duration * 4));
    left = -frame * layout.size;
    top = -row * layout.size;
  } else if (reaction && reduceMotion) {
    left = -2 * layout.size;
    top = -2 * layout.size;
  }
  return <View style={{width: layout.size, height: layout.size, overflow: 'hidden'}}>
    <Image accessible={false} source={source} resizeMode="stretch" fadeDuration={0}
      tintColor={silhouette ? '#000000' : undefined}
      style={{position: 'absolute', width: layout.width, height: layout.height, left, top}} />
  </View>;
}
