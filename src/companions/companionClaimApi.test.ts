import {beforeEach,describe,expect,it,vi} from 'vitest';
const request=vi.hoisted(()=>vi.fn());
vi.mock('../api/client',()=>({apiRequest:request}));
import {createCompanionServerApi} from './companionServerApi';
import {PERIOD_MISSION_IDS,type PendingStorage} from './companionServerContract';
const daily={recordDate:'2026-11-12',serverNow:'2026-11-12T00:00:00Z',totalAwardedPoints:30,missions:[{mission:'QUIET_TIME',status:'INCOMPLETE',points:30},{mission:'PRAYER',status:'CLAIMED',points:30},{mission:'BIBLE',status:'INCOMPLETE',points:30}]};
const periods={serverNow:'2026-11-12T00:00:00Z',balance:1100,missions:Object.values(PERIOD_MISSION_IDS).map(mission=>({mission,points:100,status:'CLAIMED',periodStart:'2026-11-09',periodEnd:'2026-11-15',availableAt:'2026-11-09T00:00:00Z',expiresAt:'2026-11-16T00:00:00Z'}))};
function api(){const storage:PendingStorage={get:async()=>null,set:async()=>{},clear:async()=>{}};return createCompanionServerApi(7,async()=>'test-only',storage);}
beforeEach(()=>{request.mockReset();});
describe('reward responses without unrelated reloads',()=>{
 it('uses the attendance POST balance with no GET',async()=>{
  const attendance={date:'2026-11-12',points:10,claimed:true,balance:1010};
  request.mockImplementation(async(_path,options)=>options.responseParser(attendance));
  expect(await api().claim('attendance')).toEqual({balance:1010,attendance});
  expect(request).toHaveBeenCalledTimes(1);
 });
 it('returns daily state plus one authoritative wallet read',async()=>{
  request.mockImplementation(async(path,options)=>options.responseParser(path.endsWith('/wallet')?{balance:1030}:daily));
  expect(await api().claim('prayer')).toEqual({balance:1030,daily});
  expect(request.mock.calls.map(([path])=>path)).toEqual(['/api/v1/campuses/7/devotions/me/daily-missions/PRAYER/claims','/api/v1/points/me/wallet']);
 });
 it('uses the period POST balance without another mission GET',async()=>{
  request.mockImplementation(async(_path,options)=>options.responseParser(periods));
  expect(await api().claim('submission')).toEqual({balance:1100,periods});
  expect(request).toHaveBeenCalledTimes(1);
 });
 it('parses care gifts and sends a claim to the selected instance and milestone',async()=>{
  const gifts=[{milestone:3,shards:1,status:'CLAIMED'},{milestone:7,shards:2,status:'TOMORROW'}];
  request.mockImplementation(async(_path,options)=>options.responseParser(gifts));
  const client=api();
  await expect(client.careGifts!('pet-id')).resolves.toEqual(gifts);
  await expect(client.claimCareGift!('pet-id',3)).resolves.toEqual(gifts);
  expect(request.mock.calls.map(([path, options])=>[path,options.method])).toEqual([
   ['/api/v1/companions/me/instances/pet-id/care-gifts','GET'],
   ['/api/v1/companions/me/instances/pet-id/care-gifts/3/claim','POST'],
  ]);
 });
 it('does not report successful credit when the wallet confirmation fails',async()=>{
  request.mockImplementation(async(path,options)=>{if(path.endsWith('/wallet'))throw new Error('offline');return options.responseParser(daily);});
  await expect(api().claim('prayer')).rejects.toThrow('offline');
 });
});

it('reports the collection and wallet balance even when another snapshot request fails', async () => {
 const garden = {version: 1, backgroundId: null, placements: [
  {slot: 1, designId: 'david-lamb:base', x: 0.4, y: 0.5},
 ]};
 request.mockImplementation(async (path, options) => {
  if (path.endsWith('/garden')) return options.responseParser(garden);
  if (path.includes('/inventory?')) {
   return options.responseParser({items: [{designId: 'david-lamb:base', quantity: 1}], total: 1});
  }
  if (path.endsWith('/wallet')) return options.responseParser({balance: 1150});
  if (path.endsWith('/daily-missions')) return options.responseParser(daily);
  throw new Error('unavailable auxiliary request');
 });
 const onCollection = vi.fn();
 const onBalance = vi.fn();
 const onMissions = vi.fn();

 await expect(api().load(onCollection, onBalance, onMissions)).rejects.toThrow('unavailable auxiliary request');
 expect(onCollection).toHaveBeenCalledWith({garden, inventory: {'david-lamb:base': 1}});
 expect(onBalance).toHaveBeenCalledWith(1150);
 expect(onMissions).toHaveBeenCalledWith({daily});
});


it('loads attendance and allows its claim while a previous draw cannot be recovered', async () => {
 const saved = JSON.stringify({key: 'saved-draw', kind: 'draws', body: {poolVersion: 'standard-v2', count: 1}});
 const storage: PendingStorage = {get: async () => saved, set: vi.fn(), clear: vi.fn()};
 const attendance = {date: '2026-11-12', points: 50, claimed: false, balance: 1000};
 request.mockImplementation(async (path, options) => {
  if (path.endsWith('/attendance')) return options.responseParser(options.method === 'POST'
   ? {...attendance, balance: 1050, claimed: true} : attendance);
  if (path.endsWith('/wallet')) return options.responseParser({balance: 1000});
  throw new Error('draw recovery unavailable');
 });
 const client = createCompanionServerApi(7, async () => 'test-only', storage);
 const onMissions = vi.fn();
 const onBalance = vi.fn();
 await expect(client.load(undefined, onBalance, onMissions)).rejects.toThrow('draw recovery unavailable');
 expect(onMissions).toHaveBeenCalledWith({attendance});
 expect(onBalance).toHaveBeenCalledWith(1000);
 await expect(client.claim('attendance')).resolves.toMatchObject({balance: 1050, attendance: {claimed: true}});
 expect(storage.clear).not.toHaveBeenCalled();
});
