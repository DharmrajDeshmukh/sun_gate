import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getDb,
  getAllExistingQuestionsForDupCheck,
  hydrateQuestionRow,
  insertPaperWithQuestions,
} from './db.js';
import { parseSunGatePaper } from './parser.js';
import { detectDuplicates } from './duplicateDetector.js';
import { buildAttemptOrder, remapOriginalAnswerToDisplay } from './shuffler.js';
import { evaluateAttempt } from './evaluator.js';
import { SAMPLE_PAPER_RAW } from './samplePaper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);

const db = getDb();
const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'sun_gate', timestamp: new Date().toISOString() });
});

// Synchronized server clock for scheduled exam lobby
app.get('/api/server-time', (_req, res) => {
  const now = new Date();
  res.json({ now: now.toISOString(), ms: now.getTime() });
});

// Registered members list (local mode returns single offline profile)
app.get('/api/members', (_req, res) => {
  res.json([
    {
      regNo: 'LOCAL',
      displayName: 'Local Candidate',
      avatarColor: '#2a6bb5',
      createdAt: new Date().toISOString(),
    },
  ]);
});

// Sample schema template for import UI
app.get('/api/sample-template', (_req, res) => {
  res.json({ raw: SAMPLE_PAPER_RAW });
});

// ---- PAPERS ----

// List all papers chronologically with attempt stats
app.get('/api/papers', (_req, res) => {
  const papers = db.prepare(`
    SELECT * FROM papers
    ORDER BY sunday_date ASC, id ASC
  `).all();

  const statsStmt = db.prepare(`
    SELECT
      COUNT(*) as total_attempts,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_attempts,
      MAX(CASE WHEN status = 'completed' THEN score_percent ELSE NULL END) as best_score_percent,
      MAX(CASE WHEN status = 'completed' THEN raw_score ELSE NULL END) as best_raw_score,
      (SELECT id FROM attempts a2 WHERE a2.paper_id = ? AND a2.status = 'completed' ORDER BY a2.submitted_at DESC, a2.id DESC LIMIT 1) as latest_completed_attempt_id,
      (SELECT id FROM attempts a3 WHERE a3.paper_id = ? AND a3.status = 'in_progress' ORDER BY a3.id DESC LIMIT 1) as active_attempt_id
    FROM attempts
    WHERE paper_id = ?
  `);

  const typeCountsStmt = db.prepare(`
    SELECT type, COUNT(*) as cnt FROM questions WHERE paper_id = ? GROUP BY type
  `);

  const result = papers.map((p) => {
    const st = statsStmt.get(p.id, p.id, p.id);
    const typeRows = typeCountsStmt.all(p.id);
    const typeCounts = { MCQ: 0, MSQ: 0, NAT: 0 };
    for (const tr of typeRows) {
      typeCounts[tr.type] = tr.cnt;
    }

    return {
      id: p.id,
      examId: p.exam_id,
      title: p.title || p.exam_id,
      sundayDate: p.sunday_date,
      targetExam: p.target_exam,
      syllabus: p.syllabus,
      totalQuestions: p.total_questions,
      totalMarks: p.total_marks,
      durationMinutes: p.duration_minutes,
      sections: JSON.parse(p.sections_json || '[]'),
      typeCounts,
      isScheduled: Boolean(p.is_scheduled),
      scheduledStartAt: p.scheduled_start_at || null,
      isTimed: p.is_timed === undefined ? true : Boolean(p.is_timed),
      strictMode: Boolean(p.strict_mode),
      createdBy: 'local',
      createdByName: p.created_by_name || 'Local User',
      canEdit: true,
      createdAt: p.created_at,
      status: (st.completed_attempts || 0) > 0 ? 'Completed' : 'Pending',
      totalAttempts: st.total_attempts || 0,
      completedAttempts: st.completed_attempts || 0,
      bestScorePercent: st.best_score_percent,
      bestRawScore: st.best_raw_score,
      latestCompletedAttemptId: st.latest_completed_attempt_id,
      activeAttemptId: st.active_attempt_id,
    };
  });

  res.json(result);
});

// Get single paper metadata + questions (optionally by DB id or exam_id)
app.get('/api/papers/:idOrExamId', (req, res) => {
  const param = req.params.idOrExamId;
  const paper = /^\d+$/.test(param)
    ? db.prepare('SELECT * FROM papers WHERE id = ?').get(Number(param))
    : db.prepare('SELECT * FROM papers WHERE exam_id = ?').get(param);

  if (!paper) return res.status(404).json({ error: 'Paper not found' });

  const qRows = db.prepare('SELECT * FROM questions WHERE paper_id = ? ORDER BY order_index ASC').all(paper.id);

  res.json({
    id: paper.id,
    examId: paper.exam_id,
    title: paper.title || paper.exam_id,
    sundayDate: paper.sunday_date,
    targetExam: paper.target_exam,
    syllabus: paper.syllabus,
    totalQuestions: paper.total_questions,
    totalMarks: paper.total_marks,
    durationMinutes: paper.duration_minutes,
    sections: JSON.parse(paper.sections_json || '[]'),
    isScheduled: Boolean(paper.is_scheduled),
    scheduledStartAt: paper.scheduled_start_at || null,
    isTimed: paper.is_timed == null ? true : Boolean(paper.is_timed),
    strictMode: Boolean(paper.strict_mode),
    createdByName: paper.created_by_name || 'Local User',
    rawText: paper.raw_text,
    questions: qRows.map(hydrateQuestionRow),
  });
});

// Edit paper scheduling / timer / strict mode metadata
app.put('/api/papers/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM papers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Paper not found.' });

  const {
    title,
    sundayDate,
    syllabus,
    durationMinutes,
    isScheduled,
    scheduledStartAt,
    isTimed,
    strictMode,
  } = req.body || {};

  const nextScheduled = isScheduled === undefined ? existing.is_scheduled : (isScheduled ? 1 : 0);
  const nextStart = nextScheduled ? (scheduledStartAt ?? existing.scheduled_start_at) : null;
  const nextTimed = isTimed === undefined ? existing.is_timed : (isTimed ? 1 : 0);
  const nextStrict = strictMode === undefined ? existing.strict_mode : (strictMode ? 1 : 0);
  const nextDur = durationMinutes !== undefined && Number(durationMinutes) > 0
    ? Math.round(Number(durationMinutes))
    : existing.duration_minutes;

  db.prepare(`
    UPDATE papers
    SET title = ?,
        sunday_date = ?,
        syllabus = ?,
        duration_minutes = ?,
        is_scheduled = ?,
        scheduled_start_at = ?,
        is_timed = ?,
        strict_mode = ?
    WHERE id = ?
  `).run(
    title !== undefined ? String(title).trim() : existing.title,
    sundayDate !== undefined ? String(sundayDate).trim() : existing.sunday_date,
    syllabus !== undefined ? String(syllabus).trim() : existing.syllabus,
    nextDur,
    nextScheduled,
    nextStart,
    nextTimed,
    nextStrict,
    id,
  );

  res.json({ updated: true, id });
});

// Paper leaderboard (local mode shows completed attempts for this paper)
app.get('/api/papers/:id/leaderboard', (req, res) => {
  const id = Number(req.params.id);
  const rows = db.prepare(`
    SELECT
      id,
      raw_score as total_score,
      max_score,
      score_percent,
      accuracy_percent as accuracy,
      total_time_seconds as time_taken_sec,
      submitted_at
    FROM attempts
    WHERE paper_id = ? AND status = 'completed'
    ORDER BY raw_score DESC, accuracy_percent DESC, total_time_seconds ASC
  `).all(id);

  let rank = 1;
  const list = rows.map((r, idx) => {
    if (idx > 0 && (r.total_score !== rows[idx - 1].total_score || r.accuracy !== rows[idx - 1].accuracy)) {
      rank = idx + 1;
    }
    return {
      rank,
      studentName: `Local Attempt #${r.id}`,
      studentRegNo: 'LOCAL',
      avatarColor: '#2a6bb5',
      totalScore: r.total_score ?? 0,
      maxScore: r.max_score ?? 0,
      scorePercent: r.score_percent ?? 0,
      accuracy: r.accuracy ?? 0,
      timeTakenSec: r.time_taken_sec ?? 0,
      submittedAt: r.submitted_at,
    };
  });

  res.json(list);
});

// Parse, validate, and run duplicate detection WITHOUT saving
app.post('/api/papers/validate', (req, res) => {
  const { rawText } = req.body || {};
  if (!rawText || typeof rawText !== 'string') {
    return res.status(400).json({ error: 'rawText is required.' });
  }

  const parsed = parseSunGatePaper(rawText);
  const existingExam = parsed.metadata?.examId
    ? db.prepare('SELECT id FROM papers WHERE exam_id = ?').get(parsed.metadata.examId)
    : null;

  if (existingExam) {
    parsed.errors.push({
      code: 'EXAM_ID_EXISTS',
      message: `A paper with EXAM_ID "${parsed.metadata.examId}" already exists in the library.`,
    });
    parsed.ok = false;
  }

  const existingQuestions = getAllExistingQuestionsForDupCheck(db);
  const duplicates = parsed.questions.length > 0
    ? detectDuplicates(parsed.questions, existingQuestions, 0.8)
    : [];

  res.json({
    ...parsed,
    duplicates,
  });
});

// Import and save paper into SQLite
app.post('/api/papers/import', (req, res) => {
  const {
    rawText,
    title,
    durationMinutes,
    isScheduled = false,
    scheduledStartAt = null,
    isTimed = true,
    strictMode,
    createdByName = 'Local User',
  } = req.body || {};
  if (!rawText || typeof rawText !== 'string') {
    return res.status(400).json({ error: 'rawText is required.' });
  }

  const parsed = parseSunGatePaper(rawText);
  if (!parsed.ok) {
    return res.status(400).json({
      error: 'Paper failed validation checks. Fix all errors before saving.',
      errors: parsed.errors,
      warnings: parsed.warnings,
    });
  }

  const existingExam = db.prepare('SELECT id FROM papers WHERE exam_id = ?').get(parsed.metadata.examId);
  if (existingExam) {
    return res.status(409).json({
      error: `A paper with EXAM_ID "${parsed.metadata.examId}" already exists.`,
    });
  }

  const existingQuestions = getAllExistingQuestionsForDupCheck(db);
  const duplicates = detectDuplicates(parsed.questions, existingQuestions, 0.8);

  try {
    const paperId = insertPaperWithQuestions(db, parsed, rawText, {
      title,
      durationMinutes,
      isScheduled,
      scheduledStartAt,
      isTimed,
      strictMode,
      createdByName,
    });
    res.status(201).json({
      paperId,
      examId: parsed.metadata.examId,
      totalQuestions: parsed.metadata.totalQuestions,
      totalMarks: parsed.metadata.totalMarks,
      warnings: parsed.warnings,
      duplicates,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to save paper.' });
  }
});

// Delete a paper (and cascading questions/attempts)
app.delete('/api/papers/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM papers WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Paper not found.' });
  res.json({ deleted: true, id });
});

// ---- ATTEMPTS ----

// Start a new (shuffled) exam attempt
app.post('/api/attempts/start', (req, res) => {
  const {
    paperId,
    examId,
    shuffleOptions = false,
    shuffleQuestions = true,
    seed = null,
    strictMode,
  } = req.body || {};
  const paper = paperId
    ? db.prepare('SELECT * FROM papers WHERE id = ?').get(Number(paperId))
    : examId
      ? db.prepare('SELECT * FROM papers WHERE exam_id = ?').get(examId)
      : null;

  if (!paper) return res.status(404).json({ error: 'Paper not found.' });

  // Enforce scheduled start lock using server clock
  if (paper.is_scheduled && paper.scheduled_start_at) {
    const unlockMs = Date.parse(paper.scheduled_start_at);
    if (Number.isFinite(unlockMs) && Date.now() < unlockMs) {
      return res.status(423).json({
        error: 'This scheduled exam has not unlocked yet.',
        scheduledStartAt: paper.scheduled_start_at,
      });
    }
  }

  const qRows = db.prepare('SELECT * FROM questions WHERE paper_id = ? ORDER BY order_index ASC').all(paper.id);
  const questions = qRows.map(hydrateQuestionRow);

  const ordering = buildAttemptOrder(questions, {
    seed,
    shuffleOptions: Boolean(shuffleOptions),
    shuffleQuestions: Boolean(shuffleQuestions),
  });

  const isTimed =
    req.body?.isTimed !== undefined
      ? (req.body.isTimed ? 1 : 0)
      : (paper.is_timed == null ? 1 : (paper.is_timed ? 1 : 0));
  const effectiveStrict = strictMode !== undefined ? (strictMode ? 1 : 0) : (paper.strict_mode ? 1 : 0);
  const remainingSeconds = isTimed ? Math.max(60, Math.round(paper.duration_minutes * 60)) : 0;

  const tx = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO attempts (
        paper_id, exam_id, status, shuffle_seed, shuffle_options,
        question_order_json, current_question_index, remaining_seconds, elapsed_seconds,
        is_timed, strict_mode, max_score
      ) VALUES (?, ?, 'in_progress', ?, ?, ?, 0, ?, 0, ?, ?, ?)
    `).run(
      paper.id,
      paper.exam_id,
      ordering.seed,
      ordering.shuffleOptions ? 1 : 0,
      JSON.stringify(ordering.entries),
      remainingSeconds,
      isTimed,
      effectiveStrict,
      paper.total_marks,
    );

    const attemptId = Number(info.lastInsertRowid);
    const insertResp = db.prepare(`
      INSERT INTO attempt_responses (
        attempt_id, original_question_id, attempt_number, status, response, time_spent_seconds
      ) VALUES (?, ?, ?, ?, '', 0)
    `);

    ordering.entries.forEach((entry, idx) => {
      // Q1 starts as not_answered upon visiting, others start as not_visited
      const initStatus = idx === 0 ? 'not_answered' : 'not_visited';
      insertResp.run(attemptId, entry.originalQuestionId, entry.attemptNumber, initStatus);
    });

    return attemptId;
  });

  const attemptId = tx();
  res.status(201).json({
    attemptId,
    examId: paper.exam_id,
    shuffleSeed: ordering.seed,
    shuffleOptions: ordering.shuffleOptions,
  });
});

// Get active attempt payload for the exam UI (NO answers, topics, tags, or explanations leaked!)
app.get('/api/attempts/:id', (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });

  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(attempt.paper_id);
  const qRows = db.prepare('SELECT * FROM questions WHERE paper_id = ?').all(attempt.paper_id);
  const qMap = new Map(qRows.map((r) => [r.question_id, hydrateQuestionRow(r)]));

  const respRows = db.prepare('SELECT * FROM attempt_responses WHERE attempt_id = ?').all(attemptId);
  const respMap = new Map(respRows.map((r) => [r.original_question_id, r]));

  const orderEntries = JSON.parse(attempt.question_order_json || '[]');
  const sections = [];

  const questions = orderEntries.map((entry) => {
    const q = qMap.get(entry.originalQuestionId);
    if (!sections.includes(entry.section)) sections.push(entry.section);

    // Build displayed options (applying optionMap if options were shuffled)
    const displayOptions = {};
    if (q.type === 'MCQ' || q.type === 'MSQ') {
      const labels = ['A', 'B', 'C', 'D'];
      for (const dispLabel of labels) {
        const origLabel = entry.optionMap ? entry.optionMap[dispLabel] : dispLabel;
        displayOptions[dispLabel] = q.options[origLabel] ?? '';
      }
    }

    const r = respMap.get(q.id);
    return {
      attemptNumber: entry.attemptNumber,
      key: entry.originalQuestionId, // opaque internal key
      section: entry.section,
      type: q.type,
      marks: q.marks,
      neg: q.neg,
      negLabel: q.negLabel,
      question: q.question,
      options: displayOptions,
      state: {
        status: r?.status || 'not_visited',
        response: r?.response || '',
        timeSpent: r?.time_spent_seconds || 0,
      },
    };
  });

  res.json({
    attemptId: attempt.id,
    paperId: paper.id,
    examId: paper.exam_id,
    sundayDate: paper.sunday_date,
    targetExam: paper.target_exam,
    syllabus: paper.syllabus,
    durationMinutes: paper.duration_minutes,
    totalQuestions: paper.total_questions,
    totalMarks: paper.total_marks,
    status: attempt.status,
    shuffleSeed: attempt.shuffle_seed,
    shuffleOptions: Boolean(attempt.shuffle_options),
    isTimed: attempt.is_timed === undefined ? true : Boolean(attempt.is_timed),
    strictMode: Boolean(attempt.strict_mode),
    currentQuestionIndex: attempt.current_question_index,
    remainingSeconds: attempt.remaining_seconds,
    elapsedSeconds: attempt.elapsed_seconds || 0,
    violationCount: attempt.violation_count || 0,
    violationLogs: JSON.parse(attempt.violation_logs_json || '[]'),
    submissionReason: attempt.submission_reason || 'MANUAL',
    startedAt: attempt.started_at,
    submittedAt: attempt.submitted_at,
    sections,
    questions,
  });
});

// Save in-progress state (auto-save)
app.put('/api/attempts/:id/progress', (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT id, status FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });
  if (attempt.status === 'completed') {
    return res.status(409).json({ error: 'Attempt is already submitted.' });
  }

  const {
    remainingSeconds,
    elapsedSeconds,
    currentQuestionIndex,
    violationCount,
    violationLogs,
    responses,
  } = req.body || {};

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE attempts
      SET remaining_seconds = COALESCE(?, remaining_seconds),
          elapsed_seconds = COALESCE(?, elapsed_seconds),
          current_question_index = COALESCE(?, current_question_index),
          violation_count = COALESCE(?, violation_count),
          violation_logs_json = COALESCE(?, violation_logs_json)
      WHERE id = ?
    `).run(
      typeof remainingSeconds === 'number' ? Math.max(0, Math.round(remainingSeconds)) : null,
      typeof elapsedSeconds === 'number' ? Math.max(0, Math.round(elapsedSeconds)) : null,
      typeof currentQuestionIndex === 'number' ? Math.max(0, Math.round(currentQuestionIndex)) : null,
      typeof violationCount === 'number' ? Math.max(0, Math.round(violationCount)) : null,
      Array.isArray(violationLogs) ? JSON.stringify(violationLogs) : null,
      attemptId,
    );

    if (responses && typeof responses === 'object') {
      const updateResp = db.prepare(`
        UPDATE attempt_responses
        SET status = ?, response = ?, time_spent_seconds = ?
        WHERE attempt_id = ? AND original_question_id = ?
      `);
      for (const [origId, st] of Object.entries(responses)) {
        if (!st) continue;
        const validStatus = ['not_visited', 'not_answered', 'answered', 'marked', 'answered_marked'].includes(st.status)
          ? st.status
          : 'not_visited';
        updateResp.run(
          validStatus,
          String(st.response ?? ''),
          Math.max(0, Math.round(Number(st.timeSpent || 0))),
          attemptId,
          origId,
        );
      }
    }
  });

  tx();
  res.json({ saved: true });
});

// Submit and strictly evaluate an attempt
app.post('/api/attempts/:id/submit', (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });

  if (attempt.status === 'completed') {
    return res.json({ alreadySubmitted: true, attemptId });
  }

  const {
    remainingSeconds,
    elapsedSeconds,
    submissionReason = 'MANUAL',
    violationCount,
    violationLogs,
    responses,
  } = req.body || {};

  // Persist latest client snapshot before grading
  const respMapForEval = {};
  const existingRows = db.prepare('SELECT * FROM attempt_responses WHERE attempt_id = ?').all(attemptId);
  for (const r of existingRows) {
    respMapForEval[r.original_question_id] = {
      status: r.status,
      response: r.response,
      timeSpent: r.time_spent_seconds,
    };
  }
  if (responses && typeof responses === 'object') {
    for (const [origId, st] of Object.entries(responses)) {
      if (!st) continue;
      respMapForEval[origId] = {
        status: st.status,
        response: String(st.response ?? ''),
        timeSpent: Math.max(0, Math.round(Number(st.timeSpent || 0))),
      };
    }
  }

  const qRows = db.prepare('SELECT * FROM questions WHERE paper_id = ?').all(attempt.paper_id);
  const questions = qRows.map(hydrateQuestionRow);
  const orderEntries = JSON.parse(attempt.question_order_json || '[]');

  const evaluated = evaluateAttempt(questions, orderEntries, respMapForEval);
  const { summary, perQuestion } = evaluated;

  const tx = db.transaction(() => {
    const updateResp = db.prepare(`
      UPDATE attempt_responses
      SET status = ?, response = ?, time_spent_seconds = ?,
          is_correct = ?, marks_awarded = ?, negative_lost = ?,
          user_answer_original = ?, official_answer_display = ?, official_answer_original = ?
      WHERE attempt_id = ? AND original_question_id = ?
    `);

    for (const pq of perQuestion) {
      const isCorrectInt = pq.result === 'correct' ? 1 : pq.result === 'wrong' ? 0 : null;
      updateResp.run(
        pq.status,
        pq.userAnswerDisplay,
        Math.round(pq.timeSpent),
        isCorrectInt,
        pq.marksAwarded,
        pq.negativeLost,
        pq.userAnswerOriginal,
        pq.officialAnswerDisplay,
        pq.officialAnswerOriginal,
        attemptId,
        pq.originalQuestionId,
      );
    }

    db.prepare(`
      UPDATE attempts
      SET status = 'completed',
          submitted_at = datetime('now'),
          remaining_seconds = ?,
          elapsed_seconds = COALESCE(?, elapsed_seconds),
          submission_reason = ?,
          violation_count = COALESCE(?, violation_count),
          violation_logs_json = COALESCE(?, violation_logs_json),
          raw_score = ?,
          max_score = ?,
          score_percent = ?,
          accuracy_percent = ?,
          attempt_rate_percent = ?,
          correct_count = ?,
          wrong_count = ?,
          unattempted_count = ?,
          negative_marks_lost = ?,
          total_time_seconds = ?
      WHERE id = ?
    `).run(
      typeof remainingSeconds === 'number' ? Math.max(0, Math.round(remainingSeconds)) : attempt.remaining_seconds,
      typeof elapsedSeconds === 'number' ? Math.max(0, Math.round(elapsedSeconds)) : null,
      ['MANUAL', 'TIME_UP', 'AUTO_SUBMIT_VIOLATIONS'].includes(submissionReason) ? submissionReason : 'MANUAL',
      typeof violationCount === 'number' ? Math.max(0, Math.round(violationCount)) : null,
      Array.isArray(violationLogs) ? JSON.stringify(violationLogs) : null,
      summary.rawScore,
      summary.maxScore,
      summary.scorePercent,
      summary.accuracyPercent,
      summary.attemptRatePercent,
      summary.correctCount,
      summary.wrongCount,
      summary.unattemptedCount,
      summary.negativeMarksLost,
      Math.round(summary.totalTimeSeconds),
      attemptId,
    );
  });

  tx();
  res.json({ attemptId, summary });
});

// Full review report & solutions for a completed attempt
app.get('/api/attempts/:id/review', (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });
  if (attempt.status !== 'completed') {
    return res.status(400).json({ error: 'Attempt has not been submitted yet.' });
  }

  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(attempt.paper_id);
  const qRows = db.prepare('SELECT * FROM questions WHERE paper_id = ?').all(attempt.paper_id);
  const qMap = new Map(qRows.map((r) => [r.question_id, hydrateQuestionRow(r)]));

  const respRows = db.prepare('SELECT * FROM attempt_responses WHERE attempt_id = ?').all(attemptId);
  const respMap = new Map(respRows.map((r) => [r.original_question_id, r]));

  const orderEntries = JSON.parse(attempt.question_order_json || '[]');

  const items = orderEntries.map((entry) => {
    const q = qMap.get(entry.originalQuestionId);
    const r = respMap.get(q.id);
    const optionMap = entry.optionMap || null;

    const displayOptions = {};
    if (q.type === 'MCQ' || q.type === 'MSQ') {
      for (const dispLabel of ['A', 'B', 'C', 'D']) {
        const origLabel = optionMap ? optionMap[dispLabel] : dispLabel;
        displayOptions[dispLabel] = {
          text: q.options[origLabel] ?? '',
          originalLabel: origLabel,
        };
      }
    }

    const result = r?.is_correct === 1 ? 'correct' : r?.is_correct === 0 ? 'wrong' : 'unattempted';
    const officialDisplay = r?.official_answer_display || remapOriginalAnswerToDisplay(q.answer, q.type, optionMap);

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
      optionMap,
      explanation: q.explanation,
      tolerance: q.tolerance,
      status: r?.status || 'not_visited',
      counted: r?.status === 'answered' || r?.status === 'answered_marked',
      result,
      userAnswerDisplay: r?.response || '',
      userAnswerOriginal: r?.user_answer_original || '',
      officialAnswerDisplay: officialDisplay,
      officialAnswerOriginal: q.answer,
      marksAwarded: r?.marks_awarded ?? 0,
      negativeLost: r?.negative_lost ?? 0,
      timeSpent: r?.time_spent_seconds ?? 0,
    };
  });

  res.json({
    attempt: {
      id: attempt.id,
      paperId: paper.id,
      examId: paper.exam_id,
      sundayDate: paper.sunday_date,
      targetExam: paper.target_exam,
      syllabus: paper.syllabus,
      durationMinutes: paper.duration_minutes,
      shuffleSeed: attempt.shuffle_seed,
      shuffleOptions: Boolean(attempt.shuffle_options),
      isTimed: attempt.is_timed === undefined ? true : Boolean(attempt.is_timed),
      strictMode: Boolean(attempt.strict_mode),
      submissionReason: attempt.submission_reason || 'MANUAL',
      violationCount: attempt.violation_count || 0,
      violationLogs: JSON.parse(attempt.violation_logs_json || '[]'),
      startedAt: attempt.started_at,
      submittedAt: attempt.submitted_at,
      rawScore: attempt.raw_score,
      maxScore: attempt.max_score,
      scorePercent: attempt.score_percent,
      accuracyPercent: attempt.accuracy_percent,
      attemptRatePercent: attempt.attempt_rate_percent,
      correctCount: attempt.correct_count,
      wrongCount: attempt.wrong_count,
      unattemptedCount: attempt.unattempted_count,
      negativeMarksLost: attempt.negative_marks_lost,
      totalTimeSeconds: attempt.total_time_seconds,
      totalQuestions: orderEntries.length,
    },
    items,
  });
});

// Delete an attempt
app.delete('/api/attempts/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM attempts WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Attempt not found.' });
  res.json({ deleted: true, id });
});

// ---- ANALYTICS ----
app.get('/api/analytics', (_req, res) => {
  const completedAttempts = db.prepare(`
    SELECT a.*, p.sunday_date, p.target_exam, p.syllabus, p.total_questions, p.duration_minutes
    FROM attempts a
    JOIN papers p ON p.id = a.paper_id
    WHERE a.status = 'completed'
    ORDER BY p.sunday_date ASC, a.submitted_at ASC, a.id ASC
  `).all();

  const totalTests = completedAttempts.length;

  let avgScorePercent = 0;
  let bestScorePercent = 0;
  let bestScoreRaw = 0;
  let bestScoreMax = 0;
  let bestExamId = null;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalUnattempted = 0;
  let totalNegLost = 0;
  let totalTimeSec = 0;
  let totalQuestionsAttemptedAll = 0;
  let totalQuestionsAll = 0;

  const history = completedAttempts.map((a, idx) => {
    totalCorrect += a.correct_count || 0;
    totalWrong += a.wrong_count || 0;
    totalUnattempted += a.unattempted_count || 0;
    totalNegLost += a.negative_marks_lost || 0;
    totalTimeSec += a.total_time_seconds || 0;
    totalQuestionsAll += a.total_questions || 0;
    totalQuestionsAttemptedAll += (a.correct_count || 0) + (a.wrong_count || 0);

    if ((a.score_percent ?? -999) >= bestScorePercent || idx === 0) {
      bestScorePercent = a.score_percent ?? 0;
      bestScoreRaw = a.raw_score ?? 0;
      bestScoreMax = a.max_score ?? 0;
      bestExamId = a.exam_id;
    }

    return {
      attemptId: a.id,
      paperId: a.paper_id,
      examId: a.exam_id,
      sundayDate: a.sunday_date,
      label: `${a.sunday_date.slice(5)} (${a.exam_id.replace(/^SUN_/, '')})`,
      targetExam: a.target_exam,
      syllabus: a.syllabus,
      submittedAt: a.submitted_at,
      shuffleSeed: a.shuffle_seed,
      shuffleOptions: Boolean(a.shuffle_options),
      submissionReason: a.submission_reason || 'MANUAL',
      violationCount: a.violation_count || 0,
      rawScore: a.raw_score ?? 0,
      maxScore: a.max_score ?? 0,
      scorePercent: a.score_percent ?? 0,
      accuracyPercent: a.accuracy_percent ?? 0,
      attemptRatePercent: a.attempt_rate_percent ?? 0,
      correctCount: a.correct_count ?? 0,
      wrongCount: a.wrong_count ?? 0,
      unattemptedCount: a.unattempted_count ?? 0,
      negativeMarksLost: a.negative_marks_lost ?? 0,
      totalTimeSeconds: a.total_time_seconds ?? 0,
      totalQuestions: a.total_questions ?? 0,
    };
  });

  if (totalTests > 0) {
    avgScorePercent = history.reduce((acc, h) => acc + h.scorePercent, 0) / totalTests;
  }

  const overallAccuracyPercent = totalQuestionsAttemptedAll > 0
    ? (totalCorrect / totalQuestionsAttemptedAll) * 100
    : 0;
  const avgTimePerQuestion = totalQuestionsAll > 0
    ? totalTimeSec / totalQuestionsAll
    : 0;

  // Topic-wise, Type-wise, and Scatter plot data across all completed attempts
  const detailedRows = db.prepare(`
    SELECT
      r.is_correct,
      r.marks_awarded,
      r.negative_lost,
      r.time_spent_seconds,
      r.status,
      r.original_question_id,
      q.topic,
      q.type,
      q.marks,
      q.difficulty,
      a.exam_id,
      a.id as attempt_id,
      p.sunday_date
    FROM attempt_responses r
    JOIN attempts a ON a.id = r.attempt_id
    JOIN papers p ON p.id = a.paper_id
    JOIN questions q ON q.paper_id = a.paper_id AND q.question_id = r.original_question_id
    WHERE a.status = 'completed'
  `).all();

  const topicAgg = new Map();
  const typeAgg = new Map(['MCQ', 'MSQ', 'NAT'].map((t) => [t, {
    type: t,
    total: 0,
    attempted: 0,
    correct: 0,
    wrong: 0,
    marksEarned: 0,
    marksPossible: 0,
    timeTotal: 0,
  }]));
  const speedAccuracyPoints = [];

  for (const row of detailedRows) {
    const tName = row.topic || 'General';
    if (!topicAgg.has(tName)) {
      topicAgg.set(tName, {
        topic: tName,
        total: 0,
        attempted: 0,
        correct: 0,
        wrong: 0,
        marksEarned: 0,
        marksPossible: 0,
        timeTotal: 0,
      });
    }
    const tp = topicAgg.get(tName);
    const ty = typeAgg.get(row.type);

    tp.total++;
    tp.marksPossible += row.marks;
    tp.timeTotal += row.time_spent_seconds || 0;
    if (ty) {
      ty.total++;
      ty.marksPossible += row.marks;
      ty.timeTotal += row.time_spent_seconds || 0;
    }

    if (row.is_correct === 1 || row.is_correct === 0) {
      tp.attempted++;
      tp.marksEarned += row.marks_awarded || 0;
      if (ty) {
        ty.attempted++;
        ty.marksEarned += row.marks_awarded || 0;
      }
      if (row.is_correct === 1) {
        tp.correct++;
        if (ty) ty.correct++;
      } else {
        tp.wrong++;
        if (ty) ty.wrong++;
      }
      speedAccuracyPoints.push({
        attemptId: row.attempt_id,
        examId: row.exam_id,
        questionId: row.original_question_id,
        topic: tName,
        type: row.type,
        difficulty: row.difficulty,
        marks: row.marks,
        timeSpent: row.time_spent_seconds || 0,
        result: row.is_correct === 1 ? 'Correct' : 'Wrong',
        outcomeScore: row.is_correct === 1 ? 1 : 0,
      });
    }
  }

  const topics = [...topicAgg.values()]
    .map((tp) => ({
      ...tp,
      accuracyPercent: tp.attempted > 0 ? (tp.correct / tp.attempted) * 100 : 0,
      avgMarks: tp.total > 0 ? tp.marksEarned / tp.total : 0,
      avgTime: tp.total > 0 ? tp.timeTotal / tp.total : 0,
    }))
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent);

  const byType = [...typeAgg.values()].map((ty) => ({
    ...ty,
    accuracyPercent: ty.attempted > 0 ? (ty.correct / ty.attempted) * 100 : 0,
    avgTime: ty.total > 0 ? ty.timeTotal / ty.total : 0,
  }));

  // Compute linear regression trendline on scorePercent for growth chart
  const n = history.length;
  let trendSlope = 0;
  let trendIntercept = 0;
  if (n >= 2) {
    const sumX = (n * (n - 1)) / 2;
    const sumY = history.reduce((acc, h) => acc + h.scorePercent, 0);
    const sumXY = history.reduce((acc, h, idx) => acc + idx * h.scorePercent, 0);
    const sumX2 = history.reduce((acc, _h, idx) => acc + idx * idx, 0);
    const denom = n * sumX2 - sumX * sumX;
    if (denom !== 0) {
      trendSlope = (n * sumXY - sumX * sumY) / denom;
      trendIntercept = (sumY - trendSlope * sumX) / n;
    }
  } else if (n === 1) {
    trendIntercept = history[0].scorePercent;
  }

  const growthSeries = history.map((h, idx) => ({
    ...h,
    trendScorePercent: Number((trendIntercept + trendSlope * idx).toFixed(2)),
  }));

  res.json({
    kpis: {
      totalTests,
      avgScorePercent,
      bestScorePercent,
      bestScoreRaw,
      bestScoreMax,
      bestExamId,
      overallAccuracyPercent,
      avgTimePerQuestion,
      totalNegativeMarksLost: totalNegLost,
      totalCorrect,
      totalWrong,
      totalUnattempted,
    },
    growthSeries,
    topics,
    byType,
    speedAccuracyPoints,
    history: [...history].reverse(),
  });
});

// Serve built frontend static assets
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API route not found.' });
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send(`
      <html><body style="font-family:sans-serif;padding:40px;line-height:1.6;">
        <h2>sun_gate API is running on port ${PORT}</h2>
        <p>Frontend build not found in <code>dist/</code>. Run <code>npm run build</code> or open the Vite dev server on <code>http://localhost:5173</code>.</p>
      </body></html>
    `);
  });
}

app.listen(PORT, () => {
  console.log(`[sun_gate] Server running at http://localhost:${PORT}`);
});
