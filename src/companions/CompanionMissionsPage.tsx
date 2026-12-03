import {DAILY_MISSION_SERVER_IDS, isDailyMission} from './dailyMissionContract';
import {PERIOD_MISSION_IDS} from './companionServerContract';
import {useEffect, useState} from 'react';
import {AppState, Text, View} from 'react-native';
import {Button} from '../components/ui';
import {getDemoMissionStatus, getMissionPeriodKeys, MISSIONS, type MissionPeriod} from './companionModel';
import {useCompanions} from './CompanionProvider';
import {companionStyles as s} from './companionStyles';

export function CompanionMissionsPage({onActivity, onQuiz}: {onQuiz?: () => void; onActivity: (route: 'calendar' | 'devotion' | 'polls' | 'prayers', recordDate?: string) => void}) {
 const {state,dispatch,daily,refreshDaily,claimDaily,server,missionProgress,perform}=useCompanions();
 const busy = daily.loading || daily.claiming;
 const [period,setPeriod]=useState<MissionPeriod>('daily');const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{const refresh=()=>{setNow(new Date());void refreshDaily();};let timer:ReturnType<typeof setInterval>|undefined;
  const stop=()=>{if(timer!==undefined)clearInterval(timer);timer=undefined;};const start=()=>{stop();refresh();timer=setInterval(refresh,60_000);};
  const sub=AppState.addEventListener('change',v=>{if(v==='active')start();else stop();});if(AppState.currentState==='active')start();return()=>{stop();sub.remove();};
 },[refreshDaily]);
 const keys=getMissionPeriodKeys(now);if(daily.snapshot)keys.daily=daily.snapshot.recordDate;
 const periodItem=(id:string)=>missionProgress?.periods?.missions.find(m=>m.mission===PERIOD_MISSION_IDS[id as keyof typeof PERIOD_MISSION_IDS]);
 const rawStatus=(id:string)=>id==='attendance'?(missionProgress?.attendance?.claimed?'CLAIMED':missionProgress?.attendance?'READY':'INCOMPLETE'):isDailyMission(id)?daily.snapshot?.missions.find(m=>m.mission===DAILY_MISSION_SERVER_IDS[id])?.status:periodItem(id)?.status;
 const missionUnavailable = (id: string) => server && (id === 'attendance'
  ? !missionProgress?.attendance
  : isDailyMission(id) ? !daily.snapshot : !missionProgress?.periods);
 const claimed=(id:string)=>server?rawStatus(id)==='CLAIMED':state.claimed.includes(`${keys[period]}:${id}`);
 const statusFor=(id:string)=>{if(server)return rawStatus(id)==='READY'?'ready':'incomplete';if(!isDailyMission(id))return getDemoMissionStatus(id);return rawStatus(id)==='READY'&&!daily.loading&&!daily.claiming?'ready':'incomplete';};
 const claim=async(mission:typeof MISSIONS[number])=>{if(server)return perform!({type:'claim',missionId:mission.id,periodKey:'server',status:'ready'});if(isDailyMission(mission.id))await claimDaily([mission.id]);else dispatch({type:'claim',missionId:mission.id,periodKey:keys[period],status:statusFor(mission.id)});return true;};
 const pointsFor=(mission:typeof MISSIONS[number])=> {
  if(mission.id==='attendance')return missionProgress?.attendance?.points ?? mission.points;
  if(isDailyMission(mission.id))return daily.snapshot?.missions.find(m=>m.mission===DAILY_MISSION_SERVER_IDS[mission.id as keyof typeof DAILY_MISSION_SERVER_IDS])?.points ?? mission.points;
  return periodItem(mission.id)?.points ?? mission.points;
 };
 const missions=MISSIONS.filter(m=>m.period===period&&(m.id!=='weekly-prayer-topic'||!server||periodItem(m.id)));const total=missions.reduce((sum,m)=>sum+pointsFor(m),0);
 const earned=missions.filter(m=>claimed(m.id)).reduce((sum,m)=>sum+pointsFor(m),0);
 const ready=missions.filter(m=>statusFor(m.id)==='ready'&&!claimed(m.id));const readyPoints=ready.reduce((sum,m)=>sum+pointsFor(m),0);
 return <View style={s.page}>
  <View style={s.tabBar}>{([['daily','일간'],['weekly','주간'],['monthly','월간']] as const).map(([key,label])=><View key={key} style={s.tab}><Button fullWidth size="compact" accessibilityLabel={`${label} 미션 보기`} onPress={()=>setPeriod(key)} variant={key===period?'primary':'secondary'}>{label}</Button></View>)}</View>
  {period === 'daily' && onQuiz ? <View style={s.card}>
   <Text style={s.name}>오늘의 성경 퀴즈</Text>
   <Button accessibilityLabel="오늘의 성경 퀴즈 열기" onPress={onQuiz}>퀴즈 열기</Button>
  </View> : null}
  <View style={s.card}>
   <View style={s.between}><Text style={s.eyebrow}>{server&&period!=='daily'?'대상 기간 모은 포인트':period==='daily'?'오늘 모은 포인트':period==='weekly'?'이번 주 모은 포인트':'이번 달 모은 포인트'}</Text><Text style={s.caption}>{earned} / {total}P</Text></View>
   <Text style={s.points}>{earned.toLocaleString()} P</Text>
   <View style={s.progressTrack} accessibilityRole="progressbar" accessibilityLabel="미션 포인트 수령 진행률" accessibilityValue={{min:0,max:total,now:earned}}><View style={[s.progressFill,{width:`${earned/total*100}%`}]} /></View>
   <Button fullWidth accessibilityLabel="완료한 미션 보상 모두 받기" disabled={!ready.length||busy} onPress={async()=>{if(server){for(const m of ready)if(!await claim(m))break;}else{const ids=ready.map(m=>m.id).filter(isDailyMission);if(ids.length)await claimDaily(ids);ready.filter(m=>!isDailyMission(m.id)).forEach(m=>void claim(m));}}}>{ready.length?`보상 모두 받기 · ${readyPoints}P` : busy ? '미션 확인 중…' : missions.some(m => missionUnavailable(m.id)) ? '미션을 새로 확인해주세요' : '지금 받을 보상이 없어요'}</Button>
  </View>
  {period==='daily'?<View style={s.notice}><Text style={s.caption}>캘린더에서 오늘 기록을 저장하거나 주간 화면에서 오늘 체크를 임시저장하면 큐티·기도·말씀 보상을 받을 수 있어요.</Text>{daily.loading?<Text accessibilityLiveRegion="polite" style={s.caption}>저장 기록 확인 중…</Text>:null}<Button size="compact" variant="ghost" accessibilityLabel="일간 미션 저장 기록 새로 확인" disabled={daily.loading||daily.claiming} onPress={()=>void refreshDaily()}>저장 기록 새로 확인</Button></View>:null}
  {daily.error || (server && !busy && missions.some(m => missionUnavailable(m.id))) ? <View style={s.notice}>
   <Text accessibilityRole="alert" style={s.caption}>{daily.error || '일부 미션 정보를 불러오지 못했어요.'}</Text>
   <Button size="compact" variant="ghost" accessibilityLabel="미션 새로고침" disabled={busy} onPress={()=>void refreshDaily()}>미션 새로고침</Button>
  </View> : null}
  <View style={s.card}>
   <View style={s.between}><Text style={s.name}>{period==='daily'?'오늘의 미션':period==='weekly'?'주간 미션':'월간 미션'}</Text><Text style={s.caption}>{server&&period!=='daily'?'미션별 대상 기간 기준':`${keys[period]} 기준`}</Text></View>
   {missions.map(mission=>{const status=statusFor(mission.id);const done=claimed(mission.id);const item=periodItem(mission.id);
    return <View key={mission.id} style={s.missionRow}><View style={s.missionCopy}><Text style={s.name}>{done?'✓ ':''}{mission.label}</Text><Text style={s.eyebrow}>+{pointsFor(mission)}P</Text>{server&&item?<Text style={s.caption}>{item.periodStart} ~ {item.periodEnd}</Text>:null}<Text style={s.caption}>{done?'수령 완료':status==='settling'?'기간 종료 후 집계해요':status==='ready'?'완료했어요! 보상을 받아보세요':missionUnavailable(mission.id)?'미션 정보를 확인해주세요':isDailyMission(mission.id)?'오늘 경건 체크를 저장해주세요':server?'아직 지급 조건을 충족하지 못했어요':'실천하고 포인트를 모아요'}</Text></View>
     <View style={s.missionAction}>{!done&&status==='incomplete'&&mission.destination?<Button size="compact" fullWidth accessibilityLabel={`${mission.label} 하러 가기`} variant="secondary" onPress={()=>{if(mission.destination==='calendar')onActivity('calendar',keys.daily);else if(mission.destination==='prayers')onActivity('prayers');else if(server&&item)onActivity(mission.destination!,item.periodStart);else onActivity(mission.destination!);}}>하러 가기</Button>:<Button size="compact" fullWidth accessibilityLabel={`${mission.label} ${done?'수령 완료':'보상 받기'}`} disabled={done||status!=='ready'||busy} variant={done||status!=='ready'?'secondary':'primary'} onPress={()=>void claim(mission)}>{done?'완료':status==='settling'?'집계 대기':'받기'}</Button>}</View>
    </View>;
   })}
  </View>
  <Text style={s.caption}>이 기간 미션 보상 합계 {total.toLocaleString()}P{'\n'}{server?'월간은 마지막 대상 주가 끝난 뒤 열려요. 무벌금은 경건 벌금만 확인하며 커피·밥 청구는 제외해요.':'한국 시간 00시, 매주 월요일에 새로 시작해요. 현재 미션 상태는 체험용 예시예요.'}</Text>
 </View>;
}
