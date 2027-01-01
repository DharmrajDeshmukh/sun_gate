import type {
  AnalyticsPayload,
  AttemptPayload,
  LeaderboardEntry,
  MemberProfile,
  PaperScheduleOptions,
  PaperSummary,
  QuestionStatus,
  ReviewPayload,
  SubmissionReason,
  ValidationReport,
  ViolationLog,
} from '../types';
import { isSharedMode } from './supabaseClient';
import { supabaseService } from './supabaseService';
import { SAMPLE_PAPER_RAW } from './samplePaperTemplate';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  getServerTime: (): Promise<{ now: string; ms: number }> =>
    isSharedMode ? supabaseService.getServerTime() : request('/api/server-time'),

  getMembers: (): Promise<MemberProfile[]> =>
    isSharedMode ? supabaseService.getMembers() : request('/api/members'),

  getPapers: (): Promise<PaperSummary[]> =>
    isSharedMode ? supabaseService.getPapers() : request<PaperSummary[]>('/api/papers'),

  getSampleTemplate: (): Promise<{ raw: string }> =>
    isSharedMode
      ? Promise.resolve({ raw: SAMPLE_PAPER_RAW })
      : request<{ raw: string }>('/api/sample-template'),

  validatePaper: (rawText: string): Promise<ValidationReport> =>
    isSharedMode
      ? supabaseService.validatePaper(rawText)
      : request<ValidationReport>('/api/papers/validate', {
          method: 'POST',
          body: JSON.stringify({ rawText }),
        }),

  importPaper: (rawText: string, options: PaperScheduleOptions = {}) =>
    isSharedMode
      ? supabaseService.importPaper(rawText, options)
      : request<{
          paperId: number;
          examId: string;
          totalQuestions: number;
          totalMarks: number;
          warnings: any[];
          duplicates: any[];
          syncStatus?: 'synced' | 'pending' | 'error';
          syncError?: string | null;
        }>('/api/papers/import', {
          method: 'POST',
          body: JSON.stringify({ rawText, ...options }),
        }),

  retrySync: () =>
    isSharedMode ? supabaseService.retrySync() : Promise.resolve(),

  updatePaper: (id: number, updates: PaperScheduleOptions & { sundayDate?: string; syllabus?: string }) =>
    isSharedMode
      ? supabaseService.updatePaper(id, updates)
      : request<{ updated: boolean }>(`/api/papers/${id}`, {
          method: 'PUT',
          body: JSON.stringify(updates),
        }),

  deletePaper: (id: number) =>
    isSharedMode
      ? supabaseService.deletePaper(id)
      : request<{ deleted: boolean }>(`/api/papers/${id}`, { method: 'DELETE' }),

  getLeaderboard: (paperId: number): Promise<LeaderboardEntry[]> =>
    isSharedMode
      ? supabaseService.getLeaderboard(paperId)
      : request<LeaderboardEntry[]>(`/api/papers/${paperId}/leaderboard`),

  getLeaderboardWithMeta: async (
    paperId: number,
  ): Promise<{ entries: LeaderboardEntry[]; cached: boolean; updatedAt: number | null }> => {
    if (isSharedMode) return supabaseService.getLeaderboardWithMeta(paperId);
    const entries = await request<LeaderboardEntry[]>(`/api/papers/${paperId}/leaderboard`);
    return { entries, cached: false, updatedAt: Date.now() };
  },

  startAttempt: (params: {
    paperId: number;
    shuffleOptions?: boolean;
    shuffleQuestions?: boolean;
    seed?: number | null;
    strictMode?: boolean;
    isTimed?: boolean;
  }) =>
    isSharedMode
      ? supabaseService.startAttempt(params)
      : request<{
          attemptId: number;
          examId: string;
          shuffleSeed: number;
          shuffleOptions: boolean;
        }>('/api/attempts/start', {
          method: 'POST',
          body: JSON.stringify(params),
        }),

  getAttempt: (attemptId: number): Promise<AttemptPayload> =>
    isSharedMode ? supabaseService.getAttempt(attemptId) : request<AttemptPayload>(`/api/attempts/${attemptId}`),

  saveProgress: (
    attemptId: number,
    payload: {
      remainingSeconds?: number;
      elapsedSeconds?: number;
      currentQuestionIndex?: number;
      violationCount?: number;
      violationLogs?: ViolationLog[];
      responses?: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
    },
  ) =>
    isSharedMode
      ? supabaseService.saveProgress(attemptId, payload)
      : request<{ saved: boolean }>(`/api/attempts/${attemptId}/progress`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),

  submitAttempt: (
    attemptId: number,
    payload: {
      remainingSeconds?: number;
      elapsedSeconds?: number;
      submissionReason?: SubmissionReason;
      violationCount?: number;
      violationLogs?: ViolationLog[];
      responses?: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
    },
  ) =>
    isSharedMode
      ? supabaseService.submitAttempt(attemptId, payload)
      : request<{ attemptId: number; summary: any }>(`/api/attempts/${attemptId}/submit`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  getReview: (attemptId: number): Promise<ReviewPayload> =>
    isSharedMode ? supabaseService.getReview(attemptId) : request<ReviewPayload>(`/api/attempts/${attemptId}/review`),

  deleteAttempt: (attemptId: number) =>
    isSharedMode
      ? supabaseService.deleteAttempt(attemptId)
      : request<{ deleted: boolean }>(`/api/attempts/${attemptId}`, { method: 'DELETE' }),

  getAnalytics: (): Promise<AnalyticsPayload> =>
    isSharedMode ? supabaseService.getAnalytics() : request<AnalyticsPayload>('/api/analytics'),

  subscribeToPapers: (onChange: () => void): (() => void) => {
    if (isSharedMode) {
      return supabaseService.subscribeToPapers(onChange);
    }
    const poll = window.setInterval(onChange, 15000);
    return () => window.clearInterval(poll);
  },
};
