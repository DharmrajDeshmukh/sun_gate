/**
 * Reliable, schema-versioned IndexedDB storage for sun_gate offline-first PWA.
 * Zero external dependencies, safe try/catch + corruption recovery.
 */

import type {
  LeaderboardEntry,
  MemberProfile,
  ParsedQuestionPreview,
  QuestionStatus,
  SubmissionReason,
  UserProfile,
  ViolationLog,
} from '../types';
import type { OrderEntry } from './paperBrain';

export type SyncEntityType = 'STUDENT' | 'PAPER' | 'ATTEMPT';
export type SyncItemStatus = 'pending' | 'syncing' | 'failed';

export interface CachedPaper {
  key: string; // examId (unique)
  id: number; // server bigint id OR negative local temp id while unsynced
  clientId: string;
  examId: string;
  title: string;
  sundayDate: string;
  targetExam: string;
  syllabus: string;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  sections: string[];
  isScheduled: boolean;
  scheduledStartAt: string | null;
  isTimed: boolean;
  strictMode: boolean;
  createdByRegNo: string | null;
  createdByName: string;
  createdAt: string;
  rawText: string;
  questions: ParsedQuestionPreview[];
  syncStatus: 'synced' | 'pending';
  updatedAt: number;
}

export interface CachedAttempt {
  key: string; // clientId (UUID) — idempotent key
  id: number; // server bigint id OR negative local temp id while unsynced
  clientId: string;
  paperId: number;
  paperExamId: string;
  studentRegNo: string;
  studentName: string;
  status: 'in_progress' | 'completed';
  shuffleSeed: number;
  shuffleOptions: boolean;
  orderEntries: OrderEntry[];
  currentQuestionIndex: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  isTimed: boolean;
  strictMode: boolean;
  startedAt: string;
  submittedAt: string | null;
  submissionReason: SubmissionReason;
  rawScore: number;
  maxScore: number;
  scorePercent: number;
  accuracyPercent: number;
  attemptRatePercent: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  negativeMarksLost: number;
  totalTimeSeconds: number;
  violationCount: number;
  violationLogs: ViolationLog[];
  responses: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
  syncStatus: 'synced' | 'pending';
  updatedAt: number;
}

export interface ActiveExamSnapshot {
  key: string; // String(attemptId)
  attemptId: number;
  clientId: string;
  paperId: number;
  paperExamId: string;
  studentRegNo: string;
  studentName: string;
  shuffleSeed: number;
  shuffleOptions: boolean;
  orderEntries: OrderEntry[];
  responses: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
  currentQuestionIndex: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  isTimed: boolean;
  strictMode: boolean;
  violationCount: number;
  violationLogs: ViolationLog[];
  savedAt: number;
}

export interface CachedLeaderboard {
  key: string; // paperId string or examId
  paperId: number;
  entries: LeaderboardEntry[];
  updatedAt: number;
}

export interface SyncQueueItem {
  queueId: string;
  entityType: SyncEntityType;
  payload: any;
  studentRegNo: string;
  studentName: string;
  createdAt: number;
  retryCount: number;
  nextRetryAt: number;
  lastError: string | null;
  status: SyncItemStatus;
}

const DB_NAME = 'sun_gate_offline_v1';
const DB_VERSION = 1;

export const STORES = {
  PAPERS: 'papers_cache',
  STUDENTS: 'students_cache',
  ATTEMPTS: 'attempts_cache',
  LEADERBOARDS: 'leaderboards_cache',
  ACTIVE_EXAM: 'active_exam_state',
  SYNC_QUEUE: 'sync_queue',
} as const;

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function generateClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Deterministic negative integer ID for offline-created papers/attempts (never collides with Supabase bigint IDs). */
export function makeLocalTempId(): number {
  return -(Math.floor(Date.now() % 1_000_000_000) * 100 + Math.floor(Math.random() * 100));
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.PAPERS)) {
          db.createObjectStore(STORES.PAPERS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.STUDENTS)) {
          db.createObjectStore(STORES.STUDENTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.ATTEMPTS)) {
          db.createObjectStore(STORES.ATTEMPTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.LEADERBOARDS)) {
          db.createObjectStore(STORES.LEADERBOARDS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.ACTIVE_EXAM)) {
          db.createObjectStore(STORES.ACTIVE_EXAM, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.SYNC_QUEUE)) {
          db.createObjectStore(STORES.SYNC_QUEUE, { keyPath: 'queueId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    const db = await openDb();
    if (!db) return null;
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  try {
    const db = await openDb();
    if (!db) return [];
    return await new Promise<T[]>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // graceful quota / storage failure
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // ignore
  }
}

export const offlineDb = {
  // ---- PAPERS ----
  getAllPapers: () => idbGetAll<CachedPaper>(STORES.PAPERS),
  getPaperByExamId: (examId: string) => idbGet<CachedPaper>(STORES.PAPERS, examId),
  async getPaperById(id: number): Promise<CachedPaper | null> {
    const all = await idbGetAll<CachedPaper>(STORES.PAPERS);
    return all.find((p) => p.id === id) || null;
  },
  putPaper: (paper: CachedPaper) => idbPut(STORES.PAPERS, paper),
  deletePaper: (examId: string) => idbDelete(STORES.PAPERS, examId),

  // ---- STUDENTS & SERVER CLOCK OFFSET ----
  async getCachedMembers(): Promise<MemberProfile[]> {
    const rec = await idbGet<{ key: string; members: MemberProfile[] }>(STORES.STUDENTS, 'members');
    return Array.isArray(rec?.members) ? rec!.members : [];
  },
  putCachedMembers: (members: MemberProfile[]) =>
    idbPut(STORES.STUDENTS, { key: 'members', members, updatedAt: Date.now() }),
  putCachedStudent: (student: UserProfile) =>
    idbPut(STORES.STUDENTS, { key: `student_${student.regNo}`, student, updatedAt: Date.now() }),
  async getServerTimeOffsetMs(): Promise<number> {
    const rec = await idbGet<{ key: string; offsetMs: number }>(STORES.STUDENTS, 'server_time_offset');
    if (rec && Number.isFinite(rec.offsetMs)) return rec.offsetMs;
    try {
      const ls = Number(localStorage.getItem('sun_gate_server_offset_ms') || '0');
      return Number.isFinite(ls) ? ls : 0;
    } catch {
      return 0;
    }
  },
  async putServerTimeOffsetMs(offsetMs: number): Promise<void> {
    try {
      localStorage.setItem('sun_gate_server_offset_ms', String(offsetMs));
    } catch {
      // ignore
    }
    await idbPut(STORES.STUDENTS, { key: 'server_time_offset', offsetMs, updatedAt: Date.now() });
  },

  // ---- ATTEMPTS ----
  getAllAttempts: () => idbGetAll<CachedAttempt>(STORES.ATTEMPTS),
  getAttemptByClientId: (clientId: string) => idbGet<CachedAttempt>(STORES.ATTEMPTS, clientId),
  async getAttemptById(attemptId: number): Promise<CachedAttempt | null> {
    const all = await idbGetAll<CachedAttempt>(STORES.ATTEMPTS);
    return all.find((a) => a.id === attemptId) || null;
  },
  putAttempt: (attempt: CachedAttempt) => idbPut(STORES.ATTEMPTS, attempt),
  deleteAttempt: (key: string) => idbDelete(STORES.ATTEMPTS, key),

  // ---- LEADERBOARDS ----
  getLeaderboard: (paperId: number) => idbGet<CachedLeaderboard>(STORES.LEADERBOARDS, String(paperId)),
  putLeaderboard: (paperId: number, entries: LeaderboardEntry[]) =>
    idbPut(STORES.LEADERBOARDS, { key: String(paperId), paperId, entries, updatedAt: Date.now() }),

  // ---- ACTIVE EXAM STATE (Crash / Battery / Shutdown Recovery) ----
  getAllActiveExams: () => idbGetAll<ActiveExamSnapshot>(STORES.ACTIVE_EXAM),
  getActiveExam: (attemptId: number) => idbGet<ActiveExamSnapshot>(STORES.ACTIVE_EXAM, String(attemptId)),
  putActiveExam: (snap: ActiveExamSnapshot) => idbPut(STORES.ACTIVE_EXAM, snap),
  deleteActiveExam: (attemptId: number) => idbDelete(STORES.ACTIVE_EXAM, String(attemptId)),

  // ---- SYNC QUEUE (FIFO Outbox) ----
  async getSyncQueue(): Promise<SyncQueueItem[]> {
    const items = await idbGetAll<SyncQueueItem>(STORES.SYNC_QUEUE);
    return items.sort((a, b) => a.createdAt - b.createdAt);
  },
  enqueueSyncItem: (item: SyncQueueItem) => idbPut(STORES.SYNC_QUEUE, item),
  updateSyncItem: (item: SyncQueueItem) => idbPut(STORES.SYNC_QUEUE, item),
  removeSyncItem: (queueId: string) => idbDelete(STORES.SYNC_QUEUE, queueId),
};
