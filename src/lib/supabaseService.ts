import { supabase } from './supabaseClient';
import { getStoredStudent, normalizeRegNo } from './studentStorage';
import {
  generateClientId,
  makeLocalTempId,
  offlineDb,
  type CachedAttempt,
  type CachedPaper,
} from './offlineDb';
import { enqueueSync, isNetworkError, runSync, withTimeout } from './syncEngine';
import {
  buildAttemptOrderClient,
  detectDuplicatesClient,
  evaluateAttemptClient,
  normalizeText,
  parseSunGatePaperClient,
  remapOrigToDisplay,
  sha256Hex,
  type OrderEntry,
} from './paperBrain';
import type {
  AnalyticsPayload,
  AttemptPayload,
  LeaderboardEntry,
  MemberProfile,
  PaperScheduleOptions,
  PaperSummary,
  ParsedQuestionPreview,
  QuestionStatus,
  QuestionType,
  ReviewPayload,
  SubmissionReason,
  UserProfile,
  ValidationReport,
  ViolationLog,
} from '../types';

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured. Check your environment variables.');
  return supabase;
}

function hydrateSbQuestion(r: any): ParsedQuestionPreview {
  const opts = typeof r.options_json === 'string' ? JSON.parse(r.options_json || '{}') : (r.options_json || {});
  return {
    id: r.orig_id,
    orderIndex: r.order_index ?? 0,
    section: r.section,
    type: r.type as QuestionType,
    marks: Number(r.marks),
    neg: Number(r.neg || 0),
    negLabel: r.neg_label || (r.type === 'MCQ' ? `-${Number(r.marks) === 2 ? '2/3' : '1/3'}` : '0'),
    topic: r.topic || 'General',
    difficulty: r.difficulty || 'Medium',
    tag: r.tag || '',
    question: r.question_text,
    options: opts,
    answer: r.answer_key,
    tolerance: Number(r.tolerance || 0),
    explanation: r.explanation || '',
  };
}

function buildAnalyticsFromAttempts(
  attempts: CachedAttempt[],
  papersByExamId: Map<string, CachedPaper>,
  papersById: Map<number, CachedPaper>,
): AnalyticsPayload {
  const completed = attempts
    .filter((a) => a.status === 'completed')
    .sort((a, b) => Date.parse(a.submittedAt || '') - Date.parse(b.submittedAt || ''));

  let bestScorePercent = 0, bestScoreRaw = 0, bestScoreMax = 0, bestExamId: string | null = null;
  let totalCorrect = 0, totalWrong = 0, totalUnattempted = 0, totalNegLost = 0, totalTimeSec = 0, totalQAll = 0;

  const topicAgg = new Map<string, any>();
  const typeAgg = new Map<string, any>(
    ['MCQ', 'MSQ', 'NAT'].map((t) => [
      t,
      { type: t, total: 0, attempted: 0, correct: 0, wrong: 0, marksEarned: 0, marksPossible: 0, timeTotal: 0 },
    ]),
  );
  const scatter: AnalyticsPayload['speedAccuracyPoints'] = [];

  const history = completed.map((a, idx) => {
    const p = papersByExamId.get(a.paperExamId) || papersById.get(a.paperId);
    const qs = p?.questions || [];
    const totalQ = p?.totalQuestions || a.orderEntries.length || 0;

    totalCorrect += a.correctCount || 0;
    totalWrong += a.wrongCount || 0;
    totalUnattempted += a.unattemptedCount || 0;
    totalNegLost += Number(a.negativeMarksLost || 0);
    totalTimeSec += a.totalTimeSeconds || 0;
    totalQAll += totalQ;

    if ((a.scorePercent ?? -999) >= bestScorePercent || idx === 0) {
      bestScorePercent = Number(a.scorePercent ?? 0);
      bestScoreRaw = Number(a.rawScore ?? 0);
      bestScoreMax = Number(a.maxScore ?? 0);
      bestExamId = p?.examId || a.paperExamId || null;
    }

    if (qs.length > 0 && a.orderEntries.length > 0) {
      const evaluated = evaluateAttemptClient(qs, a.orderEntries, a.responses || {});
      const qMap = new Map(qs.map((q) => [q.id, q]));
      for (const pq of evaluated.perQuestion) {
        const q = qMap.get(pq.originalQuestionId);
        if (!q) continue;
        const tp = topicAgg.get(q.topic) || {
          topic: q.topic, total: 0, attempted: 0, correct: 0, wrong: 0, marksEarned: 0, marksPossible: 0, timeTotal: 0,
        };
        const ty = typeAgg.get(q.type);
        tp.total++; tp.marksPossible += q.marks; tp.timeTotal += pq.timeSpent;
        if (ty) { ty.total++; ty.marksPossible += q.marks; ty.timeTotal += pq.timeSpent; }
        if (pq.result !== 'unattempted') {
          tp.attempted++; tp.marksEarned += pq.marksAwarded;
          if (ty) { ty.attempted++; ty.marksEarned += pq.marksAwarded; }
          if (pq.result === 'correct') { tp.correct++; if (ty) ty.correct++; }
          else { tp.wrong++; if (ty) ty.wrong++; }
          scatter.push({
            attemptId: a.id,
            examId: p?.examId || a.paperExamId,
            questionId: q.id,
            topic: q.topic,
            type: q.type,
            difficulty: q.difficulty,
            marks: q.marks,
            timeSpent: pq.timeSpent,
            result: pq.result === 'correct' ? 'Correct' : 'Wrong',
            outcomeScore: pq.result === 'correct' ? 1 : 0,
          });
        }
        topicAgg.set(q.topic, tp);
      }
    }

    const sd = String(p?.sundayDate || '');
    const examId = p?.examId || a.paperExamId;
    return {
      attemptId: a.id,
      paperId: p?.id ?? a.paperId,
      examId,
      sundayDate: sd,
      label: `${sd.slice(5)} (${examId.replace(/^SUN_/, '')})`,
      targetExam: p?.targetExam || 'GATE DA',
      syllabus: p?.syllabus || '',
      submittedAt: a.submittedAt || '',
      shuffleSeed: a.shuffleSeed,
      shuffleOptions: a.shuffleOptions,
      submissionReason: a.submissionReason,
      violationCount: a.violationCount,
      syncStatus: a.syncStatus,
      rawScore: a.rawScore,
      maxScore: a.maxScore,
      scorePercent: a.scorePercent,
      accuracyPercent: a.accuracyPercent,
      attemptRatePercent: a.attemptRatePercent,
      correctCount: a.correctCount,
      wrongCount: a.wrongCount,
      unattemptedCount: a.unattemptedCount,
      negativeMarksLost: a.negativeMarksLost,
      totalTimeSeconds: a.totalTimeSeconds,
      totalQuestions: totalQ,
    };
  });

  const totalTests = history.length;
  const avgScorePercent = totalTests > 0 ? history.reduce((acc, h) => acc + h.scorePercent, 0) / totalTests : 0;
  const attemptedAll = totalCorrect + totalWrong;

  let slope = 0, intercept = 0;
  if (totalTests >= 2) {
    const sumX = (totalTests * (totalTests - 1)) / 2;
    const sumY = history.reduce((acc, h) => acc + h.scorePercent, 0);
    const sumXY = history.reduce((acc, h, i) => acc + i * h.scorePercent, 0);
    const sumX2 = history.reduce((acc, _h, i) => acc + i * i, 0);
    const d = totalTests * sumX2 - sumX * sumX;
    if (d !== 0) {
      slope = (totalTests * sumXY - sumX * sumY) / d;
      intercept = (sumY - slope * sumX) / totalTests;
    }
  } else if (totalTests === 1) {
    intercept = history[0].scorePercent;
  }

  return {
    kpis: {
      totalTests,
      avgScorePercent,
      bestScorePercent,
      bestScoreRaw,
      bestScoreMax,
      bestExamId,
      overallAccuracyPercent: attemptedAll > 0 ? (totalCorrect / attemptedAll) * 100 : 0,
      avgTimePerQuestion: totalQAll > 0 ? totalTimeSec / totalQAll : 0,
      totalNegativeMarksLost: totalNegLost,
      totalCorrect,
      totalWrong,
      totalUnattempted,
    },
    growthSeries: history.map((h, i) => ({ ...h, trendScorePercent: Number((intercept + slope * i).toFixed(2)) })),
    topics: [...topicAgg.values()]
      .map((tp) => ({
        ...tp,
        accuracyPercent: tp.attempted > 0 ? (tp.correct / tp.attempted) * 100 : 0,
        avgMarks: tp.total > 0 ? tp.marksEarned / tp.total : 0,
        avgTime: tp.total > 0 ? tp.timeTotal / tp.total : 0,
      }))
      .sort((a, b) => a.accuracyPercent - b.accuracyPercent),
    byType: [...typeAgg.values()].map((ty) => ({
      ...ty,
      accuracyPercent: ty.attempted > 0 ? (ty.correct / ty.attempted) * 100 : 0,
      avgTime: ty.total > 0 ? ty.timeTotal / ty.total : 0,
    })),
    speedAccuracyPoints: scatter,
    history: [...history].reverse(),
  };
}

export const supabaseService = {
  async upsertStudent(student: UserProfile): Promise<void> {
    const regNo = normalizeRegNo(student.regNo);
    await offlineDb.putCachedStudent(student);
    const sb = requireClient();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await enqueueSync('STUDENT', { regNo, displayName: student.displayName, avatarColor: student.avatarColor }, regNo, student.displayName);
      return;
    }

    try {
      const { error } = await withTimeout(
        sb.from('students').upsert(
          {
            reg_no: regNo,
            display_name: student.displayName.trim(),
            avatar_color: student.avatarColor || '#2a6bb5',
          },
          { onConflict: 'reg_no' },
        ),
      );
      if (error) throw error;
    } catch (err) {
      await enqueueSync('STUDENT', { regNo, displayName: student.displayName, avatarColor: student.avatarColor }, regNo, student.displayName);
      if (!isNetworkError(err)) throw err;
    }
  },

  async getServerTime(): Promise<{ now: string; ms: number }> {
    const sb = requireClient();
    const cachedOffset = await offlineDb.getServerTimeOffsetMs();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const ms = Date.now() + cachedOffset;
      return { now: new Date(ms).toISOString(), ms };
    }
    try {
      const { data, error } = await withTimeout(sb.rpc('get_server_time'));
      if (error || !data) throw error || new Error('No server time');
      const serverMs = Date.parse(String(data));
      if (Number.isFinite(serverMs)) {
        await offlineDb.putServerTimeOffsetMs(serverMs - Date.now());
        return { now: String(data), ms: serverMs };
      }
      throw new Error('Invalid server time');
    } catch {
      const ms = Date.now() + cachedOffset;
      return { now: new Date(ms).toISOString(), ms };
    }
  },

  async getMembers(): Promise<MemberProfile[]> {
    const sb = requireClient();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return offlineDb.getCachedMembers();
    }
    try {
      const { data, error } = await withTimeout(
        sb.from('students').select('reg_no, display_name, avatar_color, created_at').order('created_at', { ascending: true }),
      );
      if (error) throw error;
      const mapped = (data || []).map((r: any) => ({
        regNo: normalizeRegNo(r.reg_no),
        displayName: r.display_name || 'Student',
        avatarColor: r.avatar_color || '#2a6bb5',
        createdAt: r.created_at,
      }));
      await offlineDb.putCachedMembers(mapped);
      return mapped;
    } catch {
      return offlineDb.getCachedMembers();
    }
  },

  async getPapers(): Promise<PaperSummary[]> {
    const sb = requireClient();
    const current = getStoredStudent();
    const currentRegNo = current ? normalizeRegNo(current.regNo) : '';

    // Pull-after-push when online (never overwrite unsynced local papers/attempts!)
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await runSync(false);
        const [papersRes, attemptsRes] = await Promise.all([
          withTimeout(sb.from('papers').select('*').order('sunday_date', { ascending: true }).order('id', { ascending: true })),
          currentRegNo
            ? withTimeout(sb.from('attempts').select('*').eq('student_reg_no', currentRegNo))
            : Promise.resolve({ data: [], error: null }),
        ]);

        // Paginate questions fetch past Supabase PostgREST 1,000-row default limit!
        let allQuestions: any[] = [];
        let questionsFetchOk = false;
        if (!papersRes.error && Array.isArray(papersRes.data)) {
          const PAGE_SIZE = 1000;
          let from = 0;
          questionsFetchOk = true;
          while (true) {
            const qPage = await withTimeout(
              sb
                .from('questions')
                .select('*')
                .order('paper_id', { ascending: true })
                .order('order_index', { ascending: true })
                .range(from, from + PAGE_SIZE - 1),
            );
            if (qPage.error || !Array.isArray(qPage.data)) {
              questionsFetchOk = false;
              break;
            }
            allQuestions = allQuestions.concat(qPage.data);
            if (qPage.data.length < PAGE_SIZE) break;
            from += PAGE_SIZE;
          }
        }

        if (!papersRes.error && Array.isArray(papersRes.data)) {
          const existingLocalPapers = await offlineDb.getAllPapers();
          const existingByExam = new Map(existingLocalPapers.map((p) => [p.examId, p]));
          const pendingPaperKeys = new Set(existingLocalPapers.filter((p) => p.syncStatus === 'pending').map((p) => p.examId));

          const qByPaper = new Map<number, ParsedQuestionPreview[]>();
          if (questionsFetchOk) {
            for (const qr of allQuestions) {
              const arr = qByPaper.get(qr.paper_id) || [];
              arr.push(hydrateSbQuestion(qr));
              qByPaper.set(qr.paper_id, arr);
            }
          }

          for (const p of papersRes.data) {
            if (pendingPaperKeys.has(p.exam_id)) continue;
            const prev = existingByExam.get(p.exam_id);
            const fetchedQs = qByPaper.get(p.id);
            // Never wipe non-empty cached questions if a questions query failed or returned empty unexpectedly
            const finalQs =
              questionsFetchOk && fetchedQs && fetchedQs.length > 0
                ? fetchedQs
                : prev?.questions?.length
                  ? prev.questions
                  : fetchedQs || [];
            await offlineDb.putPaper({
              key: p.exam_id,
              id: Number(p.id),
              localId: prev?.localId ?? (prev && prev.id < 0 ? prev.id : undefined),
              clientId: p.client_id || prev?.clientId || generateClientId(),
              examId: p.exam_id,
              title: p.title || p.exam_id,
              sundayDate: p.sunday_date,
              targetExam: p.target_exam,
              syllabus: p.syllabus,
              totalQuestions: p.total_questions,
              totalMarks: Number(p.total_marks),
              durationMinutes: p.duration_minutes,
              sections: Array.isArray(p.sections_json) ? p.sections_json : [],
              isScheduled: Boolean(p.is_scheduled),
              scheduledStartAt: p.scheduled_start_at || null,
              isTimed: p.is_timed == null ? true : Boolean(p.is_timed),
              strictMode: Boolean(p.strict_mode),
              createdByRegNo: p.created_by_reg_no ? normalizeRegNo(p.created_by_reg_no) : null,
              createdByName: p.created_by_name || 'Member',
              createdAt: p.created_at,
              rawText: p.raw_content || '',
              questions: finalQs,
              syncStatus: 'synced',
              updatedAt: Date.now(),
            });
          }

          // Remove synced local papers that were deleted on Supabase so all users stay in sync
          const serverExamIds = new Set(papersRes.data.map((p: any) => String(p.exam_id)));
          for (const lp of existingLocalPapers) {
            if (lp.syncStatus === 'synced' && !serverExamIds.has(lp.examId)) {
              await offlineDb.deletePaper(lp.examId);
            }
          }

          // Merge server attempts cleanly (never overwrite unsynced local attempts!)
          if (currentRegNo && !attemptsRes.error && Array.isArray(attemptsRes.data)) {
            const localAttempts = await offlineDb.getAllAttempts();
            const pendingClientIds = new Set(localAttempts.filter((a) => a.syncStatus === 'pending').map((a) => a.clientId));
            const paperIdToExam = new Map<number, string>(papersRes.data.map((p: any) => [Number(p.id), p.exam_id]));

            for (const a of attemptsRes.data) {
              const cid = a.client_id || `srv_${a.id}`;
              if (pendingClientIds.has(cid)) continue;
              if (a.status !== 'completed') continue;
              await offlineDb.putAttempt({
                key: cid,
                id: Number(a.id),
                clientId: cid,
                paperId: Number(a.paper_id),
                paperExamId: paperIdToExam.get(Number(a.paper_id)) || '',
                studentRegNo: normalizeRegNo(a.student_reg_no),
                studentName: a.student_name || 'Candidate',
                status: 'completed',
                shuffleSeed: Number(a.shuffle_seed),
                shuffleOptions: Boolean(a.shuffle_options),
                orderEntries: Array.isArray(a.question_order_json) ? a.question_order_json : [],
                currentQuestionIndex: a.current_question_index || 0,
                remainingSeconds: a.remaining_seconds || 0,
                elapsedSeconds: a.time_taken_sec || 0,
                isTimed: a.is_timed == null ? true : Boolean(a.is_timed),
                strictMode: Boolean(a.strict_mode),
                startedAt: a.started_at,
                submittedAt: a.submitted_at,
                submissionReason: (a.submission_reason || 'MANUAL') as SubmissionReason,
                rawScore: Number(a.total_score ?? 0),
                maxScore: Number(a.max_score ?? 0),
                scorePercent: Number(a.score_percent ?? 0),
                accuracyPercent: Number(a.accuracy ?? 0),
                attemptRatePercent: Number(a.attempt_rate ?? 0),
                correctCount: a.correct_count || 0,
                wrongCount: a.wrong_count || 0,
                unattemptedCount: a.unattempted_count || 0,
                negativeMarksLost: Number(a.negative_marks_lost ?? 0),
                totalTimeSeconds: a.time_taken_sec || 0,
                violationCount: a.violation_count || 0,
                violationLogs: Array.isArray(a.violation_logs_json) ? a.violation_logs_json : [],
                responses: a.responses_json || {},
                syncStatus: 'synced',
                updatedAt: Date.now(),
              });
            }
          }
        }
      } catch {
        // Offline / Lie-Fi: fall through seamlessly to IndexedDB cache
      }
    }

    const [cachedPapers, cachedAttempts, activeSnaps, syncQueue] = await Promise.all([
      offlineDb.getAllPapers(),
      offlineDb.getAllAttempts(),
      offlineDb.getAllActiveExams(),
      offlineDb.getSyncQueue(),
    ]);

    const paperQueueByKey = new Map<string, { status: string; lastError: string | null }>();
    for (const item of syncQueue) {
      if (item.entityType === 'PAPER') {
        if (item.payload?.examId) paperQueueByKey.set(String(item.payload.examId), { status: item.status, lastError: item.lastError });
        if (item.payload?.clientId) paperQueueByKey.set(String(item.payload.clientId), { status: item.status, lastError: item.lastError });
      }
    }

    const sorted = [...cachedPapers].sort((a, b) => {
      const d = (a.sundayDate || '').localeCompare(b.sundayDate || '');
      return d !== 0 ? d : a.examId.localeCompare(b.examId);
    });

    const myAttempts = currentRegNo
      ? cachedAttempts.filter((a) => normalizeRegNo(a.studentRegNo) === currentRegNo)
      : [];
    const myActiveSnaps = currentRegNo
      ? activeSnaps.filter((s) => normalizeRegNo(s.studentRegNo) === currentRegNo)
      : [];

    return sorted.map((p) => {
      const list = myAttempts.filter((a) => a.paperExamId === p.examId || a.paperId === p.id);
      const completed = list.filter((a) => a.status === 'completed');
      completed.sort((a, b) => Date.parse(b.submittedAt || '') - Date.parse(a.submittedAt || ''));
      const activeSnap = myActiveSnaps
        .filter((s) => s.paperExamId === p.examId || s.paperId === p.id)
        .sort((a, b) => b.savedAt - a.savedAt)[0];

      const best = completed.reduce<CachedAttempt | null>(
        (acc, cur) => (!acc || (cur.scorePercent ?? -999) > (acc.scorePercent ?? -999) ? cur : acc),
        null,
      );

      const typeCounts = { MCQ: 0, MSQ: 0, NAT: 0 };
      for (const q of p.questions || []) {
        if (q.type === 'MCQ' || q.type === 'MSQ' || q.type === 'NAT') typeCounts[q.type]++;
      }

      return {
        id: p.id,
        examId: p.examId,
        title: p.title || p.examId,
        sundayDate: p.sundayDate,
        targetExam: p.targetExam,
        syllabus: p.syllabus,
        totalQuestions: p.totalQuestions,
        totalMarks: p.totalMarks,
        durationMinutes: p.durationMinutes,
        sections: p.sections,
        typeCounts,
        isScheduled: p.isScheduled,
        scheduledStartAt: p.scheduledStartAt,
        isTimed: p.isTimed,
        strictMode: p.strictMode,
        createdBy: p.createdByRegNo,
        createdByRegNo: p.createdByRegNo,
        createdByName: p.createdByName,
        canEdit: Boolean(currentRegNo && p.createdByRegNo && currentRegNo === p.createdByRegNo),
        syncStatus: (() => {
          const qi = paperQueueByKey.get(p.examId) || paperQueueByKey.get(p.clientId);
          if (qi?.status === 'failed' || (qi?.lastError && p.syncStatus !== 'synced')) return 'error' as const;
          return p.syncStatus;
        })(),
        syncError: (() => {
          const qi = paperQueueByKey.get(p.examId) || paperQueueByKey.get(p.clientId);
          return p.syncStatus !== 'synced' ? (qi?.lastError || null) : null;
        })(),
        createdAt: p.createdAt,
        status: completed.length > 0 ? 'Completed' : 'Pending',
        totalAttempts: completed.length + (activeSnap ? 1 : 0),
        completedAttempts: completed.length,
        bestScorePercent: best ? best.scorePercent : null,
        bestRawScore: best ? best.rawScore : null,
        latestCompletedAttemptId: completed[0]?.id ?? null,
        activeAttemptId: activeSnap?.attemptId ?? null,
      };
    });
  },

  async validatePaper(rawText: string): Promise<ValidationReport> {
    const parsed = parseSunGatePaperClient(rawText);
    const cachedPapers = await offlineDb.getAllPapers();

    if (parsed.metadata?.examId) {
      const existsLocal = cachedPapers.some((p) => p.examId === parsed.metadata!.examId);
      if (existsLocal) {
        parsed.errors.push({
          code: 'EXAM_ID_EXISTS',
          message: `A paper with EXAM_ID "${parsed.metadata.examId}" already exists in the library.`,
        });
        parsed.ok = false;
      }
    }

    if (parsed.questions.length > 0) {
      const existing: Array<{ examId: string; questionId: string; normalizedText: string; hash: string }> = [];
      for (const cp of cachedPapers) {
        for (const q of cp.questions || []) {
          const norm = normalizeText(q.question, q.options);
          existing.push({
            examId: cp.examId,
            questionId: q.id,
            normalizedText: norm,
            hash: await sha256Hex(norm),
          });
        }
      }
      parsed.duplicates = await detectDuplicatesClient(parsed.questions, existing, 0.8);
    }

    return parsed;
  },

  async importPaper(rawText: string, options: PaperScheduleOptions = {}) {
    const current = getStoredStudent();
    if (!current) throw new Error('Please enter your Name and Registration No before publishing a paper.');

    const parsed = parseSunGatePaperClient(rawText);
    if (!parsed.ok || !parsed.metadata) {
      throw new Error('Paper failed validation checks. Fix all errors before publishing.');
    }

    const isScheduled = Boolean(options.isScheduled);
    const isTimed = options.isTimed === undefined ? true : Boolean(options.isTimed);
    const strictMode = options.strictMode === undefined ? isScheduled : Boolean(options.strictMode);
    const durationMinutes = Number(options.durationMinutes) > 0
      ? Math.round(Number(options.durationMinutes))
      : parsed.metadata.durationMinutes;

    const clientId = generateClientId();
    const localPaperId = makeLocalTempId();

    const preparedQuestions = await Promise.all(
      parsed.questions.map(async (q) => {
        const norm = normalizeText(q.question, q.options);
        const hash = await sha256Hex(norm);
        return { ...q, normalizedText: norm, contentHash: hash };
      }),
    );

    const cachedPaper: CachedPaper = {
      key: parsed.metadata.examId,
      id: localPaperId,
      clientId,
      examId: parsed.metadata.examId,
      title: (options.title || parsed.metadata.examId).trim(),
      sundayDate: parsed.metadata.sundayDate,
      targetExam: parsed.metadata.targetExam,
      syllabus: parsed.metadata.syllabus,
      totalQuestions: parsed.metadata.totalQuestions,
      totalMarks: parsed.metadata.totalMarks,
      durationMinutes,
      sections: parsed.sections,
      isScheduled,
      scheduledStartAt: isScheduled && options.scheduledStartAt ? options.scheduledStartAt : null,
      isTimed,
      strictMode,
      createdByRegNo: normalizeRegNo(options.createdByRegNo || current.regNo),
      createdByName: (options.createdByName || current.displayName).trim(),
      createdAt: new Date().toISOString(),
      rawText,
      questions: parsed.questions,
      syncStatus: 'pending',
      updatedAt: Date.now(),
    };

    // Always save locally FIRST (instant offline availability)
    await offlineDb.putPaper(cachedPaper);

    // Enqueue idempotent paper upload
    await enqueueSync(
      'PAPER',
      {
        clientId,
        examId: cachedPaper.examId,
        title: cachedPaper.title,
        sundayDate: cachedPaper.sundayDate,
        targetExam: cachedPaper.targetExam,
        syllabus: cachedPaper.syllabus,
        totalQuestions: cachedPaper.totalQuestions,
        totalMarks: cachedPaper.totalMarks,
        durationMinutes: cachedPaper.durationMinutes,
        sections: cachedPaper.sections,
        isScheduled: cachedPaper.isScheduled,
        scheduledStartAt: cachedPaper.scheduledStartAt,
        isTimed: cachedPaper.isTimed,
        strictMode: cachedPaper.strictMode,
        rawText,
        createdByRegNo: cachedPaper.createdByRegNo,
        createdByName: cachedPaper.createdByName,
        questions: preparedQuestions,
      },
      current.regNo,
      current.displayName,
    );

    // Try immediate push if online and report EXACT sync outcome (never fail silently!)
    let syncStatus: 'synced' | 'pending' | 'error' = 'pending';
    let syncError: string | null = null;
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      await runSync(true);
      const queueAfter = await offlineDb.getSyncQueue();
      const matchingQueueItem = queueAfter.find(
        (q) => q.entityType === 'PAPER' && (q.payload?.clientId === clientId || q.payload?.examId === cachedPaper.examId),
      );
      if (matchingQueueItem) {
        syncStatus = matchingQueueItem.status === 'failed' || matchingQueueItem.lastError ? 'error' : 'pending';
        syncError = matchingQueueItem.lastError || null;
      } else {
        const refreshed = await offlineDb.getPaperByExamId(cachedPaper.examId);
        syncStatus = refreshed?.syncStatus === 'synced' ? 'synced' : 'pending';
      }
    } else {
      syncError = 'You are offline — saved locally and queued to sync automatically when back online.';
    }

    const updated = await offlineDb.getPaperByExamId(cachedPaper.examId);
    return {
      paperId: updated?.id ?? localPaperId,
      examId: cachedPaper.examId,
      totalQuestions: cachedPaper.totalQuestions,
      totalMarks: cachedPaper.totalMarks,
      warnings: parsed.warnings,
      duplicates: [],
      syncStatus,
      syncError,
    };
  },

  async retrySync(): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      await runSync(true);
    }
  },

  async updatePaper(id: number, updates: PaperScheduleOptions & { sundayDate?: string; syllabus?: string }) {
    const sb = requireClient();
    const cached = await offlineDb.getPaperById(id);
    if (cached) {
      await offlineDb.putPaper({
        ...cached,
        title: updates.title !== undefined ? updates.title.trim() : cached.title,
        sundayDate: updates.sundayDate ?? cached.sundayDate,
        syllabus: updates.syllabus !== undefined ? updates.syllabus.trim() : cached.syllabus,
        durationMinutes: updates.durationMinutes && updates.durationMinutes > 0 ? Math.round(updates.durationMinutes) : cached.durationMinutes,
        isScheduled: updates.isScheduled ?? cached.isScheduled,
        scheduledStartAt: updates.isScheduled === false ? null : (updates.scheduledStartAt ?? cached.scheduledStartAt),
        isTimed: updates.isTimed ?? cached.isTimed,
        strictMode: updates.strictMode ?? cached.strictMode,
        updatedAt: Date.now(),
      });
    }

    const payload: Record<string, any> = {};
    if (updates.title !== undefined) payload.title = updates.title.trim();
    if (updates.sundayDate !== undefined) payload.sunday_date = updates.sundayDate;
    if (updates.syllabus !== undefined) payload.syllabus = updates.syllabus.trim();
    if (updates.durationMinutes !== undefined && Number(updates.durationMinutes) > 0) {
      payload.duration_minutes = Math.round(Number(updates.durationMinutes));
    }
    if (updates.isScheduled !== undefined) {
      payload.is_scheduled = Boolean(updates.isScheduled);
      if (!updates.isScheduled) payload.scheduled_start_at = null;
    }
    if (updates.scheduledStartAt !== undefined && payload.is_scheduled !== false) {
      payload.scheduled_start_at = updates.scheduledStartAt;
    }
    if (updates.isTimed !== undefined) payload.is_timed = Boolean(updates.isTimed);
    if (updates.strictMode !== undefined) payload.strict_mode = Boolean(updates.strictMode);

    if (id > 0) {
      const { error } = await withTimeout(sb.from('papers').update(payload).eq('id', id));
      if (error) throw new Error(error.message);
    } else if (cached) {
      // Patch any pending/failed queued PAPER upload so schedule/settings edits aren't overwritten on retry
      const queue = await offlineDb.getSyncQueue();
      for (const item of queue) {
        if (item.entityType === 'PAPER' && (item.payload?.clientId === cached.clientId || item.payload?.examId === cached.examId)) {
          await offlineDb.updateSyncItem({
            ...item,
            payload: {
              ...item.payload,
              title: updates.title !== undefined ? updates.title.trim() : item.payload.title,
              sundayDate: updates.sundayDate ?? item.payload.sundayDate,
              syllabus: updates.syllabus !== undefined ? updates.syllabus.trim() : item.payload.syllabus,
              durationMinutes: updates.durationMinutes && updates.durationMinutes > 0 ? Math.round(updates.durationMinutes) : item.payload.durationMinutes,
              isScheduled: updates.isScheduled ?? item.payload.isScheduled,
              scheduledStartAt: updates.isScheduled === false ? null : (updates.scheduledStartAt ?? item.payload.scheduledStartAt),
              isTimed: updates.isTimed ?? item.payload.isTimed,
              strictMode: updates.strictMode ?? item.payload.strictMode,
            },
          });
        }
      }
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        await runSync(true);
      }
    }
    return { updated: true };
  },

  async deletePaper(id: number) {
    const sb = requireClient();
    const cached = await offlineDb.getPaperById(id);
    if (cached) {
      await offlineDb.deletePaper(cached.examId);
      // Prevent orphaned queued offline upload from resurrecting a deleted paper on reconnect
      await offlineDb.removeSyncItemsMatching(
        (item) => item.entityType === 'PAPER' && (item.payload?.clientId === cached.clientId || item.payload?.examId === cached.examId),
      );
    }
    if (id > 0) {
      const { error } = await withTimeout(sb.from('papers').delete().eq('id', id));
      if (error) throw new Error(error.message);
    }
    return { deleted: true };
  },

  async getLeaderboardWithMeta(paperId: number): Promise<{ entries: LeaderboardEntry[]; cached: boolean; updatedAt: number | null }> {
    const sb = requireClient();
    if (typeof navigator !== 'undefined' && navigator.onLine && paperId > 0) {
      try {
        const { data, error } = await withTimeout(sb.rpc('paper_leaderboard', { p_paper_id: paperId }));
        if (error) throw error;
        const entries = (data || []).map((r: any) => ({
          rank: Number(r.rank ?? 1),
          studentName: r.student_name || r.display_name || 'Student',
          studentRegNo: normalizeRegNo(r.student_reg_no || ''),
          avatarColor: r.avatar_color || '#2a6bb5',
          totalScore: Number(r.total_score ?? 0),
          maxScore: Number(r.max_score ?? 0),
          scorePercent: Number(r.score_percent ?? 0),
          accuracy: Number(r.accuracy ?? 0),
          timeTakenSec: Number(r.time_taken_sec ?? 0),
          submittedAt: r.submitted_at,
        }));
        await offlineDb.putLeaderboard(paperId, entries);
        return { entries, cached: false, updatedAt: Date.now() };
      } catch {
        // fallback to cache
      }
    }
    const cached = await offlineDb.getLeaderboard(paperId);
    if (cached) {
      return { entries: cached.entries, cached: true, updatedAt: cached.updatedAt };
    }
    return { entries: [], cached: true, updatedAt: null };
  },

  async getLeaderboard(paperId: number): Promise<LeaderboardEntry[]> {
    const res = await this.getLeaderboardWithMeta(paperId);
    return res.entries;
  },

  async startAttempt(params: {
    paperId: number;
    shuffleOptions?: boolean;
    shuffleQuestions?: boolean;
    seed?: number | null;
    strictMode?: boolean;
    isTimed?: boolean;
  }) {
    const current = getStoredStudent();
    if (!current) throw new Error('Please enter your Name and Registration No before starting an exam.');

    let paper = await offlineDb.getPaperById(params.paperId);
    if (!paper && supabase && navigator.onLine && params.paperId > 0) {
      await this.getPapers();
      paper = await offlineDb.getPaperById(params.paperId);
    }
    if (!paper) throw new Error('Paper not cached locally yet. Connect once to download it.');

    // Worst-case guard: if cached paper had 0 questions (e.g. previous truncated fetch), fetch directly by paper_id
    if ((!paper.questions || paper.questions.length === 0) && supabase && navigator.onLine && paper.id > 0) {
      const qRes = await withTimeout(
        supabase.from('questions').select('*').eq('paper_id', paper.id).order('order_index', { ascending: true }),
      );
      if (!qRes.error && Array.isArray(qRes.data) && qRes.data.length > 0) {
        paper = { ...paper, questions: qRes.data.map(hydrateSbQuestion), updatedAt: Date.now() };
        await offlineDb.putPaper(paper);
      }
    }
    if (!paper.questions || paper.questions.length === 0) {
      throw new Error(`Paper "${paper.examId}" has no questions loaded yet. Refresh while online and try again.`);
    }

    // Offline-safe clock skew check for scheduled exams
    if (paper.isScheduled && paper.scheduledStartAt) {
      const serverTime = await this.getServerTime();
      const unlockMs = Date.parse(paper.scheduledStartAt);
      if (Number.isFinite(unlockMs) && serverTime.ms < unlockMs) {
        throw new Error('This scheduled exam has not unlocked yet.');
      }
    }

    const ordering = buildAttemptOrderClient(paper.questions, {
      seed: params.seed ?? null,
      shuffleOptions: Boolean(params.shuffleOptions),
      shuffleQuestions: params.shuffleQuestions !== false,
    });

    const isTimed = params.isTimed !== undefined ? Boolean(params.isTimed) : (paper.isTimed == null ? true : Boolean(paper.isTimed));
    const strictMode = params.strictMode !== undefined ? Boolean(params.strictMode) : Boolean(paper.strictMode);
    const initResponses: Record<string, { status: QuestionStatus; response: string; timeSpent: number }> = {};
    ordering.entries.forEach((e, idx) => {
      initResponses[e.originalQuestionId] = {
        status: idx === 0 ? 'not_answered' : 'not_visited',
        response: '',
        timeSpent: 0,
      };
    });

    const clientId = generateClientId();
    const localAttemptId = makeLocalTempId();

    await offlineDb.putActiveExam({
      key: String(localAttemptId),
      attemptId: localAttemptId,
      clientId,
      paperId: paper.id,
      paperExamId: paper.examId,
      studentRegNo: normalizeRegNo(current.regNo),
      studentName: current.displayName.trim(),
      shuffleSeed: ordering.seed,
      shuffleOptions: ordering.shuffleOptions,
      orderEntries: ordering.entries,
      responses: initResponses,
      currentQuestionIndex: 0,
      remainingSeconds: isTimed ? Math.max(60, Math.round(paper.durationMinutes * 60)) : 0,
      elapsedSeconds: 0,
      isTimed,
      strictMode,
      violationCount: 0,
      violationLogs: [],
      savedAt: Date.now(),
    });

    return {
      attemptId: localAttemptId,
      examId: paper.examId,
      shuffleSeed: ordering.seed,
      shuffleOptions: ordering.shuffleOptions,
    };
  },

  async getAttempt(attemptId: number): Promise<AttemptPayload> {
    // Check IndexedDB active_exam_state first (instant offline & crash recovery!)
    const snap = await offlineDb.getActiveExam(attemptId);
    if (snap) {
      const paper = (await offlineDb.getPaperByExamId(snap.paperExamId)) || (await offlineDb.getPaperById(snap.paperId));
      if (!paper) throw new Error('Cached paper missing for this active exam.');

      const qMap = new Map(paper.questions.map((q) => [q.id, q]));
      const sections: string[] = [];
      const questions = snap.orderEntries
        .map((entry) => {
          const q = qMap.get(entry.originalQuestionId);
          if (!q) return null;
          if (!sections.includes(entry.section)) sections.push(entry.section);
          const displayOptions: Record<string, string> = {};
          if (q.type === 'MCQ' || q.type === 'MSQ') {
            for (const disp of ['A', 'B', 'C', 'D']) {
              const orig = entry.optionMap ? entry.optionMap[disp] : disp;
              displayOptions[disp] = q.options[orig] ?? '';
            }
          }
          const st = snap.responses[q.id] || { status: 'not_visited' as QuestionStatus, response: '', timeSpent: 0 };
          return {
            attemptNumber: entry.attemptNumber,
            key: q.id,
            section: entry.section,
            type: q.type,
            marks: q.marks,
            neg: q.neg,
            negLabel: q.negLabel,
            question: q.question,
            options: displayOptions,
            state: {
              status: st.status || 'not_visited',
              response: st.response || '',
              timeSpent: st.timeSpent || 0,
            },
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      if (questions.length === 0) {
        throw new Error(`Questions for "${paper.examId}" are missing from local cache. Connect online and refresh the Library.`);
      }

      return {
        attemptId: snap.attemptId,
        paperId: paper.id,
        examId: paper.examId,
        sundayDate: paper.sundayDate,
        targetExam: paper.targetExam,
        syllabus: paper.syllabus,
        durationMinutes: paper.durationMinutes,
        totalQuestions: paper.totalQuestions,
        totalMarks: paper.totalMarks,
        status: 'in_progress',
        shuffleSeed: snap.shuffleSeed,
        shuffleOptions: snap.shuffleOptions,
        isTimed: snap.isTimed,
        strictMode: snap.strictMode,
        currentQuestionIndex: snap.currentQuestionIndex,
        remainingSeconds: snap.remainingSeconds,
        elapsedSeconds: snap.elapsedSeconds,
        violationCount: snap.violationCount,
        violationLogs: snap.violationLogs,
        submissionReason: 'MANUAL',
        startedAt: new Date(snap.savedAt).toISOString(),
        submittedAt: null,
        sections,
        questions,
      };
    }

    // Fallback: maybe attempt is already completed locally!
    const completed = await offlineDb.getAttemptById(attemptId);
    if (completed && completed.status === 'completed') {
      const paper = (await offlineDb.getPaperByExamId(completed.paperExamId)) || (await offlineDb.getPaperById(completed.paperId));
      return {
        attemptId: completed.id,
        paperId: completed.paperId,
        examId: paper?.examId || completed.paperExamId,
        sundayDate: paper?.sundayDate || '',
        targetExam: paper?.targetExam || 'GATE DA',
        syllabus: paper?.syllabus || '',
        durationMinutes: paper?.durationMinutes || 60,
        totalQuestions: paper?.totalQuestions || 0,
        totalMarks: completed.maxScore,
        status: 'completed',
        shuffleSeed: completed.shuffleSeed,
        shuffleOptions: completed.shuffleOptions,
        isTimed: completed.isTimed,
        strictMode: completed.strictMode,
        currentQuestionIndex: completed.currentQuestionIndex,
        remainingSeconds: completed.remainingSeconds,
        elapsedSeconds: completed.elapsedSeconds,
        violationCount: completed.violationCount,
        violationLogs: completed.violationLogs,
        submissionReason: completed.submissionReason,
        startedAt: completed.startedAt,
        submittedAt: completed.submittedAt,
        sections: paper?.sections || [],
        questions: [],
      };
    }

    throw new Error('Active exam session not found on this device.');
  },

  async saveProgress(
    attemptId: number,
    payload: {
      remainingSeconds?: number;
      elapsedSeconds?: number;
      currentQuestionIndex?: number;
      violationCount?: number;
      violationLogs?: ViolationLog[];
      responses?: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
    },
  ) {
    const snap = await offlineDb.getActiveExam(attemptId);
    if (snap) {
      await offlineDb.putActiveExam({
        ...snap,
        remainingSeconds: typeof payload.remainingSeconds === 'number' ? Math.max(0, Math.round(payload.remainingSeconds)) : snap.remainingSeconds,
        elapsedSeconds: typeof payload.elapsedSeconds === 'number' ? Math.max(0, Math.round(payload.elapsedSeconds)) : snap.elapsedSeconds,
        currentQuestionIndex: typeof payload.currentQuestionIndex === 'number' ? Math.max(0, Math.round(payload.currentQuestionIndex)) : snap.currentQuestionIndex,
        violationCount: typeof payload.violationCount === 'number' ? payload.violationCount : snap.violationCount,
        violationLogs: Array.isArray(payload.violationLogs) ? payload.violationLogs : snap.violationLogs,
        responses: payload.responses ? payload.responses : snap.responses,
        savedAt: Date.now(),
      });
    }
    return { saved: true };
  },

  async submitAttempt(
    attemptId: number,
    payload: {
      remainingSeconds?: number;
      elapsedSeconds?: number;
      submissionReason?: SubmissionReason;
      violationCount?: number;
      violationLogs?: ViolationLog[];
      responses?: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
    },
  ) {
    const snap = await offlineDb.getActiveExam(attemptId);
    if (!snap) {
      const existing = await offlineDb.getAttemptById(attemptId);
      if (existing) return { attemptId: existing.id, summary: null };
      throw new Error('Active exam snapshot missing.');
    }

    const paper = (await offlineDb.getPaperByExamId(snap.paperExamId)) || (await offlineDb.getPaperById(snap.paperId));
    if (!paper) throw new Error('Cached paper missing for local evaluation.');

    const finalResponses = payload.responses || snap.responses || {};
    const evaluated = evaluateAttemptClient(paper.questions, snap.orderEntries, finalResponses);
    const s = evaluated.summary;
    const submittedAt = new Date().toISOString();

    const completedAttempt: CachedAttempt = {
      key: snap.clientId,
      id: snap.attemptId,
      clientId: snap.clientId,
      paperId: paper.id,
      paperExamId: paper.examId,
      studentRegNo: normalizeRegNo(snap.studentRegNo),
      studentName: snap.studentName,
      status: 'completed',
      shuffleSeed: snap.shuffleSeed,
      shuffleOptions: snap.shuffleOptions,
      orderEntries: snap.orderEntries,
      currentQuestionIndex: snap.currentQuestionIndex,
      remainingSeconds: typeof payload.remainingSeconds === 'number' ? Math.max(0, Math.round(payload.remainingSeconds)) : snap.remainingSeconds,
      elapsedSeconds: typeof payload.elapsedSeconds === 'number' ? Math.max(0, Math.round(payload.elapsedSeconds)) : snap.elapsedSeconds,
      isTimed: snap.isTimed,
      strictMode: snap.strictMode,
      startedAt: new Date(snap.savedAt).toISOString(),
      submittedAt,
      submissionReason: payload.submissionReason || 'MANUAL',
      rawScore: s.rawScore,
      maxScore: s.maxScore,
      scorePercent: s.scorePercent,
      accuracyPercent: s.accuracyPercent,
      attemptRatePercent: s.attemptRatePercent,
      correctCount: s.correctCount,
      wrongCount: s.wrongCount,
      unattemptedCount: s.unattemptedCount,
      negativeMarksLost: s.negativeMarksLost,
      totalTimeSeconds: Math.round(s.totalTimeSeconds || payload.elapsedSeconds || snap.elapsedSeconds || 0),
      violationCount: typeof payload.violationCount === 'number' ? payload.violationCount : snap.violationCount,
      violationLogs: Array.isArray(payload.violationLogs) ? payload.violationLogs : snap.violationLogs,
      responses: finalResponses,
      syncStatus: 'pending',
      updatedAt: Date.now(),
    };

    // 1. Save evaluated attempt locally immediately (works 100% offline!)
    await offlineDb.putAttempt(completedAttempt);

    // 2. Clear active_exam_state cleanly
    await offlineDb.deleteActiveExam(attemptId);

    // 3. Enqueue idempotent sync item carrying its OWN student_reg_no + student_name
    await enqueueSync('ATTEMPT', completedAttempt, completedAttempt.studentRegNo, completedAttempt.studentName);

    // 4. Fire background sync immediately if online (never blocks showing the score!)
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      runSync(true).catch(() => {});
    }

    return { attemptId: completedAttempt.id, summary: s };
  },

  async getReview(attemptId: number): Promise<ReviewPayload> {
    const current = getStoredStudent();
    if (!current) throw new Error('Please enter your Name and Registration No to view your attempt review.');

    let attempt = await offlineDb.getAttemptById(attemptId);
    if (!attempt && supabase && navigator.onLine && attemptId > 0) {
      await this.getPapers();
      attempt = await offlineDb.getAttemptById(attemptId);
    }
    if (!attempt) throw new Error('Attempt not found for your Registration No.');

    if (normalizeRegNo(attempt.studentRegNo) !== normalizeRegNo(current.regNo)) {
      throw new Error('This attempt belongs to a different Registration No.');
    }

    const paper = (await offlineDb.getPaperByExamId(attempt.paperExamId)) || (await offlineDb.getPaperById(attempt.paperId));
    if (!paper) throw new Error('Paper questions not cached locally.');

    const qMap = new Map(paper.questions.map((q) => [q.id, q]));
    const evaluated = evaluateAttemptClient(paper.questions, attempt.orderEntries, attempt.responses || {});
    const evalMap = new Map(evaluated.perQuestion.map((p) => [p.originalQuestionId, p]));

    const items = attempt.orderEntries
      .map((entry) => {
        const q = qMap.get(entry.originalQuestionId);
        const ev = q ? evalMap.get(q.id) : undefined;
        if (!q || !ev) return null;
        const displayOptions: Record<string, { text: string; originalLabel: string }> = {};
        if (q.type === 'MCQ' || q.type === 'MSQ') {
          for (const disp of ['A', 'B', 'C', 'D']) {
            const orig = entry.optionMap ? entry.optionMap[disp] : disp;
            displayOptions[disp] = { text: q.options[orig] ?? '', originalLabel: orig };
          }
        }
        return {
          attemptNumber: entry.attemptNumber,
          originalQuestionId: q.id,
          section: q.section,
          type: q.type,
          marks: q.marks,
          neg: q.neg,
          negLabel: q.negLabel,
          topic: q.topic,
          difficulty: q.difficulty,
          tag: q.tag,
          question: q.question,
          options: displayOptions,
          optionMap: entry.optionMap,
          explanation: q.explanation,
          tolerance: q.tolerance,
          status: ev.status,
          counted: ev.counted,
          result: ev.result,
          userAnswerDisplay: ev.userAnswerDisplay,
          userAnswerOriginal: ev.userAnswerOriginal,
          officialAnswerDisplay: ev.officialAnswerDisplay || remapOrigToDisplay(q.answer, q.type, entry.optionMap),
          officialAnswerOriginal: q.answer,
          marksAwarded: ev.marksAwarded,
          negativeLost: ev.negativeLost,
          timeSpent: ev.timeSpent,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      attempt: {
        id: attempt.id,
        paperId: paper.id,
        examId: paper.examId,
        sundayDate: paper.sundayDate,
        targetExam: paper.targetExam,
        syllabus: paper.syllabus,
        durationMinutes: paper.durationMinutes,
        shuffleSeed: attempt.shuffleSeed,
        shuffleOptions: attempt.shuffleOptions,
        isTimed: attempt.isTimed,
        strictMode: attempt.strictMode,
        submissionReason: attempt.submissionReason,
        violationCount: attempt.violationCount,
        violationLogs: attempt.violationLogs,
        syncStatus: attempt.syncStatus,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt || '',
        rawScore: attempt.rawScore,
        maxScore: attempt.maxScore,
        scorePercent: attempt.scorePercent,
        accuracyPercent: attempt.accuracyPercent,
        attemptRatePercent: attempt.attemptRatePercent,
        correctCount: attempt.correctCount,
        wrongCount: attempt.wrongCount,
        unattemptedCount: attempt.unattemptedCount,
        negativeMarksLost: attempt.negativeMarksLost,
        totalTimeSeconds: attempt.totalTimeSeconds,
        totalQuestions: attempt.orderEntries.length,
      },
      items,
    };
  },

  async deleteAttempt(attemptId: number) {
    const current = getStoredStudent();
    if (!current) throw new Error('Student identity required.');
    const existing = await offlineDb.getAttemptById(attemptId);
    if (existing) {
      await offlineDb.deleteAttempt(existing.key);
      // Prevent orphaned queued offline attempt from resurrecting after deletion on reconnect
      await offlineDb.removeSyncItemsMatching(
        (item) => item.entityType === 'ATTEMPT' && item.payload?.clientId === existing.clientId,
      );
    }
    const serverAttemptId = existing && existing.id > 0 ? existing.id : attemptId;
    if (supabase && navigator.onLine && serverAttemptId > 0) {
      const { error } = await withTimeout(
        supabase.from('attempts').delete().eq('id', serverAttemptId).eq('student_reg_no', normalizeRegNo(current.regNo)),
      );
      if (error && !isNetworkError(error)) throw new Error(error.message);
    }
    return { deleted: true };
  },

  async getAnalytics(): Promise<AnalyticsPayload> {
    const current = getStoredStudent();
    if (!current) {
      return buildAnalyticsFromAttempts([], new Map(), new Map());
    }

    // Refresh caches when online (falls back cleanly to IndexedDB offline!)
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await this.getPapers();
      } catch {
        // ignore offline fallback
      }
    }

    const [cachedPapers, cachedAttempts] = await Promise.all([
      offlineDb.getAllPapers(),
      offlineDb.getAllAttempts(),
    ]);

    const papersByExamId = new Map(cachedPapers.map((p) => [p.examId, p]));
    const papersById = new Map(cachedPapers.map((p) => [p.id, p]));
    const myAttempts = cachedAttempts.filter(
      (a) => normalizeRegNo(a.studentRegNo) === normalizeRegNo(current.regNo),
    );

    return buildAnalyticsFromAttempts(myAttempts, papersByExamId, papersById);
  },

  subscribeToPapers(onChange: () => void): () => void {
    const sb = requireClient();
    const channel = sb
      .channel('sun_gate_papers_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'papers' }, () => onChange())
      .subscribe();

    const onOnline = () => onChange();
    const onVisible = () => {
      if (!document.hidden && navigator.onLine) onChange();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    const poll = window.setInterval(() => {
      if (navigator.onLine) onChange();
    }, 15000);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      sb.removeChannel(channel);
    };
  },
};
