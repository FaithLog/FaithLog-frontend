import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import type {ElementType, PropsWithChildren} from 'react';
import {afterEach, expect, it, vi} from 'vitest';
import {BibleQuizScreen} from './BibleQuizScreen';
import type {QuizState} from './bibleQuizApi';

const lifecycle = vi.hoisted(() => ({change: (_next: string) => {}}));
vi.mock('react-native', async () => {
  const {createElement} = await import('react');
  const host = (name: string) => ({children, ...props}: PropsWithChildren<Record<string, unknown>>) =>
    createElement(name, props, children);
  return {
    View: host('View'), Pressable: host('Pressable'), Modal: host('Modal'), Text: host('Text'), TextInput: host('TextInput'), Image: host('Image'),
    AccessibilityInfo: {isReduceMotionEnabled: async () => true, addEventListener: () => ({remove: vi.fn()})},
    Animated: {
      View: host('AnimatedView'), Text: host('AnimatedText'),
      Value: class {setValue() {} interpolate() {return 0;}},
    },
    StyleSheet: {create: (styles: unknown) => styles},
    AppState: {currentState: 'active', addEventListener: (_event: string, change: (next: string) => void) => {
      lifecycle.change = change;
      return {remove: vi.fn()};
    }},
    BackHandler: {addEventListener: () => ({remove: vi.fn()})},
  };
});
vi.mock('../components/ui', async () => {
  const {createElement} = await import('react');
  return {Button: ({children, ...props}: PropsWithChildren<Record<string, unknown>>) =>
    createElement('Button', props, children)};
});
vi.mock('../components/IconexIcon', () => ({IconexIcon: () => null}));
vi.mock('./quizAssets', () => ({getQuizBookAsset: () => 1, getQuizRewardAsset: () => 2}));
vi.mock('../api/client', () => ({apiRequest: vi.fn()}));
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

const date = '2026-12-01';
const ready: QuizState = {date, difficulty: 'EASY', next: 1, active: false, points: 0, reviews: []};
const skipped: QuizState = {...ready, next: 2, reviews: [
  {position: 1, outcome: 'SKIPPED', excerpt: '지문', explanation: '해설', reference: '창세기 1:1', sourceText: '본문'},
]};
let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree?.unmount());
});

async function render(state: QuizState, cached: {date: string; position: number} | null) {
  const storage = {read: vi.fn(async () => cached), write: vi.fn(async () => {}), clear: vi.fn(async () => {})};
  const api = {
    status: vi.fn(async () => state), start: vi.fn(async () => ready), finish: vi.fn(async () => skipped),
    open: vi.fn(async () => {
      const now = Date.now();
      return {
        format: 'OX' as const, prompt: '질문', excerpt: '지문', choices: null,
        serverNow: new Date(now).toISOString(), deadline: new Date(now + 12_000).toISOString(),
      };
    }),
  };
  await act(async () => {
    tree = create(<BibleQuizScreen api={api} storage={storage} onBack={vi.fn()} onPointsChanged={vi.fn()} />);
  });
  return {api, storage};
}

function button(label: string) {
  return tree?.root.findAllByType('Button' as ElementType).find(node => node.props.accessibilityLabel === label);
}

it('recovers an open question after process death and waits before opening the next', async () => {
  const {api, storage} = await render({...ready, active: true}, {date, position: 1});
  expect(api.finish).toHaveBeenCalledExactlyOnceWith({date, position: 1}, {skip: true});
  expect(storage.clear).toHaveBeenCalledOnce();
  expect(button('다음 문제 시작')).toBeDefined();
  expect(api.open).not.toHaveBeenCalled();
});

it('keeps a result already accepted by the server even when its local marker remains', async () => {
  const accepted: QuizState = {...skipped, points: 50, reviews: skipped.reviews.map(item => ({...item, outcome: 'CORRECT'}))};
  const {api} = await render(accepted, {date, position: 1});
  expect(api.finish).not.toHaveBeenCalled();
  const labels = tree?.root.findAllByType('Text' as ElementType).map(node => node.children.join(''));
  expect(labels).toContain('1 / 10 · 50P 획득');
});

it('skips on background and return, while a brief inactive state leaves the question open', async () => {
  const {api, storage} = await render(ready, null);
  await act(async () => button('첫 문제 시작')?.props.onPress());
  expect(storage.write).toHaveBeenCalledExactlyOnceWith({date, position: 1});
  expect(storage.write).toHaveBeenCalledBefore(api.open);
  const timer = tree?.root.findByProps({accessibilityRole: 'timer'});
  expect(timer?.props.accessibilityValue).toMatchObject({max: 12, now: 12});
  await act(async () => {lifecycle.change('inactive'); lifecycle.change('active');});
  expect(api.finish).not.toHaveBeenCalled();
  await act(async () => {lifecycle.change('background'); lifecycle.change('active');});
  expect(api.finish).toHaveBeenCalledExactlyOnceWith({date, position: 1}, {skip: true});
  expect(button('다음 문제 시작')).toBeDefined();
});

it('opens the rules once and starts the timer only after confirming', async () => {
  const {api} = await render({...ready, difficulty: null}, null);
  const notice = () => JSON.stringify(tree?.toJSON());
  expect(notice()).not.toContain('0점 처리 기준');
  await act(async () => button('퀴즈 10문제 시작')?.props.onPress());
  expect(notice()).toContain('0점 처리 기준');
  expect(api.start).not.toHaveBeenCalled();
  expect(api.open).not.toHaveBeenCalled();
  await act(async () => button('퀴즈 시작 취소')?.props.onPress());
  expect(notice()).not.toContain('0점 처리 기준');
  expect(api.start).not.toHaveBeenCalled();
  await act(async () => button('퀴즈 10문제 시작')?.props.onPress());
  await act(async () => button('안내 확인하고 퀴즈 시작')?.props.onPress());
  expect(api.start).toHaveBeenCalledExactlyOnceWith('EASY');
  expect(api.open).toHaveBeenCalledExactlyOnceWith({date, position: 1});
  expect(notice()).not.toContain('0점 처리 기준');
  await act(async () => tree?.unmount());
  await render(skipped, null);
  expect(button('다음 문제 시작')).toBeDefined();
  expect(notice()).not.toContain('0점 처리 기준');
});

it('shows the completion scene alongside the score', async () => {
  await render({...skipped, next: null}, null);
  const labels = tree?.root.findAllByType('Text' as ElementType).map(node => node.children.join(''));
  expect(labels).toContain('퀴즈 완료');
  expect(labels).toContain('1 / 10 · 0P 획득');
});
