import {apiRequest} from '../api/client';

export const QUIZ_LEVELS = {
  EASY: {label: '하 · OX', seconds: 12, points: 50},
  MEDIUM: {label: '중 · 4지선다', seconds: 20, points: 100},
  HARD: {label: '상 · 서술형', seconds: 45, points: 200},
} as const;

export type QuizLevel = keyof typeof QUIZ_LEVELS;
export type QuizReview = {
  position: number;
  outcome: 'CORRECT' | 'INCORRECT' | 'SKIPPED' | 'EXPIRED';
  excerpt: string;
  explanation: string;
  reference: string;
  sourceText: string;
};
export type QuizState = {
  date: string;
  difficulty: QuizLevel | null;
  next: number | null;
  active: boolean;
  points: number;
  reviews: QuizReview[];
};
export type QuizQuestion = {
  format: 'OX' | 'MULTIPLE_CHOICE' | 'WRITTEN';
  prompt: string;
  excerpt: string;
  choices: string[] | null;
  serverNow: string;
  deadline: string;
};
export type QuizPointer = {date: string; position: number};
export type QuizSubmission = {ox?: boolean; option?: number; parts?: string[]; skip?: boolean; expired?: boolean};

export function createBibleQuizApi(getToken: () => Promise<string | null | undefined>) {
  const path = '/api/v1/points/me/bible-quiz';
  async function request<T>(suffix: string, body?: unknown) {
    const accessToken = await getToken();
    if (!accessToken) throw new Error('로그인이 필요해요.');
    return apiRequest<T>(path + suffix, {
      accessToken, method: body === undefined ? 'GET' : 'POST', body,
      responseParser: value => value as T,
    });
  }
  const questionPath = ({date, position}: QuizPointer) => `/${date}/${position}`;
  return {
    status: () => request<QuizState>(''),
    start: (difficulty: QuizLevel) => request<QuizState>('', {difficulty}),
    open: (pointer: QuizPointer) => request<QuizQuestion>(questionPath(pointer) + '/open', {}),
    finish: (pointer: QuizPointer, submission: QuizSubmission) =>
      request<QuizState>(questionPath(pointer) + '/finish', submission),
  };
}

export function quizProgressStorage(userId: number) {
  const key = `faithlog.quiz.in-progress.${userId}`;
  return {
    async read(): Promise<QuizPointer | null> {
      const storage = await import('expo-secure-store');
      const saved = await storage.getItemAsync(key);
      return saved ? JSON.parse(saved) as QuizPointer : null;
    },
    async write(pointer: QuizPointer) {
      const storage = await import('expo-secure-store');
      await storage.setItemAsync(key, JSON.stringify(pointer), {keychainAccessible: storage.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    },
    async clear() {
      const storage = await import('expo-secure-store');
      await storage.deleteItemAsync(key);
    },
  };
}
