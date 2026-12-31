import { supabase } from './supabaseClient';
import { getStoredStudent, normalizeRegNo } from './studentStorage';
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

export const supabaseService = {
  async upsertStudent(student: UserProfile): Promise<void> {
    const sb = requireClient();
    const regNo = normalizeRegNo(student.regNo);
    const { error } = await sb.from('students').upsert(
      {
        reg_no: regNo,
        display_name: student.displayName.trim(),
        avatar_color: student.avatarColor || '#2a6bb5',
      },
      { onConflict: 'reg_no' },
    );
    if (error) throw new Error(error.message);
  },

  async getServerTime(): Promise<{ now: string; ms: number }> {
    const sb = requireClient();
    const { data, error } = await sb.rpc('get_server_time');
    if (error || !data) {
      const d = new Date();
      return { now: d.toISOString(), ms: d.getTime() };
    }
    return { now: String(data), ms: Date.parse(String(data)) };
  },

  async getMembers(): Promise<MemberProfile[]> {
    const sb = requireClient();
    const { data, error } = await sb
      .from('students')
      .select('reg_no, display_name, avatar_color, created_at')
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map((r: any) => ({
      regNo: normalizeRegNo(r.reg_no),
      displayName: r.display_name || 'Student',
      avatarColor: r.avatar_color || '#2a6bb5',
      createdAt: r.created_at,
    }));
  },

  async getPapers(): Promise<PaperSummary[]> {
    const sb = requireClient();
    const current = getStoredStudent();
    const currentRegNo = current ? normalizeRegNo(current.regNo) : '';

    const [papersRes, attemptsRes, qTypesRes] = await Promise.all([
      sb
        .from('papers')
        .select('*')
        .order('sunday_date', { ascending: true })
        .order('id', { ascending: true }),
      currentRegNo
        ? sb
            .from('attempts')
            .select('id, paper_id, status, score_percent, total_score, submitted_at, student_reg_no')
            .eq('student_reg_no', currentRegNo)
        : Promise.resolve({ data: [], error: null }),
      sb.from('questions').select('paper_id, type'),
    ]);

    if (papersRes.error) throw new Error(papersRes.error.message);
    if (attemptsRes.error) throw new Error(attemptsRes.error.message);

    const typeMap = new Map<number, { MCQ: number; MSQ: number; NAT: number }>();
    for (const qt of qTypesRes.data || []) {
      const cur = typeMap.get(qt.paper_id) || { MCQ: 0, MSQ: 0, NAT: 0 };
      if (qt.type === 'MCQ' || qt.type === 'MSQ' || qt.type === 'NAT') cur[qt.type]++;
      typeMap.set(qt.paper_id, cur);
    }

    const attemptsByPaper = new Map<number, any[]>();
    for (const a of attemptsRes.data || []) {
      const arr = attemptsByPaper.get(a.paper_id) || [];
      arr.push(a);
      attemptsByPaper.set(a.paper_id, arr);
    }

    return (papersRes.data || []).map((p: any) => {
      const list = attemptsByPaper.get(p.id) || [];
      const completed = list.filter((a) => a.status === 'completed');
      const active = list.filter((a) => a.status === 'in_progress').sort((a, b) => b.id - a.id)[0];
      completed.sort((a, b) => Date.parse(b.submitted_at || '') - Date.parse(a.submitted_at || ''));
      const best = completed.reduce<any>(
        (acc, cur) => (!acc || (cur.score_percent ?? -999) > (acc.score_percent ?? -999) ? cur : acc),
        null,
      );
      const creatorReg = p.created_by_reg_no ? normalizeRegNo(p.created_by_reg_no) : null;

      return {
        id: Number(p.id),
        examId: p.exam_id,
        title: p.title || p.exam_id,
        sundayDate: p.sunday_date,
        targetExam: p.target_exam,
        syllabus: p.syllabus,
        totalQuestions: p.total_questions,
        totalMarks: Number(p.total_marks),
        durationMinutes: p.duration_minutes,
        sections: Array.isArray(p.sections_json) ? p.sections_json : [],
        typeCounts: typeMap.get(p.id) || { MCQ: 0, MSQ: 0, NAT: 0 },
        isScheduled: Boolean(p.is_scheduled),
        scheduledStartAt: p.scheduled_start_at || null,
        isTimed: p.is_timed === undefined ? true : Boolean(p.is_timed),
        strictMode: Boolean(p.strict_mode),
        createdBy: creatorReg,
        createdByRegNo: creatorReg,
        createdByName: p.created_by_name || 'Member',
        canEdit: Boolean(currentRegNo && creatorReg && currentRegNo === creatorReg),
        createdAt: p.created_at,
        status: completed.length > 0 ? 'Completed' : 'Pending',
        totalAttempts: list.length,
        completedAttempts: completed.length,
        bestScorePercent: best ? Number(best.score_percent ?? 0) : null,
        bestRawScore: best ? Number(best.total_score ?? 0) : null,
        latestCompletedAttemptId: completed[0]?.id ? Number(completed[0].id) : null,
        activeAttemptId: active?.id ? Number(active.id) : null,
      };
    });
  },

  async validatePaper(rawText: string): Promise<ValidationReport> {
    const sb = requireClient();
    const parsed = parseSunGatePaperClient(rawText);

    if (parsed.metadata?.examId) {
      const { data: existing } = await sb
        .from('papers')
        .select('id')
        .eq('exam_id', parsed.metadata.examId)
        .maybeSingle();
      if (existing) {
        parsed.errors.push({
          code: 'EXAM_ID_EXISTS',
          message: `A paper with EXAM_ID "${parsed.metadata.examId}" already exists in the shared library.`,
        });
        parsed.ok = false;
      }
    }

    if (parsed.questions.length > 0) {
      const { data: qRows } = await sb
        .from('questions')
        .select('orig_id, normalized_text, content_hash, papers:paper_id(exam_id)');
      const existing = (qRows || []).map((r: any) => ({
        examId: r.papers?.exam_id || 'SHARED',
        questionId: r.orig_id,
        normalizedText: r.normalized_text || '',
        hash: r.content_hash || '',
      }));
      parsed.duplicates = await detectDuplicatesClient(parsed.questions, existing, 0.8);
    }

    return parsed;
  },

  async importPaper(rawText: string, options: PaperScheduleOptions = {}) {
    const sb = requireClient();
    const current = getStoredStudent();
    if (!current) throw new Error('Please enter your Name and Registration No before publishing a paper.');

    await this.upsertStudent(current);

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

    const { data: paper, error: pErr } = await sb
      .from('papers')
      .insert({
        exam_id: parsed.metadata.examId,
        title: (options.title || parsed.metadata.examId).trim(),
        sunday_date: parsed.metadata.sundayDate,
        target_exam: parsed.metadata.targetExam,
        syllabus: parsed.metadata.syllabus,
        total_questions: parsed.metadata.totalQuestions,
        total_marks: parsed.metadata.totalMarks,
        duration_minutes: durationMinutes,
        sections_json: parsed.sections,
        is_scheduled: isScheduled,
        scheduled_start_at: isScheduled && options.scheduledStartAt ? options.scheduledStartAt : null,
        is_timed: isTimed,
        strict_mode: strictMode,
        raw_content: rawText,
        created_by_reg_no: normalizeRegNo(options.createdByRegNo || current.regNo),
        created_by_name: (options.createdByName || current.displayName).trim(),
      })
      .select()
      .single();

    if (pErr || !paper) throw new Error(pErr?.message || 'Failed to publish paper.');

    const qInserts = await Promise.all(
      parsed.questions.map(async (q) => {
        const norm = normalizeText(q.question, q.options);
        const hash = await sha256Hex(norm);
        return {
          paper_id: paper.id,
          orig_id: q.id,
          order_index: q.orderIndex,
          section: q.section,
          type: q.type,
          marks: q.marks,
          neg: q.neg,
          neg_label: q.negLabel,
          topic: q.topic,
          difficulty: q.difficulty,
          tag: q.tag,
          question_text: q.question,
          options_json: q.options || {},
          answer_key: q.answer,
          tolerance: q.tolerance || 0,
          explanation: q.explanation || '',
          normalized_text: norm,
          content_hash: hash,
        };
      }),
    );

    const { error: qErr } = await sb.from('questions').insert(qInserts);
    if (qErr) {
      await sb.from('papers').delete().eq('id', paper.id);
      throw new Error(qErr.message);
    }

    return {
      paperId: Number(paper.id),
      examId: parsed.metadata.examId,
      totalQuestions: parsed.metadata.totalQuestions,
      totalMarks: parsed.metadata.totalMarks,
      warnings: parsed.warnings,
      duplicates: [],
    };
  },

  async updatePaper(id: number, updates: PaperScheduleOptions & { sundayDate?: string; syllabus?: string }) {
    const sb = requireClient();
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

    const { error } = await sb.from('papers').update(payload).eq('id', id);
    if (error) throw new Error(error.message);
    return { updated: true };
  },

  async deletePaper(id: number) {
    const sb = requireClient();
    const { error } = await sb.from('papers').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return { deleted: true };
  },

  async getLeaderboard(paperId: number): Promise<LeaderboardEntry[]> {
    const sb = requireClient();
    const { data, error } = await sb.rpc('paper_leaderboard', { p_paper_id: paperId });
    if (error) throw new Error(error.message);
    return (data || []).map((r: any) => ({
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
  },

  async startAttempt(params: {
    paperId: number;
    shuffleOptions?: boolean;
    shuffleQuestions?: boolean;
    seed?: number | null;
    strictMode?: boolean;
  }) {
    const sb = requireClient();
    const current = getStoredStudent();
    if (!current) throw new Error('Please enter your Name and Registration No before starting an exam.');

    await this.upsertStudent(current);

    const { data: paper, error: pErr } = await sb.from('papers').select('*').eq('id', params.paperId).single();
    if (pErr || !paper) throw new Error(pErr?.message || 'Paper not found.');

    if (paper.is_scheduled && paper.scheduled_start_at) {
      const serverTime = await this.getServerTime();
      const unlockMs = Date.parse(paper.scheduled_start_at);
      if (Number.isFinite(unlockMs) && serverTime.ms < unlockMs) {
        throw new Error('This scheduled exam has not unlocked yet.');
      }
    }

    const { data: qRows, error: qErr } = await sb
      .from('questions')
      .select('*')
      .eq('paper_id', paper.id)
      .order('order_index', { ascending: true });
    if (qErr) throw new Error(qErr.message);

    const questions = (qRows || []).map(hydrateSbQuestion);
    const ordering = buildAttemptOrderClient(questions, {
      seed: params.seed ?? null,
      shuffleOptions: Boolean(params.shuffleOptions),
      shuffleQuestions: params.shuffleQuestions !== false,
    });

    const isTimed = paper.is_timed === undefined ? true : Boolean(paper.is_timed);
    const strictMode = params.strictMode !== undefined ? Boolean(params.strictMode) : Boolean(paper.strict_mode);
    const initResponses: Record<string, { status: QuestionStatus; response: string; timeSpent: number }> = {};
    ordering.entries.forEach((e, idx) => {
      initResponses[e.originalQuestionId] = {
        status: idx === 0 ? 'not_answered' : 'not_visited',
        response: '',
        timeSpent: 0,
      };
    });

    const { data: attempt, error: aErr } = await sb
      .from('attempts')
      .insert({
        student_reg_no: normalizeRegNo(current.regNo),
        student_name: current.displayName.trim(),
        paper_id: paper.id,
        status: 'in_progress',
        shuffle_seed: ordering.seed,
        shuffle_options: ordering.shuffleOptions,
        question_order_json: ordering.entries,
        current_question_index: 0,
        remaining_seconds: isTimed ? Math.max(60, Math.round(paper.duration_minutes * 60)) : 0,
        is_timed: isTimed,
        strict_mode: strictMode,
        max_score: paper.total_marks,
        responses_json: initResponses,
        question_timings_json: {},
        violation_count: 0,
        violation_logs_json: [],
      })
      .select()
      .single();

    if (aErr || !attempt) throw new Error(aErr?.message || 'Failed to start attempt.');

    return {
      attemptId: Number(attempt.id),
      examId: paper.exam_id,
      shuffleSeed: ordering.seed,
      shuffleOptions: ordering.shuffleOptions,
    };
  },

  async getAttempt(attemptId: number): Promise<AttemptPayload> {
    const sb = requireClient();
    const current = getStoredStudent();
    const { data: attempt, error: aErr } = await sb.from('attempts').select('*').eq('id', attemptId).single();
    if (aErr || !attempt) throw new Error(aErr?.message || 'Attempt not found.');

    if (
      current &&
      attempt.student_reg_no &&
      normalizeRegNo(attempt.student_reg_no) !== normalizeRegNo(current.regNo)
    ) {
      throw new Error('This attempt belongs to a different Registration No.');
    }

    const [{ data: paper }, { data: qRows }] = await Promise.all([
      sb.from('papers').select('*').eq('id', attempt.paper_id).single(),
      sb.from('questions').select('*').eq('paper_id', attempt.paper_id),
    ]);

    const qMap = new Map((qRows || []).map((r: any) => [r.orig_id, hydrateSbQuestion(r)]));
    const orderEntries: OrderEntry[] = Array.isArray(attempt.question_order_json) ? attempt.question_order_json : [];
    const responsesMap = (attempt.responses_json || {}) as Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
    const sections: string[] = [];

    const questions = orderEntries.map((entry) => {
      const q = qMap.get(entry.originalQuestionId)!;
      if (!sections.includes(entry.section)) sections.push(entry.section);
      const displayOptions: Record<string, string> = {};
      if (q.type === 'MCQ' || q.type === 'MSQ') {
        for (const disp of ['A', 'B', 'C', 'D']) {
          const orig = entry.optionMap ? entry.optionMap[disp] : disp;
          displayOptions[disp] = q.options[orig] ?? '';
        }
      }
      const st = responsesMap[q.id] || { status: 'not_visited' as QuestionStatus, response: '', timeSpent: 0 };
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
    });

    return {
      attemptId: Number(attempt.id),
      paperId: Number(paper.id),
      examId: paper.exam_id,
      sundayDate: paper.sunday_date,
      targetExam: paper.target_exam,
      syllabus: paper.syllabus,
      durationMinutes: paper.duration_minutes,
      totalQuestions: paper.total_questions,
      totalMarks: Number(paper.total_marks),
      status: attempt.status,
      shuffleSeed: Number(attempt.shuffle_seed),
      shuffleOptions: Boolean(attempt.shuffle_options),
      isTimed: attempt.is_timed === undefined ? true : Boolean(attempt.is_timed),
      strictMode: Boolean(attempt.strict_mode),
      currentQuestionIndex: attempt.current_question_index || 0,
      remainingSeconds: attempt.remaining_seconds || 0,
      elapsedSeconds: attempt.time_taken_sec || 0,
      violationCount: attempt.violation_count || 0,
      violationLogs: Array.isArray(attempt.violation_logs_json) ? attempt.violation_logs_json : [],
      submissionReason: (attempt.submission_reason || 'MANUAL') as SubmissionReason,
      startedAt: attempt.started_at,
      submittedAt: attempt.submitted_at,
      sections,
      questions,
    };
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
    const sb = requireClient();
    const update: Record<string, any> = {};
    if (typeof payload.remainingSeconds === 'number') update.remaining_seconds = Math.max(0, Math.round(payload.remainingSeconds));
    if (typeof payload.elapsedSeconds === 'number') update.time_taken_sec = Math.max(0, Math.round(payload.elapsedSeconds));
    if (typeof payload.currentQuestionIndex === 'number') update.current_question_index = Math.max(0, Math.round(payload.currentQuestionIndex));
    if (typeof payload.violationCount === 'number') update.violation_count = Math.max(0, Math.round(payload.violationCount));
    if (Array.isArray(payload.violationLogs)) update.violation_logs_json = payload.violationLogs;
    if (payload.responses) {
      update.responses_json = payload.responses;
      const timings: Record<string, number> = {};
      for (const [k, v] of Object.entries(payload.responses)) timings[k] = v.timeSpent || 0;
      update.question_timings_json = timings;
    }
    const { error } = await sb.from('attempts').update(update).eq('id', attemptId).eq('status', 'in_progress');
    if (error) throw new Error(error.message);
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
    const sb = requireClient();
    const { data: attempt, error: aErr } = await sb.from('attempts').select('*').eq('id', attemptId).single();
    if (aErr || !attempt) throw new Error(aErr?.message || 'Attempt not found.');
    if (attempt.status === 'completed') return { attemptId, summary: null };

    const { data: qRows } = await sb.from('questions').select('*').eq('paper_id', attempt.paper_id);
    const questions = (qRows || []).map(hydrateSbQuestion);
    const orderEntries: OrderEntry[] = Array.isArray(attempt.question_order_json) ? attempt.question_order_json : [];
    const responsesMap = payload.responses || attempt.responses_json || {};

    const evaluated = evaluateAttemptClient(questions, orderEntries, responsesMap);
    const s = evaluated.summary;
    const timings: Record<string, number> = {};
    for (const pq of evaluated.perQuestion) timings[pq.originalQuestionId] = pq.timeSpent;

    const { error: uErr } = await sb
      .from('attempts')
      .update({
        status: 'completed',
        submitted_at: new Date().toISOString(),
        submission_reason: payload.submissionReason || 'MANUAL',
        remaining_seconds: typeof payload.remainingSeconds === 'number' ? Math.max(0, Math.round(payload.remainingSeconds)) : attempt.remaining_seconds,
        total_score: s.rawScore,
        max_score: s.maxScore,
        score_percent: s.scorePercent,
        accuracy: s.accuracyPercent,
        attempt_rate: s.attemptRatePercent,
        correct_count: s.correctCount,
        wrong_count: s.wrongCount,
        unattempted_count: s.unattemptedCount,
        negative_marks_lost: s.negativeMarksLost,
        time_taken_sec: Math.round(s.totalTimeSeconds || payload.elapsedSeconds || 0),
        violation_count: typeof payload.violationCount === 'number' ? payload.violationCount : (attempt.violation_count || 0),
        violation_logs_json: Array.isArray(payload.violationLogs) ? payload.violationLogs : (attempt.violation_logs_json || []),
        responses_json: responsesMap,
        question_timings_json: timings,
      })
      .eq('id', attemptId);

    if (uErr) throw new Error(uErr.message);
    return { attemptId, summary: s };
  },

  async getReview(attemptId: number): Promise<ReviewPayload> {
    const sb = requireClient();
    const current = getStoredStudent();
    if (!current) {
      throw new Error('Please enter your Name and Registration No to view your attempt review.');
    }

    const { data: attempt, error: aErr } = await sb
      .from('attempts')
      .select('*')
      .eq('id', attemptId)
      .eq('student_reg_no', normalizeRegNo(current.regNo))
      .maybeSingle();

    if (aErr) throw new Error(aErr.message);
    if (!attempt) {
      throw new Error('Attempt not found for your Registration No.');
    }

    const [{ data: paper }, { data: qRows }] = await Promise.all([
      sb.from('papers').select('*').eq('id', attempt.paper_id).single(),
      sb.from('questions').select('*').eq('paper_id', attempt.paper_id),
    ]);

    const questions = (qRows || []).map(hydrateSbQuestion);
    const qMap = new Map(questions.map((q) => [q.id, q]));
    const orderEntries: OrderEntry[] = Array.isArray(attempt.question_order_json) ? attempt.question_order_json : [];
    const responsesMap = (attempt.responses_json || {}) as Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;
    const evaluated = evaluateAttemptClient(questions, orderEntries, responsesMap);
    const evalMap = new Map(evaluated.perQuestion.map((p) => [p.originalQuestionId, p]));

    const items = orderEntries.map((entry) => {
      const q = qMap.get(entry.originalQuestionId)!;
      const ev = evalMap.get(q.id)!;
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
    });

    return {
      attempt: {
        id: Number(attempt.id),
        paperId: Number(paper.id),
        examId: paper.exam_id,
        sundayDate: paper.sunday_date,
        targetExam: paper.target_exam,
        syllabus: paper.syllabus,
        durationMinutes: paper.duration_minutes,
        shuffleSeed: Number(attempt.shuffle_seed),
        shuffleOptions: Boolean(attempt.shuffle_options),
        isTimed: attempt.is_timed === undefined ? true : Boolean(attempt.is_timed),
        strictMode: Boolean(attempt.strict_mode),
        submissionReason: (attempt.submission_reason || 'MANUAL') as SubmissionReason,
        violationCount: attempt.violation_count || 0,
        violationLogs: Array.isArray(attempt.violation_logs_json) ? attempt.violation_logs_json : [],
        startedAt: attempt.started_at,
        submittedAt: attempt.submitted_at,
        rawScore: Number(attempt.total_score ?? 0),
        maxScore: Number(attempt.max_score ?? 0),
        scorePercent: Number(attempt.score_percent ?? 0),
        accuracyPercent: Number(attempt.accuracy ?? 0),
        attemptRatePercent: Number(attempt.attempt_rate ?? 0),
        correctCount: attempt.correct_count || 0,
        wrongCount: attempt.wrong_count || 0,
        unattemptedCount: attempt.unattempted_count || 0,
        negativeMarksLost: Number(attempt.negative_marks_lost ?? 0),
        totalTimeSeconds: attempt.time_taken_sec || 0,
        totalQuestions: orderEntries.length,
      },
      items,
    };
  },

  async deleteAttempt(attemptId: number) {
    const sb = requireClient();
    const current = getStoredStudent();
    if (!current) throw new Error('Student identity required.');
    const { error } = await sb
      .from('attempts')
      .delete()
      .eq('id', attemptId)
      .eq('student_reg_no', normalizeRegNo(current.regNo));
    if (error) throw new Error(error.message);
    return { deleted: true };
  },

  async getAnalytics(): Promise<AnalyticsPayload> {
    const sb = requireClient();
    const current = getStoredStudent();

    // If no student identified yet on this PC, return empty personal analytics cleanly
    if (!current) {
      return {
        kpis: {
          totalTests: 0,
          avgScorePercent: 0,
          bestScorePercent: 0,
          bestScoreRaw: 0,
          bestScoreMax: 0,
          bestExamId: null,
          overallAccuracyPercent: 0,
          avgTimePerQuestion: 0,
          totalNegativeMarksLost: 0,
          totalCorrect: 0,
          totalWrong: 0,
          totalUnattempted: 0,
        },
        growthSeries: [],
        topics: [],
        byType: ['MCQ', 'MSQ', 'NAT'].map((t) => ({
          type: t as QuestionType,
          total: 0,
          attempted: 0,
          correct: 0,
          wrong: 0,
          marksEarned: 0,
          marksPossible: 0,
          accuracyPercent: 0,
          avgTime: 0,
        })),
        speedAccuracyPoints: [],
        history: [],
      };
    }

    const { data: attempts, error } = await sb
      .from('attempts')
      .select('*, papers:paper_id(exam_id, sunday_date, target_exam, syllabus, total_questions)')
      .eq('student_reg_no', normalizeRegNo(current.regNo))
      .eq('status', 'completed')
      .order('submitted_at', { ascending: true });
    if (error) throw new Error(error.message);

    const list = attempts || [];
    const paperIds = [...new Set(list.map((a: any) => a.paper_id))];
    const qByPaper = new Map<number, ParsedQuestionPreview[]>();
    if (paperIds.length > 0) {
      const { data: qRows } = await sb.from('questions').select('*').in('paper_id', paperIds);
      for (const r of qRows || []) {
        const arr = qByPaper.get(r.paper_id) || [];
        arr.push(hydrateSbQuestion(r));
        qByPaper.set(r.paper_id, arr);
      }
    }

    let bestScorePercent = 0, bestScoreRaw = 0, bestScoreMax = 0, bestExamId: string | null = null;
    let totalCorrect = 0, totalWrong = 0, totalUnattempted = 0, totalNegLost = 0, totalTimeSec = 0, totalQAll = 0;

    const topicAgg = new Map<string, any>();
    const typeAgg = new Map<string, any>(['MCQ', 'MSQ', 'NAT'].map((t) => [t, { type: t, total: 0, attempted: 0, correct: 0, wrong: 0, marksEarned: 0, marksPossible: 0, timeTotal: 0 }]));
    const scatter: AnalyticsPayload['speedAccuracyPoints'] = [];

    const history = list.map((a: any, idx: number) => {
      const p = a.papers || {};
      totalCorrect += a.correct_count || 0;
      totalWrong += a.wrong_count || 0;
      totalUnattempted += a.unattempted_count || 0;
      totalNegLost += Number(a.negative_marks_lost || 0);
      totalTimeSec += a.time_taken_sec || 0;
      totalQAll += p.total_questions || 0;
      if ((a.score_percent ?? -999) >= bestScorePercent || idx === 0) {
        bestScorePercent = Number(a.score_percent ?? 0);
        bestScoreRaw = Number(a.total_score ?? 0);
        bestScoreMax = Number(a.max_score ?? 0);
        bestExamId = p.exam_id || null;
      }

      const qs = qByPaper.get(a.paper_id) || [];
      const orderEntries: OrderEntry[] = Array.isArray(a.question_order_json) ? a.question_order_json : [];
      const evaluated = evaluateAttemptClient(qs, orderEntries, a.responses_json || {});
      const qMap = new Map(qs.map((q) => [q.id, q]));

      for (const pq of evaluated.perQuestion) {
        const q = qMap.get(pq.originalQuestionId);
        if (!q) continue;
        const tp = topicAgg.get(q.topic) || { topic: q.topic, total: 0, attempted: 0, correct: 0, wrong: 0, marksEarned: 0, marksPossible: 0, timeTotal: 0 };
        const ty = typeAgg.get(q.type);
        tp.total++; tp.marksPossible += q.marks; tp.timeTotal += pq.timeSpent;
        if (ty) { ty.total++; ty.marksPossible += q.marks; ty.timeTotal += pq.timeSpent; }
        if (pq.result !== 'unattempted') {
          tp.attempted++; tp.marksEarned += pq.marksAwarded;
          if (ty) { ty.attempted++; ty.marksEarned += pq.marksAwarded; }
          if (pq.result === 'correct') { tp.correct++; if (ty) ty.correct++; }
          else { tp.wrong++; if (ty) ty.wrong++; }
          scatter.push({
            attemptId: Number(a.id),
            examId: p.exam_id || '',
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

      const sd = String(p.sunday_date || '');
      return {
        attemptId: Number(a.id),
        paperId: Number(a.paper_id),
        examId: p.exam_id || '',
        sundayDate: sd,
        label: `${sd.slice(5)} (${String(p.exam_id || '').replace(/^SUN_/, '')})`,
        targetExam: p.target_exam || 'GATE DA',
        syllabus: p.syllabus || '',
        submittedAt: a.submitted_at,
        shuffleSeed: Number(a.shuffle_seed),
        shuffleOptions: Boolean(a.shuffle_options),
        submissionReason: (a.submission_reason || 'MANUAL') as SubmissionReason,
        violationCount: a.violation_count || 0,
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
        totalQuestions: p.total_questions || 0,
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
  },

  subscribeToPapers(onChange: () => void): () => void {
    const sb = requireClient();
    const channel = sb
      .channel('sun_gate_papers_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'papers' }, () => onChange())
      .subscribe();

    const poll = window.setInterval(onChange, 15000);
    return () => {
      window.clearInterval(poll);
      sb.removeChannel(channel);
    };
  },
};
