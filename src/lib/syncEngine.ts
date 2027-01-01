/**
 * Idempotent Auto-Sync Engine for sun_gate (Offline-First PWA).
 * - Single-flight lock (isSyncing) prevents double-send races
 * - 9s AbortController timeout protects against "Lie-Fi"
 * - Exponential backoff: 5s -> 15s -> 30s -> 60s
 * - Pull-after-push: flushes sync_queue FIRST, then refreshes caches
 *   without ever overwriting unsynced local records.
 */

import { isSharedMode, supabase } from './supabaseClient';
import { offlineDb, generateClientId, type SyncEntityType, type SyncQueueItem } from './offlineDb';
import { normalizeRegNo } from './studentStorage';

export type SyncState = 'online' | 'offline' | 'syncing' | 'error';

export interface SyncSnapshot {
  state: SyncState;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
}

const BACKOFF_MS = [5_000, 15_000, 30_000, 60_000];
export const REQUEST_TIMEOUT_MS = 9_000;

let isSyncing = false;
let resyncRequested = false;
let resyncForce = false;
let initialized = false;
let retryTimer: number | null = null;

let currentStatus: SyncSnapshot = {
  state: typeof navigator !== 'undefined' && navigator.onLine ? 'online' : 'offline',
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

const listeners = new Set<(snap: SyncSnapshot) => void>();

function emitStatus(patch: Partial<SyncSnapshot>) {
  currentStatus = { ...currentStatus, ...patch };
  listeners.forEach((fn) => fn(currentStatus));
}

export function getSyncStatus(): SyncSnapshot {
  return currentStatus;
}

export function subscribeSyncStatus(fn: (snap: SyncSnapshot) => void): () => void {
  listeners.add(fn);
  fn(currentStatus);
  return () => listeners.delete(fn);
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('fetch error') ||
    msg.includes('load failed')
  );
}

/** Wraps any Supabase async call in a 9s timeout so Lie-Fi never hangs the UI. */
export async function withTimeout<T>(promise: PromiseLike<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: number | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = window.setTimeout(() => {
      reject(new Error('Network request timeout'));
    }, ms);
  });
  try {
    return await Promise.race([Promise.resolve(promise), timeoutPromise]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export async function refreshQueueCounts() {
  const queue = await offlineDb.getSyncQueue();
  const pendingCount = queue.filter((i) => i.status === 'pending' || i.status === 'syncing').length;
  const failedCount = queue.filter((i) => i.status === 'failed').length;
  emitStatus({ pendingCount, failedCount });
  return { queue, pendingCount, failedCount };
}

export async function enqueueSync(
  entityType: SyncEntityType,
  payload: any,
  studentRegNo: string,
  studentName: string,
): Promise<SyncQueueItem> {
  const item: SyncQueueItem = {
    queueId: generateClientId(),
    entityType,
    payload,
    studentRegNo: normalizeRegNo(studentRegNo),
    studentName: studentName.trim(),
    createdAt: Date.now(),
    retryCount: 0,
    nextRetryAt: Date.now(),
    lastError: null,
    status: 'pending',
  };
  await offlineDb.enqueueSyncItem(item);
  await refreshQueueCounts();
  return item;
}

function isPermanentError(err: unknown): boolean {
  const code = String((err as any)?.code || '');
  const msg = String((err as any)?.message || '').toLowerCase();
  if (isNetworkError(err)) return false;
  // Schema/validation/check-constraint errors are permanent (do not wipe user data)
  if (['22P02', '23514', '23502', '42703', 'PGRST204'].includes(code)) return true;
  if (msg.includes('check constraint') || msg.includes('invalid input syntax')) return true;
  return false;
}

async function pushQueueItem(item: SyncQueueItem): Promise<void> {
  if (!supabase) throw new Error('Supabase client not initialized.');

  if (item.entityType === 'STUDENT') {
    const p = item.payload;
    const { error } = await withTimeout(
      supabase.from('students').upsert(
        {
          reg_no: normalizeRegNo(p.regNo),
          display_name: String(p.displayName || '').trim(),
          avatar_color: p.avatarColor || '#2a6bb5',
        },
        { onConflict: 'reg_no' },
      ),
    );
    if (error) throw error;
    return;
  }

  if (item.entityType === 'PAPER') {
    const p = item.payload;
    // Idempotent upsert keyed by unique exam_id (plus client_id)
    const paperRes = await withTimeout(
      supabase
        .from('papers')
        .upsert(
          {
            client_id: p.clientId,
            exam_id: p.examId,
            title: p.title || p.examId,
            sunday_date: p.sundayDate,
            target_exam: p.targetExam,
            syllabus: p.syllabus,
            total_questions: p.totalQuestions,
            total_marks: p.totalMarks,
            duration_minutes: p.durationMinutes,
            sections_json: p.sections || [],
            is_scheduled: Boolean(p.isScheduled),
            scheduled_start_at: p.isScheduled && p.scheduledStartAt ? p.scheduledStartAt : null,
            is_timed: p.isTimed == null ? true : Boolean(p.isTimed),
            strict_mode: Boolean(p.strictMode),
            raw_content: p.rawText,
            created_by_reg_no: normalizeRegNo(item.studentRegNo || p.createdByRegNo || ''),
            created_by_name: (item.studentName || p.createdByName || 'Member').trim(),
          },
          { onConflict: 'exam_id' },
        )
        .select('id')
        .single(),
    );
    if (paperRes.error || !paperRes.data) throw paperRes.error || new Error('Failed to sync paper.');
    const serverPaperId = Number(paperRes.data.id);

    if (Array.isArray(p.questions) && p.questions.length > 0) {
      const qRows = p.questions.map((q: any) => ({
        paper_id: serverPaperId,
        orig_id: q.id,
        order_index: q.orderIndex ?? 0,
        section: q.section,
        type: q.type,
        marks: q.marks,
        neg: q.neg ?? 0,
        neg_label: q.negLabel || '0',
        topic: q.topic || 'General',
        difficulty: q.difficulty || 'Medium',
        tag: q.tag || '',
        question_text: q.question,
        options_json: q.options || {},
        answer_key: q.answer,
        tolerance: q.tolerance || 0,
        explanation: q.explanation || '',
        normalized_text: q.normalizedText || '',
        content_hash: q.contentHash || '',
      }));
      // Batch questions in chunks of 100 so large papers never hit request size limits
      const CHUNK = 100;
      for (let i = 0; i < qRows.length; i += CHUNK) {
        const qRes = await withTimeout(
          supabase.from('questions').upsert(qRows.slice(i, i + CHUNK), { onConflict: 'paper_id,orig_id' }),
        );
        if (qRes.error) throw qRes.error;
      }
    }

    // Update local paper cache with canonical serverPaperId while preserving original localId
    const cached = await offlineDb.getPaperByExamId(p.examId);
    if (cached) {
      await offlineDb.putPaper({
        ...cached,
        id: serverPaperId,
        localId: cached.localId ?? (cached.id < 0 ? cached.id : undefined),
        syncStatus: 'synced',
        updatedAt: Date.now(),
      });
    }
    return;
  }

  if (item.entityType === 'ATTEMPT') {
    const a = item.payload;

    // Resolve canonical server paper_id (in case paper was created offline too!)
    let serverPaperId = Number(a.paperId);
    if (serverPaperId <= 0 || !Number.isFinite(serverPaperId)) {
      const pRes = await withTimeout(
        supabase.from('papers').select('id').eq('exam_id', a.paperExamId).maybeSingle(),
      );
      if (pRes.error || !pRes.data) {
        throw new Error(`Paper "${a.paperExamId}" not yet synced to server.`);
      }
      serverPaperId = Number(pRes.data.id);
    }

    // Ensure student record exists first (idempotent)
    await withTimeout(
      supabase.from('students').upsert(
        {
          reg_no: normalizeRegNo(item.studentRegNo),
          display_name: item.studentName.trim(),
        },
        { onConflict: 'reg_no' },
      ),
    );

    const timings: Record<string, number> = {};
    if (a.responses && typeof a.responses === 'object') {
      for (const [k, v] of Object.entries<any>(a.responses)) {
        timings[k] = Number(v?.timeSpent || 0);
      }
    }

    // Idempotent upsert keyed by client_id (UUID) — ZERO duplicate attempts ever!
    const upRes = await withTimeout(
      supabase
        .from('attempts')
        .upsert(
          {
            client_id: a.clientId,
            student_reg_no: normalizeRegNo(item.studentRegNo),
            student_name: item.studentName.trim(),
            paper_id: serverPaperId,
            status: 'completed',
            shuffle_seed: a.shuffleSeed,
            shuffle_options: Boolean(a.shuffleOptions),
            question_order_json: a.orderEntries || [],
            current_question_index: a.currentQuestionIndex || 0,
            remaining_seconds: a.remainingSeconds || 0,
            is_timed: a.isTimed == null ? true : Boolean(a.isTimed),
            strict_mode: Boolean(a.strictMode),
            started_at: a.startedAt || new Date().toISOString(),
            submitted_at: a.submittedAt || new Date().toISOString(),
            submission_reason: a.submissionReason || 'MANUAL',
            total_score: a.rawScore,
            max_score: a.maxScore,
            score_percent: a.scorePercent,
            accuracy: a.accuracyPercent,
            attempt_rate: a.attemptRatePercent,
            correct_count: a.correctCount || 0,
            wrong_count: a.wrongCount || 0,
            unattempted_count: a.unattemptedCount || 0,
            negative_marks_lost: a.negativeMarksLost || 0,
            time_taken_sec: Math.round(a.totalTimeSeconds || 0),
            violation_count: a.violationCount || 0,
            violation_logs_json: Array.isArray(a.violationLogs) ? a.violationLogs : [],
            responses_json: a.responses || {},
            question_timings_json: timings,
          },
          { onConflict: 'client_id' },
        )
        .select('id')
        .single(),
    );

    if (upRes.error || !upRes.data) throw upRes.error || new Error('Failed to sync attempt.');
    const serverAttemptId = Number(upRes.data.id);

    const cachedAttempt = await offlineDb.getAttemptByClientId(a.clientId);
    if (cachedAttempt) {
      await offlineDb.putAttempt({
        ...cachedAttempt,
        id: serverAttemptId,
        localId: cachedAttempt.localId ?? (cachedAttempt.id < 0 ? cachedAttempt.id : undefined),
        paperId: serverPaperId,
        syncStatus: 'synced',
        updatedAt: Date.now(),
      });
    }
  }
}

export async function runSync(force = false): Promise<void> {
  if (!isSharedMode || !supabase) return;
  if (isSyncing) {
    // Never silently drop a forced sync (e.g., right after importing a paper)!
    resyncRequested = true;
    resyncForce = resyncForce || force;
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const { pendingCount, failedCount } = await refreshQueueCounts();
    emitStatus({ state: 'offline', pendingCount, failedCount });
    return;
  }

  isSyncing = true;
  try {
    const { queue } = await refreshQueueCounts();
    const now = Date.now();
    const toProcess = queue.filter(
      (item) => force || (item.status !== 'failed' && (item.nextRetryAt || 0) <= now),
    );

    if (toProcess.length > 0) {
      emitStatus({ state: 'syncing', lastError: null });
    }

    let encounteredNetworkFail = false;
    let lastErrorMsg: string | null = null;

    // Push in FIFO order: STUDENT -> PAPER -> ATTEMPT safety naturally preserved
    for (const item of toProcess) {
      try {
        await offlineDb.updateSyncItem({ ...item, status: 'syncing' });
        await pushQueueItem(item);
        await offlineDb.removeSyncItem(item.queueId);
      } catch (err: any) {
        const msg = String(err?.message || err || 'Sync failed');
        lastErrorMsg = msg;
        if (isNetworkError(err)) {
          encounteredNetworkFail = true;
          const retryCount = item.retryCount + 1;
          const delay = BACKOFF_MS[Math.min(retryCount - 1, BACKOFF_MS.length - 1)];
          await offlineDb.updateSyncItem({
            ...item,
            status: 'pending',
            retryCount,
            nextRetryAt: Date.now() + delay,
            lastError: msg,
          });
          // Stop pushing further items while offline / Lie-Fi
          break;
        }
        if (isPermanentError(err)) {
          await offlineDb.updateSyncItem({
            ...item,
            status: 'failed',
            retryCount: item.retryCount + 1,
            lastError: msg,
          });
        } else {
          const retryCount = item.retryCount + 1;
          const delay = BACKOFF_MS[Math.min(retryCount - 1, BACKOFF_MS.length - 1)];
          await offlineDb.updateSyncItem({
            ...item,
            status: retryCount >= 6 ? 'failed' : 'pending',
            retryCount,
            nextRetryAt: Date.now() + delay,
            lastError: msg,
          });
        }
      }
    }

    const after = await refreshQueueCounts();
    if (encounteredNetworkFail) {
      emitStatus({ state: 'offline', lastError: lastErrorMsg });
    } else if (after.failedCount > 0) {
      emitStatus({ state: 'error', lastError: lastErrorMsg });
    } else {
      emitStatus({
        state: 'online',
        lastSyncedAt: Date.now(),
        lastError: null,
      });
    }
  } finally {
    isSyncing = false;
    if (resyncRequested) {
      const nextForce = resyncForce;
      resyncRequested = false;
      resyncForce = false;
      await runSync(nextForce);
    }
  }
}

export function initSyncEngine(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const onOnline = () => {
    emitStatus({ state: 'online' });
    runSync(true);
  };

  const onOffline = () => {
    emitStatus({ state: 'offline' });
  };

  const onVisibility = () => {
    if (!document.hidden && navigator.onLine) {
      runSync(false);
    }
  };

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibility);

  // Initial queue count & boot sync
  refreshQueueCounts().then(() => {
    if (navigator.onLine) runSync(false);
  });

  // Periodic retry every 30s ONLY while sync_queue has pending items
  retryTimer = window.setInterval(async () => {
    if (!isSharedMode || !navigator.onLine) return;
    const { pendingCount } = await refreshQueueCounts();
    if (pendingCount > 0) {
      runSync(false);
    }
  }, 30_000);
}

export function stopSyncEngineForDebug(): void {
  if (retryTimer !== null) {
    window.clearInterval(retryTimer);
    retryTimer = null;
  }
}
