import type { BibleFriendId } from './bibleFriends';

export const BIBLE_FRIEND_RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'UNIQUE', 'LEGENDARY', 'MIRACLE'] as const;
export type BibleFriendRarity = typeof BIBLE_FRIEND_RARITIES[number];

export const BIBLE_FRIEND_DESIGN_STYLES = [
  { id: 'base', name: '기본', rarity: 'COMMON', weight: 240 },
  { id: 'sunshine', name: '햇살 소풍', rarity: 'COMMON', weight: 160 },
  { id: 'scholar', name: '작은 학자', rarity: 'COMMON', weight: 140 },
  { id: 'gardener', name: '초록 정원사', rarity: 'UNCOMMON', weight: 120 },
  { id: 'sailor', name: '바다 선원', rarity: 'UNCOMMON', weight: 100 },
  { id: 'explorer', name: '숲 탐험가', rarity: 'UNCOMMON', weight: 80 },
  { id: 'festival', name: '등불 축제', rarity: 'RARE', weight: 65 },
  { id: 'starlight', name: '별빛 잠옷', rarity: 'RARE', weight: 45 },
  { id: 'royal', name: '로열 가든', rarity: 'EPIC', weight: 40 },
  { id: 'unique', name: '전용 유니크', rarity: 'UNIQUE', weight: 10 },
] as const satisfies readonly { id: string; name: string; rarity: BibleFriendRarity; weight: number }[];

export type BibleFriendStyleId = typeof BIBLE_FRIEND_DESIGN_STYLES[number]['id'];
export const LEGENDARY_CAT_ID = 'legendary-cat:unique' as const;
export const WINTER_COMPANION_IDS = ['winter-reindeer:unique', 'winter-owl:unique'] as const;
export type WinterCompanionId = typeof WINTER_COMPANION_IDS[number];
export function isWinterCompanion(id: string): id is WinterCompanionId {
  return id === WINTER_COMPANION_IDS[0] || id === WINTER_COMPANION_IDS[1];
}
export type BibleFriendDesignId = WinterCompanionId | typeof LEGENDARY_CAT_ID | `${BibleFriendId}:${BibleFriendStyleId}` | 'jesus:miracle';

export const BIBLE_FRIEND_DESIGN_SPECIES = [
  { id: 'david-lamb', name: '다윗의 양', uniqueName: '새벽 찬양' },
  { id: 'noah-bear', name: '노아의 곰', uniqueName: '무지개 방주 선장' },
  { id: 'jonah-whale', name: '요나의 고래', uniqueName: '별바다 항해자' },
  { id: 'daniel-lion', name: '다니엘의 사자', uniqueName: '새벽의 수호자' },
  { id: 'peace-dove', name: '평화의 비둘기', uniqueName: '올리브 정원의 전령' },
  { id: 'hope-rabbit', name: '소망 토끼', uniqueName: '달빛 정원사' },
  { id: 'word-fox', name: '말씀 여우', uniqueName: '별빛 서고지기' },
  { id: 'gentle-deer', name: '온유 사슴', uniqueName: '숲의 약속' },
  { id: 'companion-donkey', name: '동행 당나귀', uniqueName: '축제의 동행' },
  { id: 'joy-chick', name: '기쁨 병아리', uniqueName: '황금 밀밭의 노래' },
  { id: 'peace-penguin', name: '평안 펭귄', uniqueName: '오로라 우편배달부' },
  { id: 'love-otter', name: '사랑 수달', uniqueName: '진주빛 보물지기' },
  { id: 'patience-turtle', name: '인내 거북이', uniqueName: '오래된 정원의 파수꾼' },
 ] as const satisfies readonly { id: BibleFriendId; name: string; uniqueName: string }[];

export type BibleFriendDesign = Readonly<{
  id: BibleFriendDesignId;
  friendId: BibleFriendId | 'jesus' | 'legendary-cat' | 'winter-reindeer' | 'winter-owl';
  styleId: BibleFriendStyleId | 'miracle';
  name: string;
  rarity: BibleFriendRarity;
  weight: number;
  animationReady: boolean;
}>;

export const BIBLE_FRIEND_DESIGN_CATALOG: readonly BibleFriendDesign[] =
  [...BIBLE_FRIEND_DESIGN_SPECIES.flatMap(friend => BIBLE_FRIEND_DESIGN_STYLES.map(style => ({
    id: `${friend.id}:${style.id}` as BibleFriendDesignId,
    friendId: friend.id,
    styleId: style.id,
    name: style.id === 'unique' ? friend.uniqueName : `${friend.name} · ${style.name}`,
    rarity: style.rarity,
    weight: style.weight * 9899,
    animationReady: true,
  }))),
    {id: LEGENDARY_CAT_ID, friendId: 'legendary-cat', styleId: 'unique', name: '전설 고양이', rarity: 'LEGENDARY', weight: 1300000, animationReady: true},
    {id: 'winter-reindeer:unique', friendId: 'winter-reindeer', styleId: 'unique', name: '성탄 종소리 순록', rarity: 'LEGENDARY', weight: 0, animationReady: true},
    {id: 'winter-owl:unique', friendId: 'winter-owl', styleId: 'unique', name: '베들레헴 별 올빼미', rarity: 'LEGENDARY', weight: 0, animationReady: true},
    {id: 'jesus:miracle', friendId: 'jesus', styleId: 'miracle', name: '예수님', rarity: 'MIRACLE', weight: 13000, animationReady: true}];
