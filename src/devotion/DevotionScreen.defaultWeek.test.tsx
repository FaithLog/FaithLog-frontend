import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {WeeklyDevotionSummary} from '../api/types';
import type {AuthGateState} from '../auth/authGate';

const api = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn().mockResolvedValue({status: 'copied'}),
  fetchMyCharges: vi.fn(),
  fetchPenaltyRules: vi.fn(),
  fetchWeeklyDevotionSummary: vi.fn(),
  formatAccountClipboardText: vi.fn(() => '카카오뱅크 333333333333'),
  markMyChargePaid: vi.fn(),
  runTossRemittanceWithCopyFallback: vi.fn(),
  saveWeeklyDevotion: vi.fn(),
}));

vi.mock('react-native', async () => {
  const ReactModule = await import('react');
  const host = (name: string) => ({children, ...props}: React.PropsWithChildren<Record<string, unknown>>) =>
    ReactModule.createElement(name, props, children);

  return {
    Linking: {canOpenURL: vi.fn().mockResolvedValue(true), openURL: vi.fn().mockResolvedValue(undefined)},
    Modal: host('Modal'),
    Pressable: host('Pressable'),
    StyleSheet: {create: (styles: unknown) => styles},
    Text: host('Text'),
    TextInput: host('TextInput'),
    View: host('View'),
  };
});

vi.mock('../api/client', () => ({
  ...api,
  FaithLogApiError: class FaithLogApiError extends Error {
    constructor(readonly detail: Record<string, unknown>) {
      super(String(detail.message));
    }
  },
}));
vi.mock('../api/errorPolicy', () => ({
  getApiErrorPresentation: () => ({
    actionLabel: '다시 시도',
    message: '오류',
    title: '오류',
  }),
}));
vi.mock('../api/tokenStorage', () => ({clearTokens: vi.fn()}));
vi.mock('../analytics/appAnalytics', () => ({
  trackChargeMarkPaidComplete: vi.fn(),
  trackDevotionSubmitComplete: vi.fn(),
}));
vi.mock('../payments/paymentContextCache', () => ({invalidatePaymentContextCache: vi.fn()}));
vi.mock('../payments/tossRemittance', () => ({
  createTossRemittanceOpener: vi.fn(() => vi.fn()),
  runTossRemittanceWithCopyFallback: api.runTossRemittanceWithCopyFallback,
}));
vi.mock('../utils/clipboard', () => ({
  copyTextToClipboard: api.copyTextToClipboard,
  formatAccountClipboardText: api.formatAccountClipboardText,
}));
vi.mock('../analytics/trackedApiSuccess', () => ({
  runWithCompletionEvent: (request: () => Promise<unknown>) => request(),
}));
vi.mock('../auth/accessTokenResolver', () => ({
  resolveCurrentAccessToken: vi.fn().mockResolvedValue('access-token'),
}));
vi.mock('../components/IconexIcon', () => ({IconexIcon: () => null}));
vi.mock('../components/ui', async () => {
  const ReactModule = await import('react');
  const host = (name: string) => ({children, ...props}: React.PropsWithChildren<Record<string, unknown>>) =>
    ReactModule.createElement(name, props, children);

  return {
    Conflict: host('Conflict'),
    ErrorState: host('ErrorState'),
    FaithLogHeaderIconButton: host('FaithLogHeaderIconButton'),
    FaithLogHeaderPillButton: host('FaithLogHeaderPillButton'),
    FaithLogHeaderTopRow: host('FaithLogHeaderTopRow'),
    Loading: ({message}: {message: string}) => ReactModule.createElement('Text', null, message),
    Offline: host('Offline'),
    PermissionDenied: host('PermissionDenied'),
  };
});
vi.mock('../theme', async (importOriginal) => ({
  ...await importOriginal<typeof import('../theme')>(),
  colors: new Proxy({}, {get: () => '#000000'}),
}));

import {DevotionScreen} from './DevotionScreen';
import {FaithLogApiError} from '../api/client';

(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

describe('DevotionScreen initial week', () => {
  it('refreshes mission eligibility after a successful weekly draft save', async () => {
    const onWeeklySaved = vi.fn();
    api.fetchWeeklyDevotionSummary.mockResolvedValueOnce(weekly('2026-08-03', null));
    api.saveWeeklyDevotion.mockRejectedValueOnce(new Error('network'));
    api.saveWeeklyDevotion.mockResolvedValueOnce(weekly('2026-08-03', null));
    const renderer = await renderScreen('2026-08-03', onWeeklySaved);
    await act(async () => { await byLabel(renderer, '경건생활 주간 임시저장').props.onPress(); });
    expect(onWeeklySaved).not.toHaveBeenCalled();
    await act(async () => { await byLabel(renderer, '경건생활 주간 임시저장').props.onPress(); });
    expect(api.saveWeeklyDevotion.mock.lastCall?.[3]).toMatchObject({submit: false});
    expect(onWeeklySaved).toHaveBeenCalledOnce();
    await act(async () => renderer.unmount());
  });
  it('lets the user continue after a failed submission without reloading or losing input', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, week: string) => Promise.resolve(weekly(week, null)),
    );
    api.saveWeeklyDevotion.mockRejectedValueOnce(new FaithLogApiError({kind: 'offline', message: 'network'}));
    const renderer = await renderScreen('2026-08-03');
    await act(async () => { byLabel(renderer, '토요 목자 모임 지각 분 입력').props.onChangeText('9'); });
    await act(async () => { byLabel(renderer, '경건생활 주간 제출').props.onPress(); });
    await act(async () => { await byLabel(renderer, '주간 경건생활 제출 확정').props.onPress(); });
    const error = renderer.root.findByType('ErrorState' as never);
    expect(error.props.actionLabel).toBe('입력 계속하기');
    await act(async () => { error.props.onActionPress(); });
    expect(byLabel(renderer, '토요 목자 모임 지각 분 입력').props.value).toBe('9');
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    expect(api.saveWeeklyDevotion).toHaveBeenCalledOnce();
    await act(async () => renderer.unmount());
  });
  it('keeps unsaved edits until the user explicitly discards them', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, week: string) => Promise.resolve(weekly(week, null)),
    );
    const renderer = await renderScreen('2026-08-03');
    await act(async () => { byLabel(renderer, '토요 목자 모임 지각 분 입력').props.onChangeText('9'); });
    await act(async () => { byLabel(renderer, '다음 주 경건생활 보기').props.onPress(); });
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    await act(async () => { byLabel(renderer, '계속 작성').props.onPress(); });
    expect(byLabel(renderer, '토요 목자 모임 지각 분 입력').props.value).toBe('9');
    await act(async () => { byLabel(renderer, '다음 주 경건생활 보기').props.onPress(); });
    await act(async () => { byLabel(renderer, '변경 취소하고 이동').props.onPress(); });
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenLastCalledWith('access-token', 1, '2026-08-10');
    await act(async () => renderer.unmount());
  });

  it('finds historical charges beyond the first page and shows the billed amount', async () => {
    api.fetchWeeklyDevotionSummary.mockResolvedValue(weekly('2026-08-03', '2026-08-11T03:00:00Z'));
    const page = await api.fetchMyCharges();
    api.fetchMyCharges.mockResolvedValueOnce({...page, items: [], totalPages: 2})
      .mockResolvedValueOnce({...page, page: 1, items: [{...page.items[0], amount: 12345}]});
    const renderer = await renderScreen('2026-08-03');
    expect(api.fetchMyCharges).toHaveBeenLastCalledWith('access-token', 1, expect.objectContaining({page: 1}));
    expect(JSON.stringify(renderer.toJSON())).toContain('12,345');
    await act(async () => renderer.unmount());
  });

  it('blocks week navigation while saving and navigates only after a successful save', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, week: string) => Promise.resolve(weekly(week, null)),
    );
    let finishSave!: (value: WeeklyDevotionSummary) => void;
    api.saveWeeklyDevotion.mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; }));
    const renderer = await renderScreen('2026-08-03');
    await act(async () => { byLabel(renderer, '토요 목자 모임 지각 분 입력').props.onChangeText('9'); });
    await act(async () => { byLabel(renderer, '다음 주 경건생활 보기').props.onPress(); });
    await act(async () => { byLabel(renderer, '저장하고 이동').props.onPress(); });
    expect(byLabel(renderer, '다음 주 경건생활 보기').props.disabled).toBe(true);
    await act(async () => { byLabel(renderer, '다음 주 경건생활 보기').props.onPress(); });
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    await act(async () => { finishSave({...weekly('2026-08-03', null), saturdayLateMinutes: 9}); await flushPromises(); });
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenLastCalledWith('access-token', 1, '2026-08-10');
    await act(async () => renderer.unmount());
  });

  it('preserves edits and stays on the same week when save-and-move fails', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, week: string) => Promise.resolve(weekly(week, null)),
    );
    api.saveWeeklyDevotion.mockRejectedValueOnce(new Error('network'));
    const renderer = await renderScreen('2026-08-03');
    await act(async () => { byLabel(renderer, '토요 목자 모임 지각 분 입력').props.onChangeText('9'); });
    await act(async () => { byLabel(renderer, '다음 주 경건생활 보기').props.onPress(); });
    await act(async () => { byLabel(renderer, '저장하고 이동').props.onPress(); await flushPromises(); });
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    expect(byLabel(renderer, '토요 목자 모임 지각 분 입력').props.value).toBe('9');
    await act(async () => { byLabel(renderer, '계속 작성').props.onPress(); });
    await act(async () => renderer.unmount());
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-11T03:00:00.000Z'));
    api.fetchPenaltyRules.mockResolvedValue([]);
    api.runTossRemittanceWithCopyFallback.mockResolvedValue({status: 'opened'});
    api.markMyChargePaid.mockResolvedValue({
      id: 91,
      paymentCategory: 'PENALTY',
      title: '경건 벌금',
      reason: '경건 미제출',
      amount: 1000,
      status: 'PAID',
      paidAt: '2026-08-11T04:00:00Z',
    });
    api.fetchMyCharges.mockResolvedValue({
      campusId: 1,
      campusName: '프론트 QA 캠퍼스',
      region: '서울',
      summary: {totalAmount: 1000, unpaidAmount: 1000, paidAmount: 0, waivedAmount: 0, canceledAmount: 0},
      items: [{
        id: 91,
        paymentCategory: 'PENALTY',
        title: '경건 벌금',
        reason: '경건 미제출',
        amount: 1000,
        status: 'UNPAID',
        account: {
          paymentAccountId: 12,
          bankName: '카카오뱅크',
          accountNumber: '333-333-333333',
          accountHolder: '담당자',
        },
        source: {sourceType: 'DEVOTION_RECORD', sourceId: 1},
      }],
      page: 0,
      size: 100,
      totalElements: 1,
      totalPages: 1,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('explains the missing penalty account, preserves input and allows resubmission after setup', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, weekStartDate: string) => Promise.resolve(weekly(weekStartDate, null)),
    );
    api.saveWeeklyDevotion.mockRejectedValueOnce(new FaithLogApiError({
      kind: 'error', status: 400, code: 'BILLING_REQUIRED_PAYMENT_ACCOUNT_MISSING', message: '관리자에게 문의하세요',
    }));
    api.saveWeeklyDevotion.mockResolvedValueOnce(weekly('2026-08-03', '2026-08-11T03:00:00Z'));
    const renderer = await renderScreen('2026-08-03');
    await act(async () => {
      renderer.root.findAll((node) => String(node.type) === 'Pressable' && node.props.accessibilityLabel === '큐티 체크')[0]!.props.onPress();
      byLabel(renderer, '토요 목자 모임 지각 분 입력').props.onChangeText('7');
    });
    const submit = async () => {
      await act(async () => { byLabel(renderer, '경건생활 주간 제출').props.onPress(); });
      await act(async () => {
        await byLabel(renderer, '주간 경건생활 제출 확정').props.onPress();
        await flushPromises();
      });
    };
    await submit();
    const error = renderer.root.findByType('ErrorState' as never);
    expect(error.props.title).toBe('경건생활을 제출하지 못했습니다');
    expect(error.props.message).toContain('캠퍼스 관리자');
    expect(error.props.message).toContain('벌금 계좌 등록 또는 활성화');
    expect(error.props.onActionPress).toBeUndefined();
    expect(byLabel(renderer, '토요 목자 모임 지각 분 입력').props.value).toBe('7');
    expect(renderer.root.findAll((node) => String(node.type) === 'Pressable' && node.props.accessibilityLabel === '큐티 체크 해제')).toHaveLength(1);
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    const failedBody = api.saveWeeklyDevotion.mock.calls[0]![3];
    expect(failedBody).toMatchObject({saturdayLateMinutes: 7, submit: true});
    await submit();
    expect(api.saveWeeklyDevotion.mock.calls[1]![3]).toEqual(failedBody);
    expect(renderer.root.findAllByType('ErrorState' as never)).toHaveLength(0);
    await act(async () => renderer.unmount());
  });

  it('shows only the immediately previous week when it is unsubmitted', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, weekStartDate: string) =>
        Promise.resolve(weekly(weekStartDate, null)),
    );

    const renderer = await renderScreen(null);

    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledWith(
      'access-token',
      1,
      '2026-08-03',
    );
    expect(textOccurrences(renderer, '지난주 기록을 먼저 보여드려요')).toBe(1);
    expect(textOccurrences(renderer, '8월 3일 - 8월 9일')).toBe(1);
    await act(async () => renderer.unmount());
  });

  it('keeps the current week when the immediately previous week was submitted', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, weekStartDate: string) => Promise.resolve(
        weekly(
          weekStartDate,
          weekStartDate === '2026-08-03' ? '2026-08-10T01:00:00Z' : null,
        ),
      ),
    );

    const renderer = await renderScreen(null);

    expect(api.fetchWeeklyDevotionSummary.mock.calls.map((call) => call[2])).toEqual([
      '2026-08-03',
      '2026-08-10',
    ]);
    expect(textOccurrences(renderer, '지난주 기록을 먼저 보여드려요')).toBe(0);
    expect(textOccurrences(renderer, '8월 10일 - 8월 16일')).toBe(1);
    await act(async () => renderer.unmount());
  });

  it('lets the user move to the current week without being forced back', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, weekStartDate: string) =>
        Promise.resolve(weekly(weekStartDate, null)),
    );
    const renderer = await renderScreen(null);

    await act(async () => {
      byLabel(renderer, '이번 주 경건생활 기록 보기').props.onPress();
      await flushPromises();
    });

    expect(api.fetchWeeklyDevotionSummary.mock.calls.map((call) => call[2])).toEqual([
      '2026-08-03',
      '2026-08-10',
    ]);
    expect(textOccurrences(renderer, '지난주 기록을 먼저 보여드려요')).toBe(0);
    expect(textOccurrences(renderer, '8월 10일 - 8월 16일')).toBe(1);
    await act(async () => renderer.unmount());
  });

  it('uses an explicitly selected calendar week without checking the previous week', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, weekStartDate: string) =>
        Promise.resolve(weekly(weekStartDate, null)),
    );

    const renderer = await renderScreen('2026-07-29');

    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledOnce();
    expect(api.fetchWeeklyDevotionSummary).toHaveBeenCalledWith(
      'access-token',
      1,
      '2026-07-27',
    );
    expect(textOccurrences(renderer, '7월 27일 - 8월 2일')).toBe(1);
    await act(async () => renderer.unmount());
  });

  it('replaces home and result actions with payment actions after submission', async () => {
    api.fetchWeeklyDevotionSummary.mockImplementation(
      (_token: string, _campusId: number, weekStartDate: string) =>
        Promise.resolve(weekly(weekStartDate, '2026-08-10T01:00:00Z')),
    );

    const renderer = await renderScreen('2026-08-03');

    expect(() => byLabel(renderer, '경건생활 벌금 토스로 송금')).not.toThrow();
    expect(() => byLabel(renderer, '경건생활 벌금 계좌 복사')).not.toThrow();
    expect(() => byLabel(renderer, '경건생활 벌금 입금했어요 처리')).not.toThrow();
    expect(renderer.root.findAll((node) => node.props.accessibilityLabel === '홈으로 돌아가기')).toHaveLength(0);
    expect(renderer.root.findAll((node) => node.props.accessibilityLabel === '경건생활 벌금 결과 보기')).toHaveLength(0);

    expect(api.fetchMyCharges).toHaveBeenCalledWith('access-token', 1, {
      includeArchived: true,
      page: 0,
      paymentCategory: 'PENALTY',
      size: 100,
      status: 'ALL',
    });
    await act(async () => {
      await byLabel(renderer, '경건생활 벌금 계좌 복사').props.onPress();
      await flushPromises();
    });
    expect(api.formatAccountClipboardText).toHaveBeenCalledWith({
      accountHolder: '담당자',
      accountNumber: '333-333-333333',
      bankName: '카카오뱅크',
      paymentAccountId: 12,
    });
    expect(api.copyTextToClipboard).toHaveBeenCalledWith('카카오뱅크 333333333333');
    expect(textOccurrences(renderer, '은행명과 계좌번호를 복사했습니다.')).toBe(1);
    await act(async () => {
      await byLabel(renderer, '경건생활 벌금 토스로 송금').props.onPress();
      await byLabel(renderer, '경건생활 벌금 입금했어요 처리').props.onPress();
      await flushPromises();
    });
    expect(api.runTossRemittanceWithCopyFallback).toHaveBeenCalledOnce();
    expect(api.markMyChargePaid).toHaveBeenCalledWith('access-token', 1, 91);
    expect(textOccurrences(renderer, '입금 완료로 처리된 청구입니다.')).toBe(1);
    await act(async () => renderer.unmount());
  });
});

async function renderScreen(initialSelectedDate: string | null, onWeeklySaved = vi.fn()) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <DevotionScreen
        canOpenAdminMode={false}
        initialSelectedDate={initialSelectedDate}
        onOpenAdminMode={vi.fn()}
        onOpenNotifications={vi.fn()}
        onWeeklySaved={onWeeklySaved}
        setAuthState={vi.fn()}
        state={authenticatedState()}
      />,
    );
    await flushPromises();
  });

  return renderer;
}

async function flushPromises() {
  for (let index = 0; index < 8; index += 1) {
    await Promise.resolve();
  }
}

function authenticatedState(): Extract<AuthGateState, {status: 'authenticated'}> {
  const selectedCampus = {
    membershipId: 10,
    campusId: 1,
    campusName: '프론트 QA 캠퍼스',
    region: '서울',
    campusRole: 'MEMBER' as const,
    status: 'ACTIVE',
  };

  return {
    status: 'authenticated',
    activeCampuses: [selectedCampus],
    selectedCampus,
    user: {
      id: 7,
      name: '사용자',
      email: 'user@example.test',
      role: 'USER',
      isActive: true,
      lastLoginAt: null,
      campusMemberships: [],
    },
  };
}

function weekly(weekStartDate: string, submittedAt: string | null): WeeklyDevotionSummary {
  const start = new Date(`${weekStartDate}T00:00:00Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);

  return {
    weeklyRecordId: 1,
    campusId: 1,
    campusName: '프론트 QA 캠퍼스',
    region: '서울',
    userId: 7,
    weekStartDate,
    weekEndDate: end.toISOString().slice(0, 10),
    quietTimeCount: 0,
    prayerCount: 0,
    bibleReadingCount: 0,
    saturdayLateMinutes: 0,
    submittedAt,
    dailyChecks: [],
  };
}

function textOccurrences(renderer: ReactTestRenderer, text: string) {
  return renderer.root.findAll((node) =>
    String(node.type) === 'Text' && node.children.join('') === text).length;
}

function byLabel(renderer: ReactTestRenderer, accessibilityLabel: string) {
  return renderer.root.find((node) => node.props.accessibilityLabel === accessibilityLabel);
}
