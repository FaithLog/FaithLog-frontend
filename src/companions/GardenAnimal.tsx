import {useEffect, useMemo, useRef, useState} from 'react';
import {PanResponder, Platform, Pressable, StyleSheet, type ViewStyle, View} from 'react-native';
import {BibleFriendDesignSprite} from '../characters/BibleFriendDesignSprite';
import {BibleFriendFarmSprite} from '../characters/BibleFriendFarmSprite';
import type {FarmRuntimeAction} from './companionFarmVisual';
import {LegendaryCatSprite, motions, reactions} from '../characters/LegendaryCatSprite';
import {WinterCompanionSprite} from '../characters/WinterCompanionSprite';
import {isWinterCompanion, LEGENDARY_CAT_ID, type BibleFriendDesignId} from '../characters/bibleFriendDesignCatalog';
import {DRAG_THRESHOLD, GARDEN_ANIMAL_SIZE, type GardenAgent, type GardenPoint} from './gardenMotion';

type Props = {
  designId: BibleFriendDesignId; name: string; agent: GardenAgent; elapsed: number; reduceMotion: boolean;
  previewOnly?: boolean;
  enableCatReaction?: boolean;
  evolutionStage?: 0|1|2; selected?: boolean; instanceId?:string;
  farmAction?:FarmRuntimeAction; farmActionElapsedMs?:number;
  onGrab: () => void; onMove: (point: GardenPoint) => void;
  onRelease: (dragged: boolean) => void; onReact: () => void;
};
export function GardenAnimal(props: Props) {
  const latest = useRef(props); latest.current = props;
  const nextReaction = useRef(0);
  const lastReactionAt = useRef(-Infinity);
  const [specialReaction, setSpecialReaction] = useState<{motion: typeof reactions[number]; start: number} | null>(null);
  const react = () => {
    const current = latest.current;
    if ((current.designId !== LEGENDARY_CAT_ID && !isWinterCompanion(current.designId)) || !current.enableCatReaction) return;
    const now = Date.now();
    if (now - lastReactionAt.current < 100) return;
    lastReactionAt.current = now;
    setSpecialReaction({motion: reactions[nextReaction.current]!, start: current.elapsed});
    nextReaction.current = (nextReaction.current + 1) % reactions.length;
  };
  const reactRef = useRef(react); reactRef.current = react;
  const origin = useRef<GardenPoint>({x: 0, y: 0});
  const dragged = useRef(false);
  const clearClick = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {if (clearClick.current !== null) clearTimeout(clearClick.current);}, []);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: () => true,
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      if (clearClick.current !== null) clearTimeout(clearClick.current);
      dragged.current = false; origin.current = latest.current.agent.position;
      setSpecialReaction(null);
      latest.current.onGrab();
    },
    onPanResponderMove: (_event, gesture) => {
      if (Math.hypot(gesture.dx, gesture.dy) >= DRAG_THRESHOLD) dragged.current = true;
      if (dragged.current) latest.current.onMove({x: origin.current.x + gesture.dx, y: origin.current.y + gesture.dy});
    },
    onPanResponderRelease: () => {
      latest.current.onRelease(dragged.current);
      if (!dragged.current) reactRef.current();
      // Ignore a synthetic click following the drag; preserve subsequent keyboard activation.
      clearClick.current = setTimeout(() => {dragged.current = false; clearClick.current = null;}, 100);
    },
    onPanResponderTerminate: () => {latest.current.onRelease(true); dragged.current = true; clearClick.current = setTimeout(() => {dragged.current = false; clearClick.current = null;}, 100);},
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }), []);
  const {agent, elapsed, reduceMotion, designId, name, onReact, onMove, onRelease, evolutionStage = 0, selected = false, farmAction, farmActionElapsedMs = 0} = props;
  const lifted = agent.motion === 'held';
  const elapsedReaction = specialReaction ? Math.max(0, elapsed - specialReaction.start) : 0;
  const reaction = specialReaction && !lifted && agent.motion !== 'land' &&
    (reduceMotion || elapsedReaction < motions[specialReaction.motion].durations.reduce<number>((total, ms) => total + ms, 0))
    ? specialReaction.motion : undefined;
  const onTap = () => {react(); onReact();};
  return <View {...(props.previewOnly ? {} : responder.panHandlers)}
    style={[styles.animal, {left:agent.position.x,top:agent.position.y,zIndex:lifted ? 1000 : Math.round(agent.position.y)}, Platform.OS === 'web' && !props.previewOnly ? styles.webTouch : null,selected ? styles.selected : null]}
    testID={`garden-animal-${props.instanceId??designId}`}>
    <Pressable
    accessibilityRole="button" accessibilityLabel={`${name} 인사하기`}
    accessibilityHint={props.previewOnly ? "누르면 인사해요." : "누르면 인사하고, 끌어서 위치를 옮길 수 있어요. 접근성 동작으로도 이동할 수 있어요."}
    accessibilityActions={props.previewOnly ? [] : [{name:'moveLeft',label:'왼쪽으로 이동'},{name:'moveRight',label:'오른쪽으로 이동'},{name:'moveUp',label:'위로 이동'},{name:'moveDown',label:'아래로 이동'}]}
    onAccessibilityAction={event => {
      if (props.previewOnly) return;
      const offsets: Record<string, GardenPoint> = {moveLeft:{x:-20,y:0},moveRight:{x:20,y:0},moveUp:{x:0,y:-20},moveDown:{x:0,y:20}};
      const offset = offsets[event.nativeEvent.actionName]; if (!offset) return;
      onMove({x: agent.position.x + offset.x, y: agent.position.y + offset.y}); onRelease(true);
    }}
    onAccessibilityTap={onTap}
    onPress={() => {if (!dragged.current) onTap();}}
    style={styles.touch}>
    <View pointerEvents="none" style={{transform:[{scaleX:agent.facing},{translateY:lifted && !reduceMotion ? -5 : 0},{scale:lifted && !reduceMotion ? 1.04 : 1}]}}>
       {designId === LEGENDARY_CAT_ID ? (
        <LegendaryCatSprite motion={reaction ?? (reduceMotion ? 'idle' : agent.motion)}
          elapsed={reaction ? elapsedReaction : reduceMotion ? 0 : Math.max(0, elapsed - agent.motionSince)}
          {...(reduceMotion ? {frame: reaction ? 2 : 0} : {})} size={GARDEN_ANIMAL_SIZE}/>
      ) : isWinterCompanion(designId) ? (
        <WinterCompanionSprite designId={designId} keepReactionMounted motion={reaction ? 'happy' : reduceMotion ? 'idle' : agent.motion}
          elapsedMs={reaction ? elapsedReaction : reduceMotion ? 0 : Math.max(0, elapsed - agent.motionSince)}
          {...(reaction ? {reaction} : {})} reduceMotion={reduceMotion} size={GARDEN_ANIMAL_SIZE} silhouette={false}/>
      ) : evolutionStage > 0 || farmAction ? (
        <BibleFriendFarmSprite designId={designId} evolutionStage={evolutionStage}
          motion={reduceMotion ? 'idle' : farmAction ? 'idle' : agent.motion}
          elapsedMs={reduceMotion ? 0 : farmAction ? farmActionElapsedMs : Math.max(0,elapsed-agent.motionSince)}
          {...(farmAction ? {farmAction} : {})} farmActionElapsedMs={farmActionElapsedMs}
          reduceMotion={reduceMotion} size={GARDEN_ANIMAL_SIZE}/>
      ) : (
        <BibleFriendDesignSprite designId={designId} keepFramesMounted
          motion={reduceMotion ? 'idle' : agent.motion}
          elapsedMs={reduceMotion ? 0 : Math.max(0,elapsed-agent.motionSince)}
          size={GARDEN_ANIMAL_SIZE}/>
      )}
    </View>
    </Pressable>
  </View>;
}
const styles = StyleSheet.create({
  touch:{width:GARDEN_ANIMAL_SIZE,height:GARDEN_ANIMAL_SIZE},
  selected:{borderWidth:1,borderColor:'#2368D3',borderRadius:16},
  animal:{position:'absolute',width:GARDEN_ANIMAL_SIZE,height:GARDEN_ANIMAL_SIZE},
  webTouch:{touchAction:'none',userSelect:'none'} as ViewStyle,
});
