import {useEffect, useMemo, useRef, useState} from 'react';
import {Linking, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';

import {
  FaithLogApiError,
  fetchMyCharges,
  fetchPenaltyRules,
  fetchWeeklyDevotionSummary,
  markMyChargePaid,
  saveWeeklyDevotion,
} from '../api/client';
import {getApiErrorPresentation} from '../api/errorPolicy';
import {trackChargeMarkPaidComplete, trackDevotionSubmitComplete} from '../analytics/appAnalytics';
import {runWithCompletionEvent} from '../analytics/trackedApiSuccess';
import {clearTokens} from '../api/tokenStorage';
import type {ApiError, ChargeItem, DevotionDailyCheck, PenaltyRule, WeeklyDevotionSummary} from '../api/types';
import type {AuthGateState} from '../auth/authGate';
import {resolveCurrentAccessToken} from '../auth/accessTokenResolver';
import {
  Conflict,
  ErrorState,
  FaithLogHeaderIconButton,
  FaithLogHeaderPillButton,
  FaithLogHeaderTopRow,
  Loading,
  Offline,
  PermissionDenied,
} from '../components/ui';
import {IconexIcon} from '../components/IconexIcon';
import {AppModal} from '../components/AppModal';
import {getMissionPeriodKeys} from '../companions/companionModel';
import {colors, control, radius, spacing, typography} from '../theme';
import {formatWon} from '../utils/money';
import {copyTextToClipboard, formatAccountClipboardText} from '../utils/clipboard';
import {invalidatePaymentContextCache} from '../payments/paymentContextCache';
import {createTossRemittanceOpener, runTossRemittanceWithCopyFallback} from '../payments/tossRemittance';
import {
  canRequestWeeklySubmit,
  getWeeklyDevotionEntryState,
  isWeeklyDevotionEditable,
  summarizeDevotionPenalty,
  type DevotionCheckField,
  type DevotionPenaltySummary,
} from './devotionUtils';
import {
  resolveInitialDevotionWeek,
  type InitialDevotionWeekReason,
} from './devotionDefaultWeek';

type AuthenticatedState = Extract<AuthGateState, {status: 'authenticated'}>;

type DevotionScreenProps = {
  canOpenAdminMode: boolean;
  initialSelectedDate: string | null;
  onOpenAdminMode: () => void;
  onOpenNotifications: () => void;
  onWeeklySaved: () => void;
  setAuthState: (state: AuthGateState) => void;
  state: AuthenticatedState;
};

type DevotionLoadState =
  | {status: 'idle' | 'loading'}
  | {status: 'success'; scopeKey: string; weekly: WeeklyDevotionSummary}
  | {status: 'error'; error: ApiError; scopeKey: string};

type PenaltyRuleLoadState =
  | {status: 'idle' | 'loading'}
  | {status: 'success'; rules: PenaltyRule[]}
  | {status: 'error'; error: ApiError};

type DailyFormCheck = DevotionDailyCheck & {
  recordDate: string;
};

type SavingAction = 'draft' | 'submit' | null;
type SubmittedChargeState =
  | {status: 'idle' | 'loading'}
  | {status: 'error'}
  | {status: 'ready'; charge: ChargeItem | null}
  | {status: 'marking'; charge: ChargeItem};

const DAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const;
const DEVOTION_FIELD_LABELS: Array<[DevotionCheckField, string]> = [
  ['quietTimeChecked', '큐티'],
  ['prayerChecked', '기도'],
  ['bibleReadingChecked', '말씀'],
];

export function DevotionScreen({
  canOpenAdminMode,
  initialSelectedDate,
  onOpenAdminMode,
  onOpenNotifications,
  onWeeklySaved,
  setAuthState,
  state,
}: DevotionScreenProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const selectedWeekStart = useMemo(
    () => selectedDate ? getWeekStartDate(parseDate(selectedDate)) : null,
    [selectedDate],
  );
  const [loadState, setLoadState] = useState<DevotionLoadState>({status: 'idle'});
  const [penaltyRuleState, setPenaltyRuleState] = useState<PenaltyRuleLoadState>({status: 'idle'});
  const [formChecks, setFormChecks] = useState<DailyFormCheck[]>([]);
  const [lateMinutesText, setLateMinutesText] = useState('0');
  const [savingAction, setSavingAction] = useState<SavingAction>(null);
  const [actionError, setActionError] = useState<ApiError | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);
  const [submitConfirmVisible, setSubmitConfirmVisible] = useState(false);
  const [currentWeekStart, setCurrentWeekStart] = useState<string | null>(null);
  const [initialWeekReason, setInitialWeekReason] = useState<InitialDevotionWeekReason | null>(null);
  const [initializationVersion, setInitializationVersion] = useState(0);
  const [submittedChargeState, setSubmittedChargeState] = useState<SubmittedChargeState>({status: 'idle'});
  const campusId = state.selectedCampus.campusId;
  const saveInFlight = useRef(false);
  const [pendingWeek, setPendingWeek] = useState<string | null>(null);
  const latestRequest = useRef(0);
  const latestChargeRequest = useRef(0);
  const paymentMutationInFlight = useRef(false);
  const preloadedWeekly = useRef<{scopeKey: string; weekly: WeeklyDevotionSummary} | null>(null);
  const [tossRemittanceOpener] = useState(() => createTossRemittanceOpener(Linking));
  const selectedScopeKey = selectedWeekStart ? `${campusId}:${selectedWeekStart}` : null;

  const scopeRef = useRef(selectedScopeKey);
  scopeRef.current = selectedScopeKey;

  useEffect(() => {
    const requestId = ++latestRequest.current;
    preloadedWeekly.current = null;
    setSelectedDate(null);
    setCurrentWeekStart(null);
    setInitialWeekReason(null);
    setLoadState({status: 'loading'});
    setActionError(null);
    setPaymentFeedback(null);

    void (async () => {
      try {
        const accessToken = await resolveAccessToken(setAuthState);

        if (!accessToken || requestId !== latestRequest.current) {
          return;
        }

        const selection = await resolveInitialDevotionWeek({
          explicitSelectedDate: initialSelectedDate,
          loadWeek: (weekStartDate) =>
            fetchWeeklyDevotionSummary(accessToken, campusId, weekStartDate),
        });

        if (requestId !== latestRequest.current) {
          return;
        }

        if (selection.preloadedWeekly) {
          preloadedWeekly.current = {
            scopeKey: `${campusId}:${selection.selectedWeekStart}`,
            weekly: selection.preloadedWeekly,
          };
        }
        setCurrentWeekStart(selection.currentWeekStart);
        setInitialWeekReason(selection.reason);
        setSelectedDate(selection.selectedWeekStart);
      } catch (error) {
        if (requestId !== latestRequest.current) {
          return;
        }
        const apiError = toApiError(error, '경건생활 기본 주차를 확인하지 못했습니다.');
        setLoadState({status: 'error', error: apiError, scopeKey: `${campusId}:initial`});
        handleAuthError(apiError, setAuthState);
      }
    })();

    return () => {
      if (requestId === latestRequest.current) {
        latestRequest.current += 1;
      }
    };
  }, [campusId, initialSelectedDate, initializationVersion]);

  const loadDevotion = async () => {
    if (!selectedWeekStart || !selectedScopeKey) {
      setInitializationVersion((current) => current + 1);
      return;
    }

    const requestId = ++latestRequest.current;
    const requestedScopeKey = selectedScopeKey;
    setLoadState({status: 'loading'});
    setPenaltyRuleState({status: 'loading'});
    setActionError(null);
    setPaymentFeedback(null);
    try {
      const accessToken = await resolveAccessToken(setAuthState);

      if (!accessToken) {
        return;
      }

      if (requestId !== latestRequest.current) {
        return;
      }

      const penaltyRules = fetchPenaltyRules(accessToken, campusId).then(
        (rules) => ({status: 'success' as const, rules}),
        (error: unknown) => ({
          status: 'error' as const,
          error: toApiError(error, '벌금 규칙을 불러오지 못했습니다.'),
        }),
      );
      const preload = preloadedWeekly.current;
      const weekly = preload?.scopeKey === requestedScopeKey
        ? preload.weekly
        : await fetchWeeklyDevotionSummary(accessToken, campusId, selectedWeekStart);

      if (preload?.scopeKey === requestedScopeKey) {
        preloadedWeekly.current = null;
      }

      if (requestId !== latestRequest.current) {
        return;
      }

      if (weekly.weekStartDate !== selectedWeekStart) {
        throw new Error('Unexpected weekly devotion response.');
      }

      setLoadState({status: 'success', scopeKey: requestedScopeKey, weekly});
      setFormChecks(normalizeWeekChecks(weekly));
      setLateMinutesText(String(Math.max(0, weekly.saturdayLateMinutes)));
      setSaveFeedback(null);
      setSubmitConfirmVisible(false);
      const ruleState = await penaltyRules;
      if (requestId === latestRequest.current) {
        setPenaltyRuleState(ruleState);
      }
    } catch (error) {
      if (requestId !== latestRequest.current) {
        return;
      }
      const apiError = toApiError(error, '경건생활 기록을 불러오지 못했습니다.');
      setLoadState({status: 'error', error: apiError, scopeKey: requestedScopeKey});
      handleAuthError(apiError, setAuthState);
    }
  };

  useEffect(() => {
    if (selectedWeekStart) {
      void loadDevotion();
    }
  }, [campusId, selectedWeekStart]);

  useEffect(() => {
    const requestId = ++latestChargeRequest.current;
    if (
      loadState.status !== 'success' ||
      !loadState.weekly.submittedAt ||
      loadState.weekly.weeklyRecordId === null
    ) {
      setSubmittedChargeState({status: 'idle'});
      return;
    }

    const weeklyRecordId = loadState.weekly.weeklyRecordId;
    setSubmittedChargeState({status: 'loading'});
    void (async () => {
      try {
        const accessToken = await resolveAccessToken(setAuthState);
        if (!accessToken || requestId !== latestChargeRequest.current) return;
        let page = 0;
        let charge: ChargeItem | null = null;
        do {
          const charges = await fetchMyCharges(accessToken, campusId, {
            includeArchived: true,
            page,
            paymentCategory: 'PENALTY',
            size: 100,
            status: 'ALL',
          });
          if (requestId !== latestChargeRequest.current) return;
          charge = charges.items.find((item) =>
            item.source?.sourceType === 'DEVOTION_RECORD' &&
            item.source.sourceId === weeklyRecordId,
          ) ?? null;
          page += 1;
          if (charge || page >= charges.totalPages) break;
        } while (requestId === latestChargeRequest.current);
        setSubmittedChargeState({status: 'ready', charge});
      } catch (error) {
        if (requestId !== latestChargeRequest.current) return;
        const apiError = toApiError(error, '경건생활 벌금 청구를 확인하지 못했습니다.');
        setSubmittedChargeState({status: 'error'});
        setActionError(apiError);
        handleAuthError(apiError, setAuthState);
      }
    })();

    return () => {
      if (requestId === latestChargeRequest.current) latestChargeRequest.current += 1;
    };
  }, [
    campusId,
    loadState.status === 'success' ? loadState.weekly.submittedAt : null,
    loadState.status === 'success' ? loadState.weekly.weeklyRecordId : null,
  ]);

  if (
    loadState.status !== 'success' ||
    !selectedWeekStart ||
    loadState.scopeKey !== selectedScopeKey
  ) {
    const expectedErrorScopeKey = selectedScopeKey ?? `${campusId}:initial`;
    if (loadState.status === 'error' && loadState.scopeKey === expectedErrorScopeKey) {
      return <DevotionErrorState error={loadState.error} onRetry={loadDevotion} />;
    }

    return <Loading message="경건생활 주간 기록을 불러오고 있어요." />;
  }

  const weekly = loadState.weekly;
  const lateMinutes = parseLateMinutes(lateMinutesText);
  const invalidLateMinutes = lateMinutes === null;
  const penaltySummary = summarizeDevotionPenalty(
    formChecks,
    lateMinutes ?? 0,
    penaltyRuleState.status === 'success' ? penaltyRuleState.rules : null,
  );
  const counts = getCurrentCounts(formChecks);
  const locked = !isWeeklyDevotionEditable(weekly);

  const dirty = !locked && (
    JSON.stringify(formChecks) !== JSON.stringify(normalizeWeekChecks(weekly)) ||
    lateMinutesText !== String(Math.max(0, weekly.saturdayLateMinutes))
  );
  const requestWeek = (target: string) => {
    if (saveInFlight.current || paymentMutationInFlight.current) return;
    if (target === selectedWeekStart) return;
    if (dirty) { setPendingWeek(target); return; }
    setInitialWeekReason(null);
    setSelectedDate(target);
  };
  const moveWeek = (direction: -1 | 1) => {
    requestWeek(formatLocalDate(addDays(parseDate(selectedWeekStart), direction * 7)));
  };
  const openCurrentWeek = () => {
    if (currentWeekStart) requestWeek(currentWeekStart);
  };

  const toggleCheck = (recordDate: string, field: DevotionCheckField) => {
    if (locked || savingAction) {
      return;
    }

    setActionError(null);
    setSaveFeedback(null);
    setFormChecks((current) =>
      current.map((check) =>
        check.recordDate === recordDate ? {...check, [field]: !check[field]} : check,
      ),
    );
  };

  const saveWeek = async (submit: boolean, moveTo?: string) => {
    if (locked || saveInFlight.current || savingAction || invalidLateMinutes) {
      return;
    }

    saveInFlight.current = true;
    const requestScope = selectedScopeKey;
    setSavingAction(submit ? 'submit' : 'draft');
    setActionError(null);
    setSaveFeedback(null);
    try {
      const accessToken = await resolveAccessToken(setAuthState);

      if (!accessToken) {
        return;
      }

      const saveRequest = () => saveWeeklyDevotion(accessToken, campusId, selectedWeekStart, {
          dailyChecks: formChecks.map((check) => ({
            recordDate: check.recordDate,
            quietTimeChecked: check.quietTimeChecked,
            prayerChecked: check.prayerChecked,
            bibleReadingChecked: check.bibleReadingChecked,
          })),
          saturdayLateMinutes: lateMinutes ?? 0,
          submit,
        });
      const nextWeekly = submit
        ? await runWithCompletionEvent(saveRequest, trackDevotionSubmitComplete)
        : await saveRequest();

      if (scopeRef.current !== requestScope) return;
      setLoadState({
        status: 'success',
        scopeKey: `${campusId}:${selectedWeekStart}`,
        weekly: nextWeekly,
      });
      const savedChecks = normalizeWeekChecks(nextWeekly);
      setFormChecks(savedChecks);
      setLateMinutesText(String(Math.max(0, nextWeekly.saturdayLateMinutes)));
      const today = getMissionPeriodKeys(new Date()).daily;
      const todayCheck = savedChecks.find(({recordDate}) => recordDate === today);
      const hasDailyMissionCheck = todayCheck && (
        todayCheck.quietTimeChecked || todayCheck.prayerChecked || todayCheck.bibleReadingChecked
      );
      setSaveFeedback(
        submit ? '제출 완료' : hasDailyMissionCheck
          ? '임시저장 완료 · 미션에서 오늘 보상을 확인할 수 있어요'
          : '임시저장 완료',
      );
      onWeeklySaved();
      if (submit) {
        setSubmitConfirmVisible(false);
      }
      if (moveTo) {
        setPendingWeek(null);
        setInitialWeekReason(null);
        setSelectedDate(moveTo);
      }
    } catch (error) {
      if (scopeRef.current !== requestScope) return;
      if (submit) {
        setSubmitConfirmVisible(false);
      }
      const apiError = toApiError(
        error,
        submit ? '경건생활을 제출하지 못했습니다.' : '경건생활을 저장하지 못했습니다.',
      );
      setActionError(apiError);
      handleAuthError(apiError, setAuthState);
    } finally {
      saveInFlight.current = false;
      setSavingAction(null);
    }
  };

  const requestSubmitConfirm = () => {
    if (!canRequestWeeklySubmit({invalidLateMinutes, locked, saving: Boolean(savingAction)})) {
      return;
    }

    setActionError(null);
    setSubmitConfirmVisible(true);
  };

  const cancelSubmitConfirm = () => {
    if (savingAction) {
      return;
    }

    setSubmitConfirmVisible(false);
  };

  const copySubmittedPenaltyAccount = async () => {
    const charge = submittedChargeState.status === 'ready' ? submittedChargeState.charge : null;
    if (!charge || charge.status !== 'UNPAID' || !charge.account) return false;

    setActionError(null);
    const copied = await copyTextToClipboard(formatAccountClipboardText(charge.account));
    if (copied.status === 'copied') {
      setPaymentFeedback('은행명과 계좌번호를 복사했습니다.');
      return true;
    }

    setActionError({kind: 'error', message: '계좌 정보를 복사하지 못했습니다.'});
    return false;
  };

  const sendSubmittedPenaltyWithToss = async () => {
    const charge = submittedChargeState.status === 'ready' ? submittedChargeState.charge : null;
    if (!charge || charge.status !== 'UNPAID' || !charge.account) return;

    setActionError(null);
    const result = await runTossRemittanceWithCopyFallback({
      copyFallback: copySubmittedPenaltyAccount,
      input: {
        accountNumber: charge.account.accountNumber,
        amount: charge.amount,
        bankName: charge.account.bankName,
      },
      opener: tossRemittanceOpener,
    });
    if (result.status === 'opened' || result.status === 'busy') return;
    if (!result.copied) {
      setActionError({kind: 'error', message: '토스를 열지 못했습니다. 잠시 후 다시 시도해 주세요.'});
    }
  };

  const markSubmittedPenaltyPaid = async () => {
    const charge = submittedChargeState.status === 'ready' ? submittedChargeState.charge : null;
    if (
      !charge ||
      charge.status !== 'UNPAID' ||
      !charge.account ||
      paymentMutationInFlight.current
    ) return;

    paymentMutationInFlight.current = true;
    setSubmittedChargeState({status: 'marking', charge});
    setActionError(null);
    try {
      const accessToken = await resolveAccessToken(setAuthState);
      if (!accessToken) return;
      const paid = await runWithCompletionEvent(
        () => markMyChargePaid(accessToken, campusId, charge.id),
        trackChargeMarkPaidComplete,
      );
      invalidatePaymentContextCache(campusId);
      setSubmittedChargeState({
        status: 'ready',
        charge: {...charge, ...paid, account: charge.account, source: charge.source ?? null},
      });
      setPaymentFeedback('입금 완료로 처리했습니다.');
    } catch (error) {
      const apiError = toApiError(error, '입금 완료 처리를 하지 못했습니다.');
      setSubmittedChargeState({status: 'ready', charge});
      setActionError(apiError);
      handleAuthError(apiError, setAuthState);
    } finally {
      paymentMutationInFlight.current = false;
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <FaithLogHeaderTopRow
          campusLabel={state.selectedCampus.campusName}
          contextLabel={`${state.user.name}님`}>
          <FaithLogHeaderIconButton
            accessibilityLabel="알림 설정 화면으로 이동"
            badge
            iconName="bell"
            onPress={onOpenNotifications}
          />
          {canOpenAdminMode ? (
            <FaithLogHeaderPillButton
              accessibilityLabel="관리자 영역 선택"
              label="관리자"
              onPress={onOpenAdminMode}
              showChevron
            />
          ) : null}
        </FaithLogHeaderTopRow>
        <Text style={styles.title}>경건생활</Text>
      </View>

      {actionError ? <DevotionActionError error={actionError} onRetry={loadDevotion} onContinue={() => setActionError(null)} /> : null}

      {locked ? (
        <LockedView
          chargeState={submittedChargeState}
          formChecks={formChecks}
          moveWeek={moveWeek}
          onCopyAccount={() => void copySubmittedPenaltyAccount()}
          onMarkPaid={() => void markSubmittedPenaltyPaid()}
          onSendWithToss={() => void sendSubmittedPenaltyWithToss()}
          paymentFeedback={paymentFeedback}
          weekly={weekly}
        />
      ) : (
        <EntryView
          counts={counts}
          formChecks={formChecks}
          invalidLateMinutes={invalidLateMinutes}
          lateMinutesText={lateMinutesText}
          moveWeek={moveWeek}
          onOpenCurrentWeek={openCurrentWeek}
          onLateMinutesChange={(value) => {
            setActionError(null);
            setLateMinutesText(value.replace(/[^\d]/g, '').slice(0, 4));
          }}
          onSaveWeek={saveWeek}
          onRequestSubmit={requestSubmitConfirm}
          penaltySummary={penaltySummary}
          saveFeedback={saveFeedback}
          savingAction={savingAction}
          selectedWeekStart={selectedWeekStart}
          showPreviousWeekNotice={initialWeekReason === 'previousUnsubmitted'}
          toggleCheck={toggleCheck}
          weekly={weekly}
        />
      )}

      <AppModal
        transparent
        visible={pendingWeek !== null}
        onRequestClose={() => { if (!saveInFlight.current) setPendingWeek(null); }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>저장하지 않은 기록이 있어요</Text>
            <Text style={styles.modalDescription}>입력한 내용을 저장하고 이동할까요?</Text>
            <Pressable
              accessibilityLabel="저장하고 이동"
              accessibilityRole="button"
              disabled={Boolean(savingAction) || invalidLateMinutes}
              onPress={() => { if (pendingWeek) void saveWeek(false, pendingWeek); }}
              style={styles.modalPrimaryButton}>
              <Text style={styles.primaryButtonText}>{savingAction ? '저장 중' : '저장하고 이동'}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="변경 취소하고 이동"
              accessibilityRole="button"
              disabled={Boolean(savingAction)}
              onPress={() => {
                if (saveInFlight.current) return;
                setSelectedDate(pendingWeek);
                setInitialWeekReason(null);
                setPendingWeek(null);
              }}
              style={styles.modalSecondaryButton}>
              <Text>변경 취소하고 이동</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="계속 작성"
              accessibilityRole="button"
              disabled={Boolean(savingAction)}
              onPress={() => setPendingWeek(null)}
              style={styles.modalSecondaryButton}>
              <Text>계속 작성</Text>
            </Pressable>
            {actionError ? <Text accessibilityRole="alert">저장하지 못했습니다. 계속 작성하거나 다시 시도해 주세요.</Text> : null}
          </View>
        </View>
      </AppModal>
      <SubmitConfirmModal
        estimatedAmountText={getSubmitConfirmAmountText(penaltySummary)}
        onCancel={cancelSubmitConfirm}
        onConfirm={() => void saveWeek(true)}
        submitting={savingAction === 'submit'}
        visible={!locked && submitConfirmVisible}
      />
    </View>
  );
}

function EntryView({
  counts,
  formChecks,
  invalidLateMinutes,
  lateMinutesText,
  moveWeek,
  onOpenCurrentWeek,
  onLateMinutesChange,
  onRequestSubmit,
  onSaveWeek,
  penaltySummary,
  saveFeedback,
  savingAction,
  selectedWeekStart,
  showPreviousWeekNotice,
  toggleCheck,
  weekly,
}: {
  counts: ReturnType<typeof getCurrentCounts>;
  formChecks: DailyFormCheck[];
  invalidLateMinutes: boolean;
  lateMinutesText: string;
  moveWeek: (direction: -1 | 1) => void;
  onOpenCurrentWeek: () => void;
  onLateMinutesChange: (value: string) => void;
  onRequestSubmit: () => void;
  onSaveWeek: (submit: boolean) => void;
  penaltySummary: DevotionPenaltySummary;
  saveFeedback: string | null;
  savingAction: SavingAction;
  selectedWeekStart: string;
  showPreviousWeekNotice: boolean;
  toggleCheck: (recordDate: string, field: DevotionCheckField) => void;
  weekly: WeeklyDevotionSummary;
}) {
  return (
    <>
      <View style={styles.weekCard}>
        <View style={styles.weekRangeRow}>
          <Pressable
            accessibilityLabel="이전 주 경건생활 보기"
            accessibilityRole="button"
            hitSlop={8}
            disabled={Boolean(savingAction)}
            onPress={() => moveWeek(-1)}>
            <Text style={styles.chevron}>〈</Text>
          </Pressable>
          <Text style={styles.weekRangeText}>
            {formatKoreanRange(selectedWeekStart, weekly.weekEndDate)}
          </Text>
          <Pressable
            accessibilityLabel="다음 주 경건생활 보기"
            accessibilityRole="button"
            hitSlop={8}
            disabled={Boolean(savingAction)}
            onPress={() => moveWeek(1)}>
            <Text style={styles.chevron}>〉</Text>
          </Pressable>
        </View>
        <View style={styles.weekRuleRow}>
          <Text style={styles.weekRuleText}>{penaltySummary.amountStatus === 'rulesUnavailable' ? '경건 기준 확인 중' : penaltySummary.rows.filter(row => row.key !== 'late').map(row => `${row.label} ${row.requiredCount}회`).join(' · ')}</Text>
          <Text style={styles.weekRuleText}>지각 벌금은 별도로 계산돼요</Text>
        </View>
        <Text style={styles.weekSummaryText}>
          현재 큐티 {counts.quietTime}/{penaltySummary.rows[0]!.requiredCount} · 기도 {counts.prayer}/{penaltySummary.rows[1]!.requiredCount} · 말씀{' '}
          {counts.bibleReading}/{penaltySummary.rows[2]!.requiredCount}
        </Text>
      </View>

      {showPreviousWeekNotice ? (
        <View accessibilityRole="summary" style={styles.previousWeekNotice}>
          <View style={styles.previousWeekNoticeText}>
            <Text style={styles.previousWeekNoticeTitle}>지난주 기록을 먼저 보여드려요</Text>
            <Text style={styles.previousWeekNoticeDescription}>
              아직 제출하지 않은 지난주 7일 기록을 확인한 뒤 제출해 주세요.
            </Text>
          </View>
          <Pressable
            accessibilityLabel="이번 주 경건생활 기록 보기"
            accessibilityRole="button"
            disabled={Boolean(savingAction)}
            onPress={onOpenCurrentWeek}
            style={({pressed}) => [styles.currentWeekButton, pressed ? styles.pressed : null]}>
            <Text style={styles.currentWeekButtonText}>이번 주 보기</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>7일 기록</Text>
        <Text style={styles.sectionDescription}>스크롤해서 한 주 기록을 모두 입력해요</Text>
      </View>

      <View style={styles.dayList}>
        {formChecks.map((check, index) => (
          <DayCheckRow
            check={check}
            disabled={Boolean(savingAction)}
            key={check.recordDate}
            label={DAY_LABELS[index] ?? ''}
            onToggle={toggleCheck}
            weekend={index >= 5}
          />
        ))}
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>토요 지각</Text>
        <Text style={styles.sectionDescription}>지각한 시간이 있다면 분 단위로 입력해요</Text>
      </View>

      <View style={styles.lateCard}>
        <View style={styles.lateText}>
          <Text style={styles.cardTitle}>지각 시간</Text>
          <Text style={styles.bodyText}>토요 모임 지각 분</Text>
        </View>
        <TextInput
          accessibilityLabel="토요 목자 모임 지각 분 입력"
          keyboardType="number-pad"
          onChangeText={onLateMinutesChange}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          style={[styles.lateInput, invalidLateMinutes ? styles.inputError : null]}
          value={lateMinutesText}
        />
      </View>
      {invalidLateMinutes ? (
        <Text style={styles.fieldError}>지각 시간은 0 이상 정수만 입력할 수 있어요.</Text>
      ) : null}

      <View style={styles.submitCard}>
        <View style={styles.submitSummary}>
          <Text style={styles.bodyText}>벌금 결과</Text>
          <Text style={styles.submitSummaryValue}>
            {getPenaltySummaryAmountText(penaltySummary)}
          </Text>
        </View>
        <Text style={styles.captionText}>{getPenaltySummaryCaption(penaltySummary)}</Text>
        <PenaltyPreviewRows penaltySummary={penaltySummary} />
        {saveFeedback ? (
          <Text accessibilityLiveRegion="polite" style={styles.inlineStatus}>
            {saveFeedback}
          </Text>
        ) : null}
        <View style={styles.actionRow}>
          <Pressable
            accessibilityLabel="경건생활 주간 임시저장"
            accessibilityRole="button"
            accessibilityState={{disabled: Boolean(savingAction) || invalidLateMinutes}}
            disabled={Boolean(savingAction) || invalidLateMinutes}
            onPress={() => onSaveWeek(false)}
            style={({pressed}) => [
              styles.secondaryButton,
              Boolean(savingAction) || invalidLateMinutes ? styles.disabled : null,
              pressed ? styles.pressed : null,
            ]}>
            <Text style={styles.secondaryButtonText}>
              {savingAction === 'draft' ? '저장 중' : '임시저장'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel="경건생활 주간 제출"
            accessibilityRole="button"
            accessibilityState={{disabled: Boolean(savingAction) || invalidLateMinutes}}
            disabled={Boolean(savingAction) || invalidLateMinutes}
            onPress={onRequestSubmit}
            style={({pressed}) => [
              styles.primaryButton,
              Boolean(savingAction) || invalidLateMinutes ? styles.disabled : null,
              pressed ? styles.pressed : null,
            ]}>
            <Text style={styles.primaryButtonText}>
              {savingAction === 'submit' ? '제출 중' : '제출하기'}
            </Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}

function PenaltyPreviewRows({penaltySummary}: {penaltySummary: DevotionPenaltySummary}) {
  return (
    <View style={styles.penaltyPreviewList}>
      {penaltySummary.rows.map((row) => (
        <View key={row.key} style={styles.penaltyPreviewRow}>
          <View style={styles.penaltyPreviewText}>
            <Text style={styles.penaltyPreviewLabel}>{row.label}</Text>
            <Text style={styles.penaltyPreviewSupporting}>{row.supportingText}</Text>
          </View>
          <Text
            style={[
              styles.penaltyPreviewAmount,
              row.amount && row.amount > 0 ? styles.dangerText : null,
            ]}>
            {getPenaltyRowAmountText(penaltySummary, row)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function SubmitConfirmModal({
  estimatedAmountText,
  onCancel,
  onConfirm,
  submitting,
  visible,
}: {
  estimatedAmountText: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  submitting: boolean;
  visible: boolean;
}) {
  return (
    <AppModal
      animationType="fade"
      onRequestClose={submitting ? undefined : onCancel}
      transparent
      visible={visible}>
      <View style={styles.modalBackdrop}>
        <View
          accessibilityLabel="주간 경건생활 제출 확인"
          accessibilityRole="alert"
          style={styles.modalCard}>
          <Text style={styles.modalTitle}>제출 후에는 수정할 수 없어요</Text>
          <Text style={styles.modalDescription}>
            이번 주 경건생활을 제출하면 체크 기록과 지각 시간이 잠기고, 벌금 계산 기준으로
            사용됩니다.{estimatedAmountText ? ` 예상 벌금은 ${estimatedAmountText}입니다.` : ''}
          </Text>
          <View style={styles.modalActionRow}>
            <Pressable
              accessibilityLabel="주간 경건생활 제출 취소"
              accessibilityRole="button"
              accessibilityState={{disabled: submitting}}
              disabled={submitting}
              onPress={onCancel}
              style={({pressed}) => [
                styles.modalSecondaryButton,
                submitting ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}>
              <Text style={styles.modalSecondaryButtonText}>다시 확인하기</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="주간 경건생활 제출 확정"
              accessibilityRole="button"
              accessibilityState={{disabled: submitting}}
              disabled={submitting}
              onPress={onConfirm}
              style={({pressed}) => [
                styles.modalPrimaryButton,
                submitting ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}>
              <Text style={styles.modalPrimaryButtonText}>
                {submitting ? '제출 중' : '제출하기'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

function LockedView({
  chargeState,
  formChecks,
  moveWeek,
  onCopyAccount,
  onMarkPaid,
  onSendWithToss,
  paymentFeedback,
  weekly,
}: {
  chargeState: SubmittedChargeState;
  formChecks: DailyFormCheck[];
  moveWeek: (direction: -1 | 1) => void;
  onCopyAccount: () => void;
  onMarkPaid: () => void;
  onSendWithToss: () => void;
  paymentFeedback: string | null;
  weekly: WeeklyDevotionSummary;
}) {
  const charge = chargeState.status === 'ready' || chargeState.status === 'marking'
    ? chargeState.charge
    : null;
  const canPay = charge?.status === 'UNPAID' && Boolean(charge.account);
  const markingPaid = chargeState.status === 'marking';

  return (
    <>
      <View style={styles.weekCard}>
        <View style={styles.weekRangeRow}>
          <Pressable
            accessibilityLabel="이전 주 경건생활 보기"
            accessibilityRole="button"
            hitSlop={8}
            disabled={markingPaid}
            onPress={() => moveWeek(-1)}>
            <Text style={styles.chevron}>〈</Text>
          </Pressable>
          <Text style={styles.weekRangeText}>{formatWeekTitle(weekly.weekStartDate)} 제출 완료</Text>
          <Pressable
            accessibilityLabel="다음 주 경건생활 보기"
            accessibilityRole="button"
            hitSlop={8}
            disabled={markingPaid}
            onPress={() => moveWeek(1)}>
            <Text style={styles.chevron}>〉</Text>
          </Pressable>
        </View>
        <View style={styles.weekRuleRow}>
          <Text style={styles.weekRuleText}>제출 완료</Text>
          <Text style={styles.weekRuleText}>입력 잠김</Text>
        </View>
      </View>

      <View style={styles.lockCard}>
        <View style={styles.lockCardHeader}>
          <Text style={styles.lockTitle}>기록 잠김</Text>
          <View style={styles.statusPill}>
            <Text style={styles.statusPillText}>잠김</Text>
          </View>
        </View>
        <Text style={styles.bodyText}>제출 후에는 이번 주 기록을 수정할 수 없어요.</Text>
      </View>

      <View style={styles.lockedDayStrip}>
        {formChecks.map((check, index) => {
          const complete = isDevotionDayComplete(check);

          return (
            <View key={check.recordDate} style={[styles.lockedDay, complete ? styles.lockedDayDone : null]}>
              <Text style={[styles.lockedDayText, complete ? styles.lockedDayTextDone : null]}>
                {DAY_LABELS[index] ?? ''}
              </Text>
              <Text style={styles.lockedDayCheck}>{complete ? '완료' : '-'}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.infoList}>
        <InfoRow
          label="제출 시간"
          supportingText={weekly.submittedAt ? `${formatSubmittedAt(weekly.submittedAt)} 저장` : '제출 완료'}
          value="완료"
          valueTone="faith"
        />
      </View>

      <View style={styles.submitCard}>
        <View style={styles.submitSummary}>
          <Text style={styles.bodyText}>벌금 결과</Text>
          <Text style={styles.submitSummaryValue}>
            {chargeState.status === 'loading' || chargeState.status === 'idle' ? '확인 중' : chargeState.status === 'error' ? '확인 실패' : charge ? formatWon(charge.amount) : '청구 없음'}
          </Text>
        </View>
        <Text style={styles.captionText}>제출된 기록의 실제 청구 금액입니다.</Text>
        {chargeState.status === 'loading' ? (
          <Text style={styles.captionText}>청구 정보를 확인하고 있어요.</Text>
        ) : chargeState.status === 'error' ? (
          <Text style={styles.captionText}>청구 정보를 확인하지 못했습니다. 다시 시도해 주세요.</Text>
        ) : canPay ? (
          <View style={styles.actionRow}>
            <Pressable
              accessibilityLabel="경건생활 벌금 계좌 복사"
              accessibilityRole="button"
              disabled={markingPaid}
              onPress={onCopyAccount}
              style={({pressed}) => [
                styles.secondaryButton,
                markingPaid ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}>
              <Text style={styles.secondaryButtonText}>계좌 복사</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="경건생활 벌금 토스로 송금"
              accessibilityRole="button"
              disabled={markingPaid}
              onPress={onSendWithToss}
              style={({pressed}) => [
                styles.secondaryButton,
                markingPaid ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}>
              <Text style={styles.secondaryButtonText}>토스로 송금</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="경건생활 벌금 입금했어요 처리"
              accessibilityRole="button"
              accessibilityState={{busy: markingPaid, disabled: markingPaid}}
              disabled={markingPaid}
              onPress={onMarkPaid}
              style={({pressed}) => [
                styles.primaryButton,
                markingPaid ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}>
              <Text style={styles.primaryButtonText}>{markingPaid ? '처리 중' : '입금했어요'}</Text>
            </Pressable>
          </View>
        ) : charge?.status === 'PAID' ? (
          <Text accessibilityRole="alert" style={styles.successText}>입금 완료로 처리된 청구입니다.</Text>
        ) : (
          <Text style={styles.captionText}>납부할 경건생활 벌금 청구가 없습니다.</Text>
        )}
        {paymentFeedback ? (
          <Text accessibilityRole="alert" style={styles.successText}>{paymentFeedback}</Text>
        ) : null}
      </View>
    </>
  );
}

function DayCheckRow({
  check,
  disabled,
  label,
  onToggle,
  weekend,
}: {
  check: DailyFormCheck;
  disabled: boolean;
  label: string;
  onToggle: (recordDate: string, field: DevotionCheckField) => void;
  weekend: boolean;
}) {
  return (
    <View style={[styles.dayRow, weekend ? styles.weekendDayRow : null]}>
      <View style={styles.dayMeta}>
        <Text style={[styles.dayLabel, weekend ? styles.weekendDayLabel : null]}>{label}</Text>
        <Text style={styles.dayDate}>{formatShortDate(check.recordDate)}</Text>
      </View>
      <View style={styles.pillRow}>
        {DEVOTION_FIELD_LABELS.map(([field, fieldLabel]) => (
          <CheckPill
            checked={check[field]}
            disabled={disabled}
            key={field}
            label={fieldLabel}
            onPress={() => onToggle(check.recordDate, field)}
          />
        ))}
      </View>
    </View>
  );
}

function CheckPill({
  checked,
  disabled,
  label,
  onPress,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={`${label} ${checked ? '체크 해제' : '체크'}`}
      accessibilityRole="checkbox"
      accessibilityState={{checked, disabled}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.checkPill,
        checked ? styles.checkPillChecked : null,
        disabled ? styles.disabled : null,
        pressed ? styles.pressed : null,
      ]}>
      <View style={styles.checkPillContent}>
        {checked ? <IconexIcon color={colors.surface} name="check" size={12} strokeWidth={2.4} /> : null}
        <Text style={[styles.checkPillText, checked ? styles.checkPillTextChecked : null]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function InfoRow({
  label,
  supportingText,
  value,
  valueTone,
}: {
  label: string;
  supportingText: string;
  value: string;
  valueTone: 'danger' | 'faith' | 'muted';
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoSupporting}>{supportingText}</Text>
      </View>
      <View style={styles.infoPill}>
        <Text
          style={[
            styles.infoPillText,
            valueTone === 'danger' ? styles.dangerText : null,
            valueTone === 'muted' ? styles.mutedText : null,
          ]}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function getPenaltySummaryAmountText(penaltySummary: DevotionPenaltySummary) {
  if (penaltySummary.amountStatus !== 'ready') {
    return '규칙 확인 필요';
  }

  return `예상 ${formatWon(penaltySummary.totalEstimatedAmount ?? 0)}`;
}

function getPenaltySummaryCaption(penaltySummary: DevotionPenaltySummary) {
  if (penaltySummary.amountStatus === 'rulesEmpty') {
    return '활성 벌금 규칙을 불러오지 못했어요.';
  }

  if (penaltySummary.amountStatus === 'rulesUnavailable') {
    return '벌금 규칙을 불러오지 못했어요.';
  }

  return penaltySummary.totalEstimatedAmount && penaltySummary.totalEstimatedAmount > 0
    ? '현재 입력값 기준 예상 금액이에요.'
    : '현재 입력값 기준 벌금 없음';
}

function getPenaltyRowAmountText(
  penaltySummary: DevotionPenaltySummary,
  row: DevotionPenaltySummary['rows'][number],
) {
  if (penaltySummary.amountStatus !== 'ready') {
    return '규칙 확인';
  }

  return formatWon(row.amount ?? 0);
}

function getSubmitConfirmAmountText(penaltySummary: DevotionPenaltySummary) {
  if (penaltySummary.amountStatus !== 'ready') {
    return null;
  }

  return formatWon(penaltySummary.totalEstimatedAmount ?? 0);
}

function DevotionErrorState({error, onRetry}: {error: ApiError; onRetry: () => void}) {
  const presentation = getApiErrorPresentation(error, {
    conflictTitle: '최신 경건 기록 확인이 필요합니다',
    conflictMessage: '서버의 최신 경건생활 상태와 충돌했습니다. 다시 불러와 주세요.',
    permissionTitle: '경건생활 접근 권한이 없습니다',
    permissionMessage: 'ACTIVE 캠퍼스 멤버에게만 경건생활 화면이 열립니다.',
    defaultTitle: '경건생활을 불러오지 못했습니다',
  });

  switch (error.kind) {
    case 'sessionExpired':
    case 'error':
      return (
        <ErrorState
          title={presentation.title}
          message={presentation.message}
          actionLabel={presentation.actionLabel}
          actionAccessibilityLabel="경건생활 오류 후 다시 시도"
          {...(presentation.retryable ? {onActionPress: onRetry} : {})}
        />
      );
    case 'permissionDenied':
      return (
        <PermissionDenied
          title={presentation.title}
          message={presentation.message}
          actionLabel={presentation.actionLabel}
          actionAccessibilityLabel="경건생활 권한 오류 후 다시 시도"
          {...(presentation.retryable ? {onActionPress: onRetry} : {})}
        />
      );
    case 'conflict':
      return (
        <Conflict
          title={presentation.title}
          message={presentation.message}
          actionLabel={presentation.actionLabel}
          actionAccessibilityLabel="경건생활 충돌 후 다시 불러오기"
          {...(presentation.retryable ? {onActionPress: onRetry} : {})}
        />
      );
    case 'offline':
      return (
        <Offline
          title={presentation.title}
          message={presentation.message}
          actionLabel={presentation.actionLabel}
          actionAccessibilityLabel="경건생활 오프라인 후 다시 시도"
          {...(presentation.retryable ? {onActionPress: onRetry} : {})}
        />
      );
    default:
      return assertNever(error.kind);
  }
}

function DevotionActionError({error, onRetry, onContinue}: {error: ApiError; onRetry: () => void; onContinue: () => void}) {
  if (error.code === 'BILLING_REQUIRED_PAYMENT_ACCOUNT_MISSING') {
    return (
      <ErrorState
        title="경건생활을 제출하지 못했습니다"
        message="벌금 청구에 필요한 활성 벌금 납부 계좌가 등록되지 않았습니다. 캠퍼스 관리자에게 벌금 계좌 등록 또는 활성화를 요청해 주세요. 입력한 체크와 지각 시간은 현재 화면에 남아 있습니다. 계좌 설정이 완료되면 아래 제출하기를 다시 눌러 주세요."
      />
    );
  }
  if (error.code === 'DEVOTION_WEEKLY_ALREADY_SUBMITTED') {
    return (
      <Conflict
        title="이미 제출된 주차입니다"
        message="서버에서 제출 완료 주차로 응답했습니다. 최신 상태를 다시 불러오면 입력이 잠깁니다."
        actionLabel="다시 불러오기"
        actionAccessibilityLabel="이미 제출된 주차 다시 불러오기"
        onActionPress={onRetry}
      />
    );
  }

  const presentation = getApiErrorPresentation(error);
  return <ErrorState title={presentation.title} message={presentation.message}
    actionLabel="입력 계속하기" actionAccessibilityLabel="입력한 경건 기록 유지하고 계속하기" onActionPress={onContinue} />;
}

async function resolveAccessToken(setAuthState: (state: AuthGateState) => void) {
  return resolveCurrentAccessToken(() => {
    setAuthState({status: 'sessionExpired', message: '저장된 access token이 없습니다.'});
  });
}

function handleAuthError(error: ApiError, setAuthState: (state: AuthGateState) => void) {
  if (error.kind === 'sessionExpired') {
    void clearTokens(error.authSessionGeneration);
    setAuthState({status: 'sessionExpired', message: error.message});
  }
}

function normalizeWeekChecks(weekly: WeeklyDevotionSummary): DailyFormCheck[] {
  const start = parseDate(weekly.weekStartDate);
  const recordDates = Array.from({length: 7}, (_, index) =>
    formatLocalDate(addDays(start, index)),
  );

  return getWeeklyDevotionEntryState(weekly, recordDates).dailyChecks;
}

function getCurrentCounts(checks: DailyFormCheck[]) {
  return checks.reduce(
    (accumulator, check) => ({
      quietTime: accumulator.quietTime + Number(check.quietTimeChecked),
      prayer: accumulator.prayer + Number(check.prayerChecked),
      bibleReading: accumulator.bibleReading + Number(check.bibleReadingChecked),
    }),
    {quietTime: 0, prayer: 0, bibleReading: 0},
  );
}

function isDevotionDayComplete(check: DailyFormCheck) {
  return check.quietTimeChecked && check.prayerChecked && check.bibleReadingChecked;
}

function parseLateMinutes(value: string) {
  if (value.trim() === '') {
    return 0;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

function getWeekStartDate(date: Date) {
  const start = new Date(date);
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);

  return formatLocalDate(start);
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00`);
}

function addDays(date: Date, amount: number) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + amount);

  return nextDate;
}

function formatLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function formatShortDate(value: string) {
  const date = parseDate(value);

  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatKoreanRange(startValue: string, endValue: string) {
  const start = parseDate(startValue);
  const end = parseDate(endValue);

  return `${start.getMonth() + 1}월 ${start.getDate()}일 - ${end.getMonth() + 1}월 ${end.getDate()}일`;
}

function formatWeekTitle(startValue: string) {
  const start = parseDate(startValue);

  return `${start.getMonth() + 1}월 ${Math.ceil(start.getDate() / 7)}주차`;
}

function formatSubmittedAt(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');

  return `${year}.${month}.${day} ${hour}:${minute}`;
}

function toApiError(error: unknown, fallback: string): ApiError {
  if (error instanceof FaithLogApiError) {
    return error.detail;
  }

  return {kind: 'error', message: fallback};
}

function assertNever(value: never): never {
  throw new Error(`Unhandled state: ${String(value)}`);
}

const styles = StyleSheet.create({
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  bodyText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  campusChip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.faithSoft,
    borderRadius: 12,
    justifyContent: 'center',
    maxWidth: '100%',
    minHeight: 30,
    paddingHorizontal: 10,
  },
  campusChipText: {
    ...typography.caption,
    color: colors.faith,
    maxWidth: 220,
    fontWeight: '600',
  },
  captionText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  currentWeekButton: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderRadius: radius.control,
    borderWidth: 1,
    minHeight: control.compactHeight,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  currentWeekButtonText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  cardTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  checkPill: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: control.compactHeight,
    justifyContent: 'center',
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
  },
  checkPillChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkPillContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
    justifyContent: 'center',
    minWidth: 0,
  },
  checkPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    textAlign: 'center',
    fontWeight: '600',
    flexShrink: 1,
  },
  checkPillTextChecked: {
    color: colors.surface,
  },
  chevron: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
  },
  dangerText: {
    color: colors.danger,
  },
  dayDate: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
  },
  dayLabel: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 20,
  },
  dayList: {
    gap: 10,
  },
  dayMeta: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    minWidth: 72,
  },
  dayRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  disabled: {
    opacity: 0.52,
  },
  fieldError: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  header: {
    gap: 14,
  },
  infoLabel: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
  },
  infoList: {
    gap: 12,
  },
  infoPill: {
    alignItems: 'center',
    backgroundColor: colors.faithSoft,
    borderRadius: 14,
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  infoPillText: {
    ...typography.caption,
    color: colors.faith,
    fontWeight: '600',
  },
  infoRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 72,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  infoSupporting: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  infoText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  inlineStatus: {
    color: colors.faith,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  inputError: {
    borderColor: colors.danger,
  },
  lateCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 76,
    paddingHorizontal: 20,
  },
  lateInput: {
    ...typography.body,
    backgroundColor: colors.background,
    borderColor: colors.borderSoft,
    borderRadius: radius.control,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: control.height,
    textAlign: 'center',
    width: 96,
    paddingVertical: 10,
  },
  lateText: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  lockCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    gap: 14,
    minHeight: 102,
    paddingHorizontal: 24,
    paddingVertical: 22,
  },
  lockCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  lockTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flex: 1,
  },
  lockedDay: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 14,
    height: 64,
    justifyContent: 'center',
    width: 42,
  },
  lockedDayCheck: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  lockedDayDone: {
    backgroundColor: colors.borderSoft,
  },
  lockedDayStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  lockedDayText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    textAlign: 'center',
  },
  lockedDayTextDone: {
    color: colors.primary,
  },
  mutedText: {
    color: colors.textMuted,
  },
  penaltyPreviewAmount: {
    color: colors.faith,
    flexShrink: 0,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    textAlign: 'right',
  },
  penaltyPreviewLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  penaltyPreviewList: {
    borderColor: colors.borderSoft,
    borderTopWidth: 1,
    gap: 8,
    paddingTop: 10,
  },
  penaltyPreviewRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    minHeight: 34,
  },
  penaltyPreviewSupporting: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
  },
  penaltyPreviewText: {
    flex: 1,
    gap: 1,
    minWidth: 0,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(25, 31, 40, 0.28)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: 16,
    maxWidth: 342,
    padding: spacing.card,
    width: '100%',
  },
  modalDescription: {
    ...typography.body,
    color: colors.textSecondary,
  },
  modalPrimaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.control,
    flex: 1,
    minHeight: control.height,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  modalPrimaryButtonText: {
    ...typography.label,
    color: colors.surface,
  },
  modalSecondaryButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: radius.control,
    borderWidth: 1,
    flex: 1,
    minHeight: control.height,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  modalSecondaryButtonText: {
    ...typography.label,
    color: colors.textPrimary,
  },
  modalTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  pillRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'flex-end',
    minWidth: 0,
  },
  pressed: {
    opacity: 0.78,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.control,
    flex: 1,
    minHeight: control.height,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  primaryButtonText: {
    ...typography.label,
    color: colors.surface,
  },
  previousWeekNotice: {
    alignItems: 'center',
    backgroundColor: colors.borderSoft,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 12,
    minHeight: 70,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  previousWeekNoticeDescription: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  previousWeekNoticeText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  previousWeekNoticeTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  screen: {
    backgroundColor: colors.background,
    gap: 20,
    marginHorizontal: -24,
    marginTop: -28,
    minHeight: 736,
    paddingBottom: 24,
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: radius.control,
    borderWidth: 1,
    flex: 1,
    minHeight: control.height,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  secondaryButtonText: {
    ...typography.label,
    color: colors.textPrimary,
  },
  sectionDescription: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  sectionHeader: {
    gap: 4,
    marginTop: 20,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
  },
  statusPill: {
    alignItems: 'center',
    backgroundColor: colors.faithSoft,
    borderRadius: 14,
    minHeight: 28,
    justifyContent: 'center',
    minWidth: 72,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  statusPillText: {
    ...typography.caption,
    color: colors.faith,
    fontWeight: '600',
  },
  submitCard: {
    backgroundColor: colors.surface,
    borderColor: colors.borderSoft,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 16,
  },
  submitSummary: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  submitSummaryValue: {
    color: colors.danger,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  successText: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  title: {
    ...typography.screenTitle,
    color: colors.textPrimary,
  },
  weekCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    gap: 12,
    minHeight: 112,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  weekendDayLabel: {
    color: colors.faith,
  },
  weekendDayRow: {
    backgroundColor: colors.borderSoft,
    borderColor: colors.mint,
  },
  weekRangeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  weekRangeText: {
    color: colors.textPrimary,
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 26,
    textAlign: 'center',
  },
  weekRuleRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  weekRuleText: {
    color: colors.faith,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
    textAlign: 'center',
  },
  weekSummaryText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
});
