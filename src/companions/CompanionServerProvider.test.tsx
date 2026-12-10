import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('react-native', async () => {
  const {createElement} = await import('react');
  const host = (name: string) => ({children, ...props}: React.PropsWithChildren<Record<string, unknown>>) => createElement(name, props, children);
  return {Modal: ({visible,children}: React.PropsWithChildren<{visible:boolean}>)=>visible?createElement('Modal',{},children):null, ScrollView: host('ScrollView'), View: host('View'), Text: host('Text'), Pressable: host('Pressable'), StyleSheet: {create: (s: unknown) => s, absoluteFill: {}},
    AppState: {currentState: 'active', addEventListener: () => ({remove: vi.fn()})},
    BackHandler: {addEventListener: () => ({remove: vi.fn()})}};
});
vi.mock('../components/ui', async () => {
  const {createElement} = await import('react');
  const host = (name: string) => ({children, ...props}: React.PropsWithChildren<Record<string, unknown>>) => createElement(name, props, children);
  const Button = host('Button');
  return {FaithLogHeaderIconButton: Button, Button, TextField: host('TextField'), Chip: host('Chip'), DangerConfirmSheet: (props: {visible: boolean; onConfirm: () => void; onCancel: () => void}) => props.visible ? createElement('ConfirmSheet', props) : null};
});
vi.mock('../characters/BibleFriendDesignSprite', async () => ({BibleFriendDesignSprite: (props: Record<string, unknown>) => React.createElement('Sprite', props)}));
vi.mock('../characters/BibleFriendFarmSprite', () => ({BibleFriendFarmSprite: (props: Record<string, unknown>) => React.createElement('FarmSprite', props)}));
vi.mock('./GardenBackground', () => ({GardenBackground: (props: Record<string, unknown>) => React.createElement('GardenBackground', props)}));
vi.mock('./FarmHudAssets', () => ({FarmHudIcon: () => null}));
vi.mock('./CompanionDrawScene', () => ({CompanionDrawScene: (props: {onComplete: () => void}) => React.createElement('DrawScene', props)}));


import {CompanionProvider,isCompanionPreviewEnabled,useCompanions} from './CompanionProvider';
import {CompanionManagePage} from './CompanionManagePage';
import {CompanionMissionsPage} from './CompanionMissionsPage';
import type {CompanionServerApi,ServerSnapshot,CompanionInstance} from './companionServerContract';
import {BIBLE_FRIEND_DESIGN_CATALOG} from '../characters/bibleFriendDesignCatalog';
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let current:ReturnType<typeof useCompanions>;let tree:ReactTestRenderer|undefined;
function Probe(){current=useCompanions();return null;}
function snapshot(balance=1000):ServerSnapshot{return{balance,inventory:{'david-lamb:base':2},garden:{version:0,backgroundId:null,placements:[]},daily:{recordDate:'2026-11-12',serverNow:'2026-11-12T00:00:00Z',totalAwardedPoints:900,missions:[{mission:'QUIET_TIME',status:'INCOMPLETE',points:30},{mission:'PRAYER',status:'READY',points:30},{mission:'BIBLE',status:'INCOMPLETE',points:30}]},attendance:{date:'2026-11-12',points:10,claimed:false,balance},periods:{serverNow:'2026-11-12T00:00:00Z',balance,missions:[]},backgrounds:[],pool:null,prices:{COMMON:10,UNCOMMON:15,RARE:25,EPIC:40,UNIQUE:50,LEGENDARY:50,MIRACLE:1000000},history:[],catalog:BIBLE_FRIEND_DESIGN_CATALOG.map(d=>d.id)};}
function apiFor(s:ServerSnapshot):CompanionServerApi{return{load:vi.fn(async()=>s),garden:vi.fn(async g=>g),claim:vi.fn(async()=>({balance:s.balance,attendance:s.attendance})),draw:vi.fn(),sell:vi.fn()};}
async function mount(api:CompanionServerApi,key='account'){await act(async()=>{tree=create(<CompanionProvider api={api} key={key}><Probe /></CompanionProvider>);});}
beforeEach(()=>vi.useFakeTimers());
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;vi.useRealTimers();vi.restoreAllMocks();});
describe('server companion state ownership',()=>{
 it('shows previous-week mission dates, opens that week and credits confirmed rewards once',async()=>{
  const s=snapshot();
  const period={periodStart:'2026-11-30',periodEnd:'2026-12-06',availableAt:'2026-12-06T15:00:00Z',expiresAt:'2026-12-13T15:00:00Z'};
  s.periods.missions=[
   {...period,mission:'WEEKLY_SUBMISSION',points:200,status:'INCOMPLETE'},
   {...period,mission:'WEEKLY_NO_PENALTY',points:300,status:'INCOMPLETE'},
  ];
  const api=apiFor(s);
  const activity=vi.fn();
  api.claim=vi.fn(async id=>{
   const code=id==='submission'?'WEEKLY_SUBMISSION':'WEEKLY_NO_PENALTY';
   const item=s.periods.missions.find(m=>m.mission===code)!;
   if(item.status==='INCOMPLETE')throw new Error('not ready');
   if(item.status==='READY'){s.balance+=item.points;s.periods={...s.periods,balance:s.balance,missions:s.periods.missions.map(m=>m.mission===code?{...m,status:'CLAIMED'}:m)};}
   return {balance:s.balance,periods:s.periods};
  });
  await act(async()=>{tree=create(<CompanionProvider api={api}><Probe/><CompanionMissionsPage onActivity={activity}/></CompanionProvider>);});
  const button=(label:string)=>tree!.root.findAllByType('Button' as React.ElementType).find(n=>n.props.accessibilityLabel===label)!;
  await act(async()=>button('주간 미션 보기').props.onPress());
  expect(JSON.stringify(tree!.toJSON())).toContain('2026-11-30');
  await act(async()=>button('전주 경건 체크 제출 하러 가기').props.onPress());
  expect(activity).toHaveBeenCalledWith('devotion','2026-11-30');
  expect(button('전주 벌금 없음 보상 받기').props.disabled).toBe(true);
  s.periods={...s.periods,missions:s.periods.missions.map(m=>({...m,status:'READY'}))};
  await act(async()=>current.refresh());
  await act(async()=>button('완료한 미션 보상 모두 받기').props.onPress());
  expect(current.state.points).toBe(1500);
  expect(button('전주 경건 체크 제출 수령 완료').props.disabled).toBe(true);
  expect(button('전주 벌금 없음 수령 완료').props.disabled).toBe(true);
  expect(api.claim).toHaveBeenCalledTimes(2);
  await act(async()=>current.refresh());
  expect(current.state.points).toBe(1500);
  expect(button('완료한 미션 보상 모두 받기').props.disabled).toBe(true);
 });
 it('uses wallet balance without adding campus reward totals or demo inventory',async()=>{await mount(apiFor(snapshot(7)));expect(current.state.points).toBe(7);expect(current.state.inventory).toEqual({'david-lamb:base':2});expect(current.state.equipped).toEqual([]);expect(current.state.backgroundId).toBe('default');});
 it('never credits a failed reward locally and recovers only from a fresh server snapshot',async()=>{const s=snapshot(7);const api=apiFor(s);api.claim=vi.fn(async()=>{throw new Error('offline');});await mount(api);await act(async()=>{expect(await current.perform!({type:'claim',missionId:'prayer',periodKey:'server',status:'ready'})).toBe(false);});expect(current.state.points).toBe(7);expect(current.daily.error).not.toBe('');s.balance=37;await act(async()=>current.refresh());expect(current.state.points).toBe(37);expect(current.daily.error).toBe('');});
 it('applies selections immediately and batches changes after the last tap without reloading', async()=>{
  const s=snapshot(); const api=apiFor(s);
  api.garden=vi.fn(async g=>{s.garden={...g,version:g.version+1};return s.garden;});
  await mount(api);
  await act(async()=>{await current.perform!({type:'equip',designId:'david-lamb:base'});});
  expect(current.state.equipped).toEqual(['david-lamb:base']);
  await act(async()=>{vi.advanceTimersByTime(500);});
  await act(async()=>{await current.perform!({type:'equip',designId:'david-lamb:base'});});
  await act(async()=>{await current.perform!({type:'equip',designId:'david-lamb:base'});});
  await act(async()=>{vi.advanceTimersByTime(699);});
  expect(api.garden).not.toHaveBeenCalled();
  await act(async()=>{vi.advanceTimersByTime(1);});
  expect(api.garden).toHaveBeenCalledTimes(1);
  expect(api.load).toHaveBeenCalledTimes(1);
  expect(current.gardenSaving).toBe(false);
 });
 it('keeps newer edits while an earlier save completes and uses the returned version',async()=>{
  const api=apiFor(snapshot()); let release!:()=>void;
  api.garden=vi.fn(async g=>{await new Promise<void>(r=>{release=r;});return {...g,version:g.version+1};});
  await mount(api);
  await act(async()=>{await current.perform!({type:'equip',designId:'david-lamb:base'});});
  await act(async()=>{vi.advanceTimersByTime(700);});
  await act(async()=>{await current.perform!({type:'equip',designId:'david-lamb:base'});});
  expect(current.state.equipped).toEqual([]);
  await act(async()=>release());
  expect(current.state.equipped).toEqual([]);
  expect(current.gardenSaving).toBe(true);
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(api.garden).toHaveBeenCalledTimes(2);
  expect(vi.mocked(api.garden).mock.calls[1]![0]).toMatchObject({version:1,placements:[]});
  await act(async()=>release());
  expect(current.gardenSaving).toBe(false);
 });
 it('rolls back a failed automatic save and exposes recovery',async()=>{
  const api=apiFor(snapshot());api.garden=vi.fn(async()=>{throw new Error('offline');});await mount(api);
  await act(async()=>{await current.perform!({type:'equip',designId:'david-lamb:base'});});
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(current.state.equipped).toEqual([]);
  expect(current.error).toContain('정원 변경을 저장하지 못했어요');
  expect(current.gardenSaving).toBe(false);
  await act(async()=>current.refresh());
  expect(current.error).toBe('');
 });
 it('unequips exact duplicate instances even when an unrelated snapshot request fails', async()=>{
  const s=snapshot();
  const first='00000000-0000-4000-8000-000000000001';
  const second='00000000-0000-4000-8000-000000000002';
  s.garden={version:4,backgroundId:null,placements:[
   {slot:1,designId:'david-lamb:base',instanceId:first,x:0.5,y:0.5},
   {slot:2,designId:'david-lamb:base',instanceId:second,x:0.5,y:0.5},
  ]};
  const api=apiFor(s);
  api.load=vi.fn(async onCollection=>{onCollection?.(s);throw new Error('catalog unavailable');});
  api.garden=vi.fn(async g=>({...g,version:g.version+1}));
  await mount(api);
  expect(current.serverSnapshot).toBeNull();
  expect(current.error).not.toBe('');
  await act(async()=>{expect(await current.perform!({type:'unequip-instance',instanceId:first})).toBe(true);});
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(api.garden).toHaveBeenCalledWith({version:4,backgroundId:null,placements:[
   {slot:1,designId:'david-lamb:base',instanceId:second,x:0.5,y:0.5},
  ]});
  expect(current.state.equipped).toEqual(['david-lamb:base']);
  expect(current.state.inventory).toEqual(s.inventory);
  await act(async()=>{expect(await current.perform!({type:'unequip-instance',instanceId:second})).toBe(true);});
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(api.garden).toHaveBeenLastCalledWith({version:5,backgroundId:null,placements:[]});
  expect(current.state.equipped).toEqual([]);
  expect(current.state.inventory).toEqual(s.inventory);
  expect(current.gardenSaving).toBe(false);
 });
 it('places new owned animals despite a failed mission snapshot and saves both exact instances',async()=>{
  const s=snapshot();s.garden.version=4;
  const first='00000000-0000-4000-8000-000000000001';
  const second='00000000-0000-4000-8000-000000000002';
  const api=apiFor(s);
  api.load=vi.fn(async onCollection=>{onCollection?.(s);throw new Error('missions unavailable');});
  api.garden=vi.fn(async g=>({...g,version:g.version+1}));
  await mount(api);
  expect(current.serverSnapshot).toBeNull();
  expect(current.error).not.toBe('');
  await act(async()=>{
   expect(await current.perform!({type:'equip-instance',designId:'david-lamb:base',instanceId:first})).toBe(true);
   expect(await current.perform!({type:'equip-instance',designId:'david-lamb:base',instanceId:second})).toBe(true);
   expect(await current.perform!({type:'equip-instance',designId:'david-lamb:base',instanceId:second})).toBe(false);
  });
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(api.garden).toHaveBeenCalledWith({version:4,backgroundId:null,placements:[
   {slot:1,designId:'david-lamb:base',instanceId:first,x:.5,y:.5},
   {slot:2,designId:'david-lamb:base',instanceId:second,x:.5,y:.5},
  ]});
  expect(current.state.equipped).toHaveLength(2);
  expect(current.state.inventory).toEqual(s.inventory);
  expect(current.gardenSaving).toBe(false);
 });
 it('does not permit placement after a failed collection read until a fresh read succeeds',async()=>{
  const s=snapshot();const api=apiFor(s);await mount(api);
  api.load=vi.fn(async()=>{throw new Error('garden unavailable');});
  await act(async()=>current.refresh());
  const action={type:'equip-instance',designId:'david-lamb:base',instanceId:'00000000-0000-4000-8000-000000000001'} as const;
  await act(async()=>{expect(await current.perform!(action)).toBe(false);});
  expect(api.garden).not.toHaveBeenCalled();
  api.load=vi.fn(async onCollection=>{onCollection?.(s);throw new Error('missions unavailable');});
  await act(async()=>current.refresh());
  await act(async()=>{expect(await current.perform!(action)).toBe(true);});
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(api.garden).toHaveBeenCalledTimes(1);
 });
 it('requires a new garden read after a failed removal save',async()=>{
  const s=snapshot();
  const id='00000000-0000-4000-8000-000000000001';
  s.garden={version:3,backgroundId:null,placements:[{slot:1,designId:'david-lamb:base',instanceId:id,x:0.5,y:0.5}]};
  const api=apiFor(s);
  api.garden=vi.fn(async()=>{throw new Error('offline');});
  await mount(api);
  await act(async()=>{expect(await current.perform!({type:'unequip-instance',instanceId:id})).toBe(true);});
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(current.state.equipped).toEqual(['david-lamb:base']);
  await act(async()=>{expect(await current.perform!({type:'unequip-instance',instanceId:id})).toBe(false);});
  expect(api.garden).toHaveBeenCalledTimes(1);
  await act(async()=>current.refresh());
  api.garden=vi.fn(async g=>({...g,version:g.version+1}));
  await act(async()=>{expect(await current.perform!({type:'unequip-instance',instanceId:id})).toBe(true);});
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(current.state.equipped).toEqual([]);
 });
 it('applies a confirmed mission response without reloading garden, catalog or inventory',async()=>{
  const s=snapshot(7);const api=apiFor(s);await mount(api);
  api.claim=vi.fn(async()=>({balance:37,daily:{...s.daily,missions:s.daily.missions.map(m=>m.mission==='PRAYER'?{...m,status:'CLAIMED' as const}:m)}}));
  await act(async()=>{expect(await current.perform!({type:'claim',missionId:'prayer',periodKey:'server',status:'ready'})).toBe(true);});
  expect(current.state.points).toBe(37);expect(current.state.claimed).toContain('2026-11-12:prayer');
  expect(api.load).toHaveBeenCalledTimes(1);expect(current.state.inventory).toEqual(s.inventory);
 });
 it('claims a ready mission even when the companion snapshot fails', async () => {
  const s = snapshot(7);
  const api = apiFor(s);
  api.load = vi.fn(async (onCollection, onBalance, onMissions) => {
   onCollection?.(s);
   onBalance?.(s.balance);
   onMissions?.({attendance: s.attendance});
   throw new Error('catalog unavailable');
  });
  api.claim = vi.fn(async () => ({
   balance: 17, attendance: {...s.attendance, claimed: true, balance: 17},
  }));
  await mount(api);
  expect(current.serverSnapshot).toBeNull();
  expect(current.missionProgress?.attendance?.claimed).toBe(false);
  await act(async () => {
   expect(await current.perform!({type:'claim', missionId:'attendance', periodKey:'server', status:'ready'})).toBe(true);
  });
  expect(current.missionProgress?.attendance?.claimed).toBe(true);
  expect(current.state.points).toBe(17);
  expect(current.state.inventory).toEqual(s.inventory);
 });
 it('refreshes draft eligibility and claims attendance while the garden is still loading', async () => {
  const s = snapshot(1000);
  const api = apiFor(s);
  let finishGarden!: (value: ServerSnapshot) => void;
  api.load = vi.fn(() => new Promise<ServerSnapshot>(resolve => {finishGarden = resolve;}));
  api.loadMissions = vi.fn(async report => report({daily: s.daily, attendance: s.attendance}));
  api.claim = vi.fn(async () => ({
   balance: 1050, attendance: {...s.attendance, balance: 1050, claimed: true},
  }));
  await mount(api);
  expect(current.busy).toBe(true);
  await act(async () => current.refreshDaily());
  expect(current.daily.snapshot?.missions.find(mission => mission.mission === 'PRAYER')?.status).toBe('READY');
  await act(async () => {
   expect(await current.perform!({type:'claim', missionId:'attendance', periodKey:'server', status:'ready'})).toBe(true);
  });
  await act(async () => finishGarden(s));
  expect(current.missionProgress?.attendance?.claimed).toBe(true);
  expect(current.state.points).toBe(1050);
 });
 it('reveals a confirmed draw when the rest of the companion data fails', async () => {
  const s = snapshot(1000);
  const api = apiFor(s);
  const pool = {poolVersion: 'standard-v2', unitCost: 100, totalWeight: 1, entries: [
   {designId: 'david-lamb:base' as const, weight: 1},
  ]};
  api.load = vi.fn(async (_collection, _balance, _missions, onPool) => {
   onPool?.(pool);
   throw new Error('catalog unavailable');
  });
  api.draw = vi.fn(async () => ({
   operationId: 'draw-1', designIds: ['david-lamb:base' as const], pointDelta: -100,
   balance: 900, policyVersion: 'standard-v2', quantity: 1, unitPrice: 100,
  }));
  await mount(api);
  expect(current.serverSnapshot).toBeNull();
  expect(current.drawPool).toEqual(pool);
  await act(async () => {
   expect(await current.executeDraw!(1)).toEqual(['david-lamb:base']);
  });
  expect(current.state.points).toBe(900);
  expect(api.draw).toHaveBeenCalledOnce();
 });
 it('preserves pending garden edits and rejects repeated mission taps during a claim',async()=>{
  const s=snapshot(7);const api=apiFor(s);let release!:()=>void;
  api.claim=vi.fn(async()=>{await new Promise<void>(resolve=>{release=resolve;});return{balance:37,daily:s.daily};});
  await mount(api);let first!:Promise<boolean>;
  await act(async()=>{first=current.perform!({type:'claim',missionId:'prayer',periodKey:'server',status:'ready'});await Promise.resolve();});
  await act(async()=>{expect(await current.perform!({type:'claim',missionId:'prayer',periodKey:'server',status:'ready'})).toBe(false);await current.perform!({type:'equip',designId:'david-lamb:base'});});
  await act(async()=>{release();expect(await first).toBe(true);});
  expect(current.state.points).toBe(37);expect(current.state.equipped).toEqual(['david-lamb:base']);
  expect(api.claim).toHaveBeenCalledTimes(1);expect(api.load).toHaveBeenCalledTimes(1);
  await act(async()=>{vi.advanceTimersByTime(700);});
  expect(api.garden).toHaveBeenCalledTimes(1);expect(current.state.points).toBe(37);
 });
 it('ignores an old account response after the provider is replaced',async()=>{let resolve!:(s:ServerSnapshot)=>void;const slow=apiFor(snapshot());slow.load=vi.fn(()=>new Promise<ServerSnapshot>(r=>{resolve=r;}));await mount(slow,'old');await act(async()=>tree!.unmount());tree=undefined;const s=snapshot(0);s.inventory={};await mount(apiFor(s),'new');await act(async()=>resolve(snapshot(9999)));expect(current.state.points).toBe(0);expect(current.state.inventory).toEqual({});});
});

it('enables the server economy in production builds',()=>{vi.stubGlobal('__DEV__',false);try{expect(isCompanionPreviewEnabled()).toBe(true);}finally{vi.unstubAllGlobals();}});

const petId='12345678-1234-1234-1234-123456789abc';
const petState:CompanionInstance={
 instanceId:petId,designId:'david-lamb:base',level:1,growthXp:0,totalEarnedXp:0,
 careDays:0,version:0,stats:{satiety:100,cleanliness:100,joy:100,affection:100,health:100},
 lastCaredAt:'2026-11-18T00:00:00Z',nextEvolution:null,canEvolve:false,
};
describe('individual companion concurrent request safety',()=>{
 it('reuses the same idempotency key when a care response is lost',async()=>{
  const api=apiFor(snapshot());
  api.instances=vi.fn(async()=>[petState]);
  let attempts=0;
  api.careInstance=vi.fn(async()=>{
   attempts++;
   if(attempts===1)throw new TypeError('response lost after commit');
   return {...petState,version:1,growthXp:15,totalEarnedXp:15};
  });
  await mount(api);
  await act(async()=>{await current.careInstance!(petId,'FEED');});
  expect(current.instances?.[0]?.version).toBe(0);
  await act(async()=>{await current.careInstance!(petId,'FEED');});
  expect(current.instances?.[0]?.version).toBe(1);
  const calls=vi.mocked(api.careInstance).mock.calls;
  expect(calls).toHaveLength(2);
  expect(calls[0]?.[3]).toBe(calls[1]?.[3]);
  expect(calls[0]?.[2]).toBe(calls[1]?.[2]);
 });

 it('never lets an older GET overwrite a completed care version',async()=>{
  const api=apiFor(snapshot());
  let reads=0;
  let deliverRead!:(pets:CompanionInstance[])=>void;
  api.instances=vi.fn(async()=>{
   reads++;
   if(reads===1)return[petState];
   return new Promise<CompanionInstance[]>(resolve=>{deliverRead=resolve;});
  });
  let deliverCare!:(pet:CompanionInstance)=>void;
  api.careInstance=vi.fn(async()=>{
   return new Promise<CompanionInstance>(resolve=>{deliverCare=resolve;});
  });
  await mount(api);
  let care!:Promise<void>;
  await act(async()=>{care=current.careInstance!(petId,'FEED');await Promise.resolve();});
  let reading!:Promise<void>;
  await act(async()=>{reading=current.refresh();await Promise.resolve();await Promise.resolve();});
  await act(async()=>{
   deliverCare({...petState,version:1,growthXp:15,totalEarnedXp:15});
   await care;
  });
  expect(current.instances?.[0]?.version).toBe(1);
  await act(async()=>{deliverRead([petState]);await reading;});
  expect(current.instances?.[0]?.version).toBe(1);
  expect(current.instances?.[0]?.growthXp).toBe(15);
 });
});

describe('sale availability respects protected copies and separate shard eligibility',()=>{
 it('disables selling when all duplicates are deployed or otherwise protected',async()=>{
  const api=apiFor(snapshot());
  api.saleAvailability=vi.fn(async()=>({
   designId:'david-lamb:base' as const,ownedQuantity:2,sellableQuantity:0,
  }));
  await act(async()=>{
   tree=create(<CompanionProvider api={api}><CompanionManagePage/></CompanionProvider>);
  });
  const card=tree!.root.findAllByType('Pressable' as React.ElementType)
   .find(item=>String(item.props.accessibilityLabel??'').includes('2마리 보유'));
  expect(card).toBeDefined();
  await act(async()=>card!.props.onPress());
  const confirm=tree!.root.findAllByType('Button' as React.ElementType)
   .find(item=>item.props.accessibilityLabel==='중복 동물 판매 확인');
  expect(confirm?.props.disabled).toBe(true);
  expect(api.saleAvailability).toHaveBeenCalledWith('david-lamb:base');
  expect(tree!.root.findAllByType('Text' as React.ElementType)
   .map(item=>JSON.stringify(item.props.children)).join(' ')).toContain('실제 판매 가능 0마리');
 });
 it('uses server sellable count instead of raw inventory minus one',async()=>{
  const s=snapshot();s.inventory={'david-lamb:base':3};
  const api=apiFor(s);
  api.growthShards=vi.fn(async()=>10);
  api.exchangeShard=vi.fn();
  api.saleAvailability=vi.fn(async()=>({
   designId:'david-lamb:base' as const,ownedQuantity:3,sellableQuantity:1,shardExchangeableQuantity:0,
  }));
  await act(async()=>{
   tree=create(<CompanionProvider api={api}><CompanionManagePage/></CompanionProvider>);
  });
  const card=tree!.root.findAllByType('Pressable' as React.ElementType)
   .find(item=>String(item.props.accessibilityLabel??'').includes('3마리 보유'));
  expect(card).toBeDefined();
  await act(async()=>card!.props.onPress());
  const byLabel=(label:string)=>tree!.root.findAllByType('Button' as React.ElementType)
   .find(item=>item.props.accessibilityLabel===label);
  expect(byLabel('중복 동물 판매 확인')?.props.disabled).not.toBe(true);
  expect(byLabel('중복 동물 성장 조각 교환')?.props.disabled).toBe(true);
  expect(byLabel('판매 수량 늘리기')?.props.disabled).toBe(true);
  await act(async()=>byLabel('판매 가능한 중복 모두 선택')?.props.onPress());
  expect(tree!.root.findAllByType('Text' as React.ElementType)
   .map(item=>JSON.stringify(item.props.children)).join(' ')).toContain('실제 판매 가능 1마리');
 });
});


describe('farm animation events are server-authoritative',()=>{
 it('emits an action only after a newer successful care response',async()=>{
  const api=apiFor(snapshot());api.instances=vi.fn(async()=>[petState]);
  let deliver!:(updated:CompanionInstance)=>void;
  api.careInstance=vi.fn(async()=>new Promise<CompanionInstance>(resolve=>{deliver=resolve;}));
  await mount(api);
  let pending!:Promise<void>;
  await act(async()=>{pending=current.careInstance!(petId,'FEED');await Promise.resolve();});
  expect(current.farmAnimation).toBeNull();
  await act(async()=>{
   deliver({...petState,version:1,growthXp:15,totalEarnedXp:15});
   await pending;
  });
  expect(current.farmAnimation).toMatchObject({instanceId:petId,action:'FEED',sequence:1});
  expect(api.instances).toHaveBeenCalledTimes(1);
 });
 it('does not claim a successful animation on failed or unchanged mutation',async()=>{
  const api=apiFor(snapshot());api.instances=vi.fn(async()=>[petState]);
  api.careInstance=vi.fn(async()=>{throw new Error('offline');});
  await mount(api);
  await act(async()=>current.careInstance!(petId,'FEED'));
  expect(current.farmAnimation).toBeNull();
  api.careInstance=vi.fn(async()=>petState);
  await act(async()=>current.careInstance!(petId,'FEED'));
  expect(current.farmAnimation).toBeNull();
 });
 it('triggers evolution animation only if the confirmed level increases',async()=>{
  const api=apiFor(snapshot());
  const ready={...petState,canEvolve:true, nextEvolution:{
   currentLevel:1 as const,nextLevel:2 as const,
   threshold:{growthXp:300,distinctCareDays:2,health:50,satiety:40,cleanliness:40},
   blockers:[],
  }};
  api.instances=vi.fn(async()=>[ready]);
  api.evolveInstance=vi.fn(async()=>({...ready,level:2 as const,version:1,
   growthXp:300,totalEarnedXp:300,canEvolve:false,nextEvolution:null}));
  await mount(api);
  await act(async()=>current.evolveInstance!(petId));
  expect(current.farmAnimation).toMatchObject({instanceId:petId,action:'EVOLVE',sequence:1});
 });
});
