import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, BackHandler, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {Button} from '../components/ui';
import {AppModal} from '../components/AppModal';
import {IconexIcon} from '../components/IconexIcon';
import {colors, radius, typography} from '../theme';
import {BibleQuizScene, BibleQuizTimer, useQuizMotionEnabled} from './BibleQuizMotion';
import {companionStyles as s} from '../companions/companionStyles';
import {createBibleQuizApi, QUIZ_LEVELS, quizProgressStorage} from './bibleQuizApi';
import type {QuizLevel, QuizPointer, QuizQuestion, QuizReview, QuizState, QuizSubmission} from './bibleQuizApi';

type ActiveQuestion = {pointer: QuizPointer; question: QuizQuestion; deadline: number; duration: number};
const OUTCOME_LABELS = {CORRECT: '정답', INCORRECT: '오답', SKIPPED: '건너뛴 문제', EXPIRED: '시간 초과'};
const OUTCOME_SCENES = {CORRECT: 'correct', INCORRECT: 'incorrect', SKIPPED: 'skipped', EXPIRED: 'expired'} as const;

export function BibleQuizScreen({api, storage, onBack, onPointsChanged}: {
  api: ReturnType<typeof createBibleQuizApi>;
  storage: ReturnType<typeof quizProgressStorage>;
  onBack: () => void;
  onPointsChanged: () => void;
}) {
  const motion = useQuizMotionEnabled();
  const [session, setSession] = useState<QuizState>();
  const [showStartRules, setShowStartRules] = useState(false);
  const [level, setLevel] = useState<QuizLevel>('EASY');
  const [active, setActive] = useState<ActiveQuestion>();
  const [review, setReview] = useState<QuizReview>();
  const [answers, setAnswers] = useState<QuizSubmission>({});
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<QuizPointer | null>(null);
  const busyRef = useRef(false);
  const interrupted = useRef(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch {
      setError('퀴즈 상태를 확인하지 못했어요. 다시 확인해 주세요.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const recover = useCallback(async () => {
    const cached = await storage.read().catch(() => null);
    let current = await api.status();
    if (current.active && current.next != null) {
      const server = {date: current.date, position: current.next};
      const pointer = cached?.date === server.date && cached.position === server.position ? cached : server;
      current = await api.finish(pointer, {skip: true});
    }
    pending.current = null;
    interrupted.current = false;
    setActive(undefined);
    setSession(current);
    setReview(current.reviews.at(-1));
    await storage.clear().catch(() => undefined);
    onPointsChanged();
  }, [api, onPointsChanged, storage]);

  useEffect(() => {void run(recover);}, [recover, run]);

  const conclude = useCallback(async (pointer: QuizPointer, submission: QuizSubmission) => {
    const updated = await api.finish(pointer, submission);
    pending.current = null;
    interrupted.current = false;
    setActive(undefined);
    setSession(updated);
    setReview(updated.date === pointer.date ? updated.reviews.find(item => item.position === pointer.position) : undefined);
    await storage.clear().catch(() => undefined);
    onPointsChanged();
  }, [api, onPointsChanged, storage]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (!pending.current) return;
      if (state === 'background') interrupted.current = true;
      if (state === 'active' && interrupted.current) {
        setActive(undefined);
        const pointer = pending.current;
        void run(() => conclude(pointer, {skip: true}));
      }
    });
    return () => listener.remove();
  }, [conclude, run]);

  const leave = useCallback(() => {
    if (pending.current) {
      interrupted.current = true;
      const pointer = pending.current;
      if (busyRef.current) return;
      void run(async () => {
        await conclude(pointer, {skip: true});
        onBack();
      });
    } else {
      onBack();
    }
  }, [conclude, onBack, run]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => listener.remove();
  }, [leave]);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (!active || busy || error || now < active.deadline || AppState.currentState === 'background') return;
    void run(() => conclude(active.pointer, interrupted.current ? {skip: true} : {expired: true}));
  }, [active, busy, conclude, error, now, run]);

  async function openQuestion(current: QuizState) {
    if (current.next == null || current.active) return;
    const pointer = {date: current.date, position: current.next};
    pending.current = pointer;
    await storage.write(pointer);
    if (interrupted.current) {
      await recover();
      return;
    }
    const startedAt = Date.now();
    const question = await api.open(pointer);
    if (interrupted.current || AppState.currentState === 'background') {
      await conclude(pointer, {skip: true});
      return;
    }
    const duration = Date.parse(question.deadline) - Date.parse(question.serverNow);
    setAnswers({});
    setReview(undefined);
    setNow(Date.now());
    setActive({pointer, question, deadline: startedAt + duration, duration});
  }

  function openNext() {
    if (session) void run(() => openQuestion(session));
  }

  function confirmStart() {
    setShowStartRules(false);
    void run(async () => {
      const current = await api.start(level);
      setSession(current);
      if (current.active) await recover();
      else await openQuestion(current);
    });
  }

  const seconds = active ? Math.max(0, Math.ceil((active.deadline - now) / 1000)) : 0;
  const answered = answers.ox !== undefined || answers.option !== undefined ||
    Boolean(answers.parts?.[0]?.trim() && answers.parts[1]?.trim());

  return <View style={s.page}>
    <View style={styles.header}>
      <Pressable style={styles.back} accessibilityRole="button" accessibilityLabel="퀴즈에서 돌아가기" onPress={leave}>
        <IconexIcon name="close" size={20} color={colors.textPrimary} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.headerTitle}>오늘의 성경 퀴즈</Text>
    </View>
    {error ? <View style={s.card}><Text accessibilityRole="alert">{error}</Text>
      <Button accessibilityLabel="퀴즈 상태 다시 확인" onPress={() => void run(recover)}>다시 확인</Button>
    </View> : busy && !active ? <Text>퀴즈 상태 확인 중…</Text> : null}
    {!error && session && !session.difficulty ? <>
      <View style={styles.hero}>
        <BibleQuizScene scene="start" motion={motion && !showStartRules} />
        <Text style={styles.heroTitle}>10문제</Text>
        <Text style={s.body}>하루 한 번, 원하는 난이도로</Text>
      </View>
      <Text accessibilityRole="header" style={s.name}>난이도 선택</Text>
      {(Object.keys(QUIZ_LEVELS) as QuizLevel[]).map(key => {
        const difficulty = QUIZ_LEVELS[key];
        return <Pressable key={key} accessibilityLabel={difficulty.label} accessibilityRole="radio"
          accessibilityState={{checked: level === key, disabled: busy}} disabled={busy} onPress={() => setLevel(key)}
          style={[styles.option, level === key && styles.optionSelected]}>
          <Text style={[styles.marker, level === key && styles.markerSelected]}>{difficulty.label[0]}</Text>
          <View style={styles.optionContent}>
            <Text style={s.name}>{difficulty.label.split(' · ')[1]}</Text>
            <Text style={s.caption}>문제당 {difficulty.seconds}초</Text>
          </View>
          <Text style={styles.point}>+{difficulty.points}P</Text>
        </Pressable>;
      })}
      <Button fullWidth accessibilityLabel="퀴즈 10문제 시작" disabled={busy} onPress={() => setShowStartRules(true)}>퀴즈 시작</Button>
    </> : null}
    {!error && session?.difficulty && active ? <>
      <View style={styles.status}>
        <Text style={s.eyebrow}>{active.pointer.position} / 10</Text>
        <Text style={styles.point}>{session.points.toLocaleString()}P</Text>
      </View>
      <View style={styles.segments} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {Array.from({length: 10}, (_, index) => <View key={index} style={[styles.segment,
          index < active.pointer.position - 1 && styles.segmentPast,
          index === active.pointer.position - 1 && styles.segmentCurrent,
        ]} />)}
      </View>
      <BibleQuizTimer seconds={seconds} duration={active.duration} deadline={active.deadline} motion={motion} />
      <View style={styles.prompt}>
        <Text style={s.caption}>{active.question.prompt}</Text>
        <Text style={styles.excerpt}>{active.question.excerpt}</Text>
      </View>
      {active.question.format === 'OX' ? <View style={styles.row}>
        {[true, false].map(value => <AnswerOption key={String(value)} label={value ? 'O' : 'X'}
          accessibilityLabel={value ? 'O 선택' : 'X 선택'} wide selected={answers.ox === value} disabled={busy || !seconds}
          onPress={() => setAnswers({ox: value})} />)}
      </View> : null}
      {active.question.choices?.map((choice, index) =>
        <AnswerOption key={choice} label={choice} index={index} accessibilityLabel={choice}
          selected={answers.option === index} disabled={busy || !seconds} onPress={() => setAnswers({option: index})} />)}
      {active.question.format === 'WRITTEN' ? [0, 1].map(index => <View key={index} style={styles.inputRow}>
        <Text style={styles.marker}>{index + 1}</Text>
        <TextInput accessibilityLabel={`${index + 1}번 빈칸 답`} placeholder="빈칸에 들어갈 말" maxLength={80}
          placeholderTextColor={colors.textSecondary} editable={!busy && seconds > 0} style={styles.input}
          value={answers.parts?.[index] ?? ''} onChangeText={value => {
            const parts = [...(answers.parts ?? ['', ''])];
            parts[index] = value;
            setAnswers({parts});
          }} />
      </View>) : null}
      <Button fullWidth accessibilityLabel="퀴즈 답 제출" disabled={busy || !seconds || !answered}
        onPress={() => void run(() => conclude(active.pointer, interrupted.current ? {skip: true} : answers))}>답 제출</Button>
    </> : null}
    {!error && session?.difficulty && !active ? <View style={s.page}>
      <Text style={s.eyebrow}>{session.reviews.length} / 10 · {session.points.toLocaleString()}P 획득</Text>
      {session.next != null ? <>
        {review ? <>
          <BibleQuizScene key={review.position} scene={OUTCOME_SCENES[review.outcome]} motion={motion}
            label={review.outcome === 'CORRECT' ? `정답 · +${QUIZ_LEVELS[session.difficulty].points}P` : OUTCOME_LABELS[review.outcome]} />
          {review.outcome !== 'CORRECT' ? <Review review={review} /> : null}
        </> : session.next === 1 ? <BibleQuizScene scene="start" motion={motion} /> : null}
        <Button fullWidth accessibilityLabel={session.next === 1 ? "첫 문제 시작" : "다음 문제 시작"} disabled={busy} onPress={openNext}>{session.next === 1 ? '첫 문제 시작' : '다음 문제 시작'}</Button>
      </> : <>
        <View style={styles.hero}>
          <BibleQuizScene scene="complete" motion={motion} label="퀴즈 완료" />
          <Text style={styles.heroTitle}>{session.points.toLocaleString()}P</Text>
          <Text style={s.body}>{session.reviews.filter(item => item.outcome === 'CORRECT').length}문제 정답 · 내일 다시 도전해요.</Text>
        </View>
        {session.reviews.some(item => item.outcome !== 'CORRECT') ? <Text style={s.name}>오답 다시 보기</Text> : null}
        {session.reviews.filter(item => item.outcome !== 'CORRECT').map(item => <Review key={item.position} review={item} />)}
      </>}
    </View> : null}
    {showStartRules ? <StartRulesPopup onCancel={() => setShowStartRules(false)} onConfirm={confirmStart} /> : null}
  </View>;
}

function StartRulesPopup({onCancel, onConfirm}: {onCancel: () => void; onConfirm: () => void}) {
  return <AppModal transparent visible animationType="fade" onRequestClose={onCancel}>
    <View style={styles.backdrop}>
      <View style={styles.dialog} accessibilityViewIsModal>
        <Text accessibilityRole="header" style={s.title}>0점 처리 기준</Text>
        <Text style={s.body}>답을 제출하기 전에 시간이 끝나거나, 다른 앱으로 전환하거나, 퀴즈 화면을 나가거나 앱을 종료하면 해당 문제만 0점이에요.</Text>
        <View style={styles.row}>
          <View style={styles.action}><Button fullWidth variant="secondary" accessibilityLabel="퀴즈 시작 취소" onPress={onCancel}>취소</Button></View>
          <View style={styles.action}><Button fullWidth accessibilityLabel="안내 확인하고 퀴즈 시작" onPress={onConfirm}>시작하기</Button></View>
        </View>
      </View>
    </View>
  </AppModal>;
}

function AnswerOption({label, accessibilityLabel, wide, index, selected, disabled, onPress}: {
  label: string; accessibilityLabel: string; wide?: boolean; index?: number;
  selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityLabel={accessibilityLabel} accessibilityRole="radio"
    accessibilityState={{checked: selected, disabled}} disabled={disabled} onPress={onPress}
    style={[styles.option, wide && styles.ox, selected && styles.optionSelected]}>
    {index != null ? <Text style={[styles.marker, selected && styles.markerSelected]}>{index + 1}</Text> : null}
    <Text style={wide ? styles.heroTitle : s.name}>{label}</Text>
  </Pressable>;
}

function Review({review}: {review: QuizReview}) {
  return <View style={s.card}>
    <Text style={s.name}>{review.position}번 · {OUTCOME_LABELS[review.outcome]}</Text>
    <Text style={s.body}>{review.excerpt}</Text>
    <View style={s.notice}>
      <Text style={s.name}>해설</Text>
      <Text style={s.body}>{review.explanation}</Text>
      <Text style={s.eyebrow}>{review.reference}</Text>
      <Text style={s.body}>{review.sourceText}</Text>
    </View>
  </View>;
}


const styles = StyleSheet.create({
  header: {flexDirection: 'row', alignItems: 'center', gap: 12},
  back: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.control, backgroundColor: colors.surface},
  headerTitle: {...typography.sectionTitle, color: colors.textPrimary, flex: 1},
  hero: {backgroundColor: colors.faithSoft, borderRadius: radius.card, padding: 18, alignItems: 'center', gap: 4},
  heroTitle: {...typography.screenTitle, color: colors.faith},
  option: {minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12,
    backgroundColor: colors.surface, borderColor: colors.borderSoft, borderWidth: 1, borderRadius: radius.control},
  optionSelected: {backgroundColor: colors.primarySoft, borderColor: colors.primary},
  optionContent: {flex: 1, gap: 2},
  marker: {...typography.caption, color: colors.faith, textAlign: 'center', minWidth: 34,
    paddingVertical: 7, borderRadius: radius.control, backgroundColor: colors.faithSoft, overflow: 'hidden'},
  markerSelected: {color: colors.surface, backgroundColor: colors.primary},
  point: {...typography.caption, color: colors.primary, fontWeight: '700'},
  status: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  segments: {flexDirection: 'row', gap: 4},
  segment: {height: 4, flex: 1, borderRadius: radius.pill, backgroundColor: colors.borderSoft},
  segmentPast: {backgroundColor: colors.mint},
  segmentCurrent: {backgroundColor: colors.faith},
  prompt: {gap: 10, backgroundColor: colors.surface, padding: 20, borderRadius: radius.card},
  excerpt: {...typography.cardTitle, color: colors.textPrimary, lineHeight: 26},
  row: {flexDirection: 'row', gap: 10},
  ox: {flex: 1, minHeight: 76, justifyContent: 'center'},
  inputRow: {flexDirection: 'row', minHeight: 56, alignItems: 'center', gap: 10, paddingHorizontal: 12,
    borderRadius: radius.control, borderColor: colors.borderSoft, borderWidth: 1, backgroundColor: colors.surface},
  input: {...typography.body, flex: 1, color: colors.textPrimary, minHeight: 44},
  backdrop: {flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: 'rgba(25,31,40,0.45)'},
  dialog: {width: '100%', maxWidth: 420, padding: 22, gap: 16, borderRadius: radius.card, backgroundColor: colors.surface},
  action: {flex: 1},
});
