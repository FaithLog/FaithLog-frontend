import {useState} from 'react';
import {Image, View} from 'react-native';

import type {WinterCompanionId} from './bibleFriendDesignCatalog';
import {getBibleFriendDesignMotionLayout} from './bibleFriendDesignMotionLayout';
import {motions, type reactions} from './LegendaryCatSprite';
import type {BibleFriendMotion} from './bibleFriendMotionTimeline';

export function WinterCompanionSprite({designId, motion, elapsedMs, size, silhouette, reaction, reduceMotion, keepReactionMounted}: {
  designId: WinterCompanionId; motion: BibleFriendMotion; elapsedMs: number; size: number; silhouette: boolean; reaction?: typeof reactions[number]; reduceMotion?: boolean; keepReactionMounted?: boolean;
}) {
  const reindeer = designId === 'winter-reindeer:unique';
  const [loadedReactionAtlas, setLoadedReactionAtlas] = useState<number | null>(null);
  const source = reindeer
    ? require('../../assets/characters/bible-friends/winter/reindeer.png')
    : require('../../assets/characters/bible-friends/winter/owl.png');
  const layout = getBibleFriendDesignMotionLayout(motion, elapsedMs, size);
  const reactionAtlas = reindeer
    ? require('../../assets/characters/bible-friends/winter/reindeer-reactions.png')
    : require('../../assets/characters/bible-friends/winter/owl-reactions.png');
  const tintColor = silhouette ? '#000000' : undefined;
  const imageStyle = {position: 'absolute' as const, width: layout.width, height: layout.height};
  let {left, top} = layout;
  let reactionFrame = 0;
  let reactionRow = 0;
  const alternate = reaction && reaction !== 'happy' ? reaction : null;
  if (alternate) {
    reactionRow = {bow: 0, greet: 1, sleep: 2, stretch: 3}[alternate];
    const duration = motions[alternate].durations.reduce<number>((sum, ms) => sum + ms, 0);
    reactionFrame = reduceMotion ? 2 : Math.min(3, Math.floor(elapsedMs / duration * 4));
  }
  if (reaction && reduceMotion) {
    left = -2 * layout.size;
    top = -2 * layout.size;
  }

  const showReaction = alternate !== null && loadedReactionAtlas === reactionAtlas;
  return <View style={{width: layout.size, height: layout.size, overflow: 'hidden'}}>
    <Image accessible={false} source={source} resizeMode="stretch" fadeDuration={0} tintColor={tintColor}
      style={{...imageStyle, left, top, opacity: showReaction ? 0 : 1}} />
    {keepReactionMounted || alternate ? <Image accessible={false} source={reactionAtlas}
      resizeMode="stretch" fadeDuration={0} tintColor={tintColor}
      onLoad={() => setLoadedReactionAtlas(reactionAtlas)}
      style={{...imageStyle, left: -reactionFrame * layout.size, top: -reactionRow * layout.size,
        opacity: showReaction ? 1 : 0}} /> : null}
  </View>;
}
