import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSunGatePaper } from './parser.js';
import { computeQuestionHash, normalizeQuestionText } from './duplicateDetector.js';
import { SAMPLE_PAPER_RAW } from './samplePaper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const DB_PATH = path.join(DATA_DIR, 'sun_gate.db');

let dbInstance = null;

function normalizeParams(args) {
  return args.map((v) => {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v;
  });
}

function createSqliteAdapter(filePath) {
  const raw = new DatabaseSync(filePath);

  return {
    pragma(statement) {
      return raw.exec(`PRAGMA ${statement};`);
    },
    exec(sql) {
      return raw.exec(sql);
    },
    prepare(sql) {
      const stmt = raw.prepare(sql);
      return {
        get(...args) {
          return stmt.get(...normalizeParams(args));
        },
        all(...args) {
          return stmt.all(...normalizeParams(args));
        },
        run(...args) {
          const info = stmt.run(...normalizeParams(args));
          return {
            changes: Number(info.changes),
            lastInsertRowid: Number(info.lastInsertRowid),
          };
        },
      };
    },
    transaction(fn) {
      return (...args) => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          const result = fn(...args);
          raw.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            raw.exec('ROLLBACK');
          } catch {
            // ignore rollback error if transaction already closed
          }
          throw err;
        }
      };
    },
    close() {
      return raw.close();
    },
  };
}

export function getDb() {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = createSqliteAdapter(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  seedSamplePaperIfNeeded(db);

  dbInstance = db;
  return db;
}

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS papers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL DEFAULT '',
      sunday_date TEXT NOT NULL,
      target_exam TEXT NOT NULL DEFAULT 'GATE DA',
      syllabus TEXT NOT NULL,
      total_questions INTEGER NOT NULL,
      total_marks REAL NOT NULL,
      duration_minutes INTEGER NOT NULL,
      sections_json TEXT NOT NULL,
      is_scheduled INTEGER NOT NULL DEFAULT 0,
      scheduled_start_at TEXT,
      is_timed INTEGER NOT NULL DEFAULT 1,
      strict_mode INTEGER NOT NULL DEFAULT 0,
      created_by_name TEXT NOT NULL DEFAULT 'Local User',
      raw_text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paper_id INTEGER NOT NULL,
      exam_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      section TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('MCQ', 'MSQ', 'NAT')),
      marks REAL NOT NULL,
      neg REAL NOT NULL DEFAULT 0,
      neg_label TEXT NOT NULL DEFAULT '0',
      topic TEXT NOT NULL,
      difficulty TEXT NOT NULL DEFAULT 'Medium',
      tag TEXT NOT NULL DEFAULT '',
      question_text TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '{}',
      answer TEXT NOT NULL,
      tolerance REAL NOT NULL DEFAULT 0,
      explanation TEXT NOT NULL DEFAULT '',
      normalized_text TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      UNIQUE (paper_id, question_id),
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_questions_hash ON questions(content_hash);
    CREATE INDEX IF NOT EXISTS idx_questions_paper ON questions(paper_id);

    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paper_id INTEGER NOT NULL,
      exam_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('in_progress', 'completed')),
      shuffle_seed INTEGER NOT NULL,
      shuffle_options INTEGER NOT NULL DEFAULT 0,
      question_order_json TEXT NOT NULL,
      current_question_index INTEGER NOT NULL DEFAULT 0,
      remaining_seconds INTEGER NOT NULL,
      elapsed_seconds INTEGER NOT NULL DEFAULT 0,
      is_timed INTEGER NOT NULL DEFAULT 1,
      strict_mode INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      submitted_at TEXT,
      submission_reason TEXT NOT NULL DEFAULT 'MANUAL',
      raw_score REAL,
      max_score REAL,
      score_percent REAL,
      accuracy_percent REAL,
      attempt_rate_percent REAL,
      correct_count INTEGER,
      wrong_count INTEGER,
      unattempted_count INTEGER,
      negative_marks_lost REAL,
      total_time_seconds INTEGER DEFAULT 0,
      violation_count INTEGER NOT NULL DEFAULT 0,
      violation_logs_json TEXT NOT NULL DEFAULT '[]',
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_attempts_paper ON attempts(paper_id);
    CREATE INDEX IF NOT EXISTS idx_attempts_status ON attempts(status);

    CREATE TABLE IF NOT EXISTS attempt_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER NOT NULL,
      original_question_id TEXT NOT NULL,
      attempt_number INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('not_visited', 'not_answered', 'answered', 'marked', 'answered_marked')),
      response TEXT NOT NULL DEFAULT '',
      time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      is_correct INTEGER,
      marks_awarded REAL,
      negative_lost REAL DEFAULT 0,
      user_answer_original TEXT,
      official_answer_display TEXT,
      official_answer_original TEXT,
      UNIQUE (attempt_id, original_question_id),
      FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_responses_attempt ON attempt_responses(attempt_id);
  `);

  // Safe migrations for existing SQLite databases created before upgrades 1-4
  ensureColumn(db, 'papers', 'title', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'papers', 'is_scheduled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'papers', 'scheduled_start_at', 'TEXT');
  ensureColumn(db, 'papers', 'is_timed', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'papers', 'strict_mode', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'papers', 'created_by_name', "TEXT NOT NULL DEFAULT 'Local User'");

  ensureColumn(db, 'attempts', 'elapsed_seconds', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'attempts', 'is_timed', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'attempts', 'strict_mode', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'attempts', 'submission_reason', "TEXT NOT NULL DEFAULT 'MANUAL'");
  ensureColumn(db, 'attempts', 'violation_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'attempts', 'violation_logs_json', "TEXT NOT NULL DEFAULT '[]'");
}

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function insertPaperWithQuestions(db, parsed, rawText, options = {}) {
  const insertPaper = db.prepare(`
    INSERT INTO papers (
      exam_id, title, sunday_date, target_exam, syllabus,
      total_questions, total_marks, duration_minutes, sections_json,
      is_scheduled, scheduled_start_at, is_timed, strict_mode, created_by_name, raw_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertQuestion = db.prepare(`
    INSERT INTO questions (
      paper_id, exam_id, question_id, order_index, section, type,
      marks, neg, neg_label, topic, difficulty, tag,
      question_text, options_json, answer, tolerance, explanation,
      normalized_text, content_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const isScheduled = options.isScheduled ? 1 : 0;
  const scheduledStartAt = isScheduled && options.scheduledStartAt ? String(options.scheduledStartAt) : null;
  const isTimed = options.isTimed === undefined ? 1 : (options.isTimed ? 1 : 0);
  const strictMode = options.strictMode === undefined
    ? (isScheduled ? 1 : 0)
    : (options.strictMode ? 1 : 0);
  const durationMinutes = Number(options.durationMinutes) > 0
    ? Number(options.durationMinutes)
    : parsed.metadata.durationMinutes;
  const title = (options.title || parsed.metadata.examId || '').trim();
  const createdByName = (options.createdByName || 'Local User').trim();

  const tx = db.transaction(() => {
    const info = insertPaper.run(
      parsed.metadata.examId,
      title,
      parsed.metadata.sundayDate,
      parsed.metadata.targetExam,
      parsed.metadata.syllabus,
      parsed.metadata.totalQuestions,
      parsed.metadata.totalMarks,
      durationMinutes,
      JSON.stringify(parsed.sections),
      isScheduled,
      scheduledStartAt,
      isTimed,
      strictMode,
      createdByName,
      rawText,
    );

    const paperId = Number(info.lastInsertRowid);

    for (const q of parsed.questions) {
      const normalized = normalizeQuestionText(q.question, q.options);
      const hash = computeQuestionHash(q.question, q.options);
      insertQuestion.run(
        paperId,
        parsed.metadata.examId,
        q.id,
        q.orderIndex,
        q.section,
        q.type,
        q.marks,
        q.neg,
        q.negLabel,
        q.topic,
        q.difficulty,
        q.tag,
        q.question,
        JSON.stringify(q.options || {}),
        q.answer,
        q.tolerance || 0,
        q.explanation || '',
        normalized,
        hash,
      );
    }

    return paperId;
  });

  return tx();
}

export function seedSamplePaperIfNeeded(db) {
  const existing = db.prepare('SELECT id FROM papers WHERE exam_id = ?').get('SUN_2027_W01_SAMPLE');
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM papers').get();
  if (existing || countRow.cnt > 0) return false;

  const parsed = parseSunGatePaper(SAMPLE_PAPER_RAW);
  if (!parsed.ok) {
    console.error('[sun_gate] Failed to parse seed sample paper:', parsed.errors);
    return false;
  }

  insertPaperWithQuestions(db, parsed, SAMPLE_PAPER_RAW);
  console.log('[sun_gate] Seeded sample Sunday paper: SUN_2027_W01_SAMPLE (6 questions, 9 marks)');
  return true;
}

export function getAllExistingQuestionsForDupCheck(db) {
  const rows = db.prepare(`
    SELECT exam_id, question_id, question_text, options_json, normalized_text, content_hash
    FROM questions
  `).all();

  return rows.map((r) => ({
    examId: r.exam_id,
    questionId: r.question_id,
    question: r.question_text,
    options: JSON.parse(r.options_json || '{}'),
    normalizedText: r.normalized_text,
    hash: r.content_hash,
  }));
}

export function hydrateQuestionRow(row) {
  return {
    id: row.question_id,
    dbId: row.id,
    orderIndex: row.order_index,
    section: row.section,
    type: row.type,
    marks: row.marks,
    neg: row.neg,
    negLabel: row.neg_label,
    topic: row.topic,
    difficulty: row.difficulty,
    tag: row.tag,
    question: row.question_text,
    options: JSON.parse(row.options_json || '{}'),
    answer: row.answer,
    tolerance: row.tolerance,
    explanation: row.explanation,
  };
}
