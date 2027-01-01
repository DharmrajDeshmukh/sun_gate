/**
 * Browser-side paper parser, duplicate detector, shuffler, and strict GATE evaluator.
 * Used directly by Shared Supabase Mode so friends need zero extra backend logic.
 */

import type {
  DiagnosticIssue,
  DuplicateFinding,
  ParsedQuestionPreview,
  QuestionStatus,
  QuestionType,
  ValidationReport,
} from '../types';

const VALID_TYPES = new Set<string>(['MCQ', 'MSQ', 'NAT']);
const OPTION_LABELS = ['A', 'B', 'C', 'D'];
const EPS = 1e-9;

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'to', 'for', 'with', 'on', 'at', 'by', 'from', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'that', 'this', 'these', 'those', 'it', 'its', 'as',
  'and', 'or', 'if', 'then', 'than', 'which', 'what', 'when', 'where', 'who', 'how', 'can',
  'will', 'would', 'should', 'following', 'given', 'let', 'find', 'value', 'answer', 'round',
]);

export function parseFractionOrNumber(raw: unknown, fallback = 0): number {
  if (raw === undefined || raw === null) return fallback;
  const cleaned = String(raw).trim();
  if (!cleaned) return fallback;
  const fracMatch = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const num = parseFloat(fracMatch[1]);
    const den = parseFloat(fracMatch[2]);
    if (den !== 0 && Number.isFinite(num) && Number.isFinite(den)) return num / den;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

export function formatNegLabel(negValue: number, type: string, marks: number): string {
  if (type !== 'MCQ' || !negValue || negValue === 0) return '0';
  const absNeg = Math.abs(negValue);
  if (Math.abs(absNeg - 1 / 3) < 0.01) return '-1/3';
  if (Math.abs(absNeg - 2 / 3) < 0.01) return '-2/3';
  if (Math.abs(absNeg - marks / 3) < 0.01) return `-${marks}/3`;
  return `-${Number(absNeg.toFixed(2))}`;
}

export function parseNatRange(ansRaw: unknown, toleranceRaw: unknown = 0) {
  const ans = String(ansRaw ?? '').trim();
  const bracketMatch = ans.match(/^\[\s*([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)\s*\]$/);
  if (bracketMatch) {
    const min = parseFloat(bracketMatch[1]);
    const max = parseFloat(bracketMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      return { valid: true, isRange: true, value: (min + max) / 2, min, max, tolerance: (max - min) / 2 };
    }
  }
  const toMatch = ans.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:to|\.\.)\s*([+-]?\d+(?:\.\d+)?)$/i);
  if (toMatch) {
    const min = parseFloat(toMatch[1]);
    const max = parseFloat(toMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      return { valid: true, isRange: true, value: (min + max) / 2, min, max, tolerance: (max - min) / 2 };
    }
  }
  if (/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(ans)) {
    const value = parseFloat(ans);
    const tol = Math.abs(parseFractionOrNumber(toleranceRaw, 0));
    if (Number.isFinite(value)) {
      return { valid: true, isRange: false, value, min: value - tol, max: value + tol, tolerance: tol };
    }
  }
  return { valid: false, isRange: false, value: NaN, min: NaN, max: NaN, tolerance: 0 };
}

function parseOptionsBlock(optionsRaw: string): Record<string, string> {
  const lines = String(optionsRaw || '').split('\n');
  const options: Record<string, string> = {};
  let currentLabel: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (currentLabel) options[currentLabel] = buffer.join('\n').trim();
    buffer = [];
  };

  for (const line of lines) {
    const optMatch = line.match(/^\s*([A-Da-d])\s*[\)\.\:]\s*(.*)$/);
    if (optMatch && !line.trimStart().startsWith('```')) {
      flush();
      currentLabel = optMatch[1].toUpperCase();
      buffer.push(optMatch[2]);
    } else if (currentLabel) {
      buffer.push(line);
    }
  }
  flush();
  return options;
}

function parseFieldsBlock(blockText: string, multilineKeys: string[] = []): Record<string, string> {
  const lines = blockText.split('\n');
  const fields: Record<string, string> = {};
  let currentKey: string | null = null;
  let buffer: string[] = [];
  let inCodeFence = false;
  const known = new Set([
    ...multilineKeys.map((k) => k.toUpperCase()),
    'ID', 'SECTION', 'TYPE', 'MARKS', 'NEG', 'TOPIC', 'DIFFICULTY', 'TAG', 'QUESTION', 'OPTIONS',
    'ANS', 'TOLERANCE', 'EXPLANATION', 'EXAM_ID', 'SUNDAY_DATE', 'TARGET_EXAM', 'SYLLABUS',
    'TOTAL_QUESTIONS', 'TOTAL_MARKS', 'DURATION_MINUTES',
  ]);

  const flush = () => {
    if (currentKey) fields[currentKey] = buffer.join('\n').trim();
    buffer = [];
  };

  for (const line of lines) {
    if (line.trimStart().startsWith('```')) inCodeFence = !inCodeFence;
    if (!inCodeFence) {
      const kvMatch = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*:\s*(.*)$/);
      if (kvMatch) {
        const key = kvMatch[1].toUpperCase();
        if (known.has(key)) {
          flush();
          currentKey = key;
          if (kvMatch[2] !== '') buffer.push(kvMatch[2]);
          continue;
        }
      }
    }
    if (currentKey) buffer.push(line);
  }
  flush();
  return fields;
}

export function parseSunGatePaperClient(rawInput: string): ValidationReport {
  const errors: DiagnosticIssue[] = [];
  const warnings: DiagnosticIssue[] = [];
  const raw = String(rawInput || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const startMarker = '<<<SUN_GATE_PAPER>>>';
  const endMarker = '<<<END_PAPER>>>';
  const startIdx = raw.indexOf(startMarker);
  const endIdx = raw.indexOf(endMarker);

  if (startIdx === -1) errors.push({ code: 'MISSING_START_MARKER', message: `Missing required start marker: ${startMarker}` });
  if (endIdx === -1) errors.push({ code: 'MISSING_END_MARKER', message: `Missing required end marker: ${endMarker}` });
  if (startIdx !== -1 && endIdx !== -1 && endIdx <= startIdx) {
    errors.push({ code: 'INVALID_MARKER_ORDER', message: `${endMarker} appears before ${startMarker}.` });
  }
  if (errors.length > 0) {
    return { ok: false, metadata: null, questions: [], sections: [], errors, warnings, duplicates: [] };
  }

  const body = raw.slice(startIdx + startMarker.length, endIdx).trim();
  const sectionsRaw: Array<{ kind: 'META' | 'Q' | 'KEY'; text: string }> = [];
  let currentMarker: 'META' | 'Q' | 'KEY' = 'META';
  let currentLines: string[] = [];
  let inFence = false;

  const pushChunk = () => {
    sectionsRaw.push({ kind: currentMarker, text: currentLines.join('\n').trim() });
    currentLines = [];
  };

  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) inFence = !inFence;
    if (!inFence && /^===.*===$/.test(trimmed)) continue;
    if (!inFence && (trimmed === '---Q---' || trimmed === '---KEY---')) {
      pushChunk();
      currentMarker = trimmed === '---Q---' ? 'Q' : 'KEY';
    } else {
      currentLines.push(line);
    }
  }
  pushChunk();

  const metaChunk = sectionsRaw.find((c) => c.kind === 'META')?.text || '';
  const metaFields = parseFieldsBlock(metaChunk, ['SYLLABUS']);

  const metadata = {
    examId: (metaFields.EXAM_ID || '').trim(),
    sundayDate: (metaFields.SUNDAY_DATE || '').trim(),
    targetExam: (metaFields.TARGET_EXAM || 'GATE DA').trim(),
    syllabus: (metaFields.SYLLABUS || 'General').trim(),
    totalQuestions: 0,
    totalMarks: 0,
    durationMinutes: metaFields.DURATION_MINUTES ? Number(metaFields.DURATION_MINUTES) : 60,
  };
  const declaredQ = metaFields.TOTAL_QUESTIONS ? Number(metaFields.TOTAL_QUESTIONS) : null;
  const declaredM = metaFields.TOTAL_MARKS ? Number(metaFields.TOTAL_MARKS) : null;

  if (!metadata.examId) errors.push({ code: 'MISSING_EXAM_ID', message: 'Metadata is missing required EXAM_ID.' });
  if (!metadata.sundayDate) {
    warnings.push({ code: 'MISSING_SUNDAY_DATE', message: 'SUNDAY_DATE is missing; defaulting to today.' });
    metadata.sundayDate = new Date().toISOString().slice(0, 10);
  }
  if (!Number.isFinite(metadata.durationMinutes) || metadata.durationMinutes <= 0) {
    warnings.push({ code: 'INVALID_DURATION', message: 'DURATION_MINUTES invalid; defaulting to 60 minutes.' });
    metadata.durationMinutes = 60;
  }

  const keyMap = new Map<string, { id: string; ansRaw: string; toleranceRaw: string; explanation: string }>();
  sectionsRaw.filter((c) => c.kind === 'KEY').forEach((chunk, i) => {
    const k = parseFieldsBlock(chunk.text, ['EXPLANATION']);
    const id = (k.ID || '').trim();
    if (!id) {
      errors.push({ code: 'KEY_MISSING_ID', message: `Answer key block #${i + 1} is missing ID.` });
      return;
    }
    if (keyMap.has(id)) {
      errors.push({ code: 'DUPLICATE_KEY_ID', message: `Duplicate ---KEY--- entry found for ID "${id}".` });
      return;
    }
    keyMap.set(id, {
      id,
      ansRaw: (k.ANS ?? '').trim(),
      toleranceRaw: (k.TOLERANCE ?? '').trim(),
      explanation: (k.EXPLANATION || '').trim(),
    });
  });

  const seenQIds = new Set<string>();
  const questions: ParsedQuestionPreview[] = [];
  const sectionOrder: string[] = [];

  sectionsRaw.filter((c) => c.kind === 'Q').forEach((chunk, i) => {
    const qf = parseFieldsBlock(chunk.text, ['QUESTION', 'OPTIONS']);
    const id = (qf.ID || '').trim();
    const label = id || `#${i + 1}`;
    if (!id) {
      errors.push({ code: 'Q_MISSING_ID', message: `Question block #${i + 1} is missing ID.` });
      return;
    }
    if (seenQIds.has(id)) {
      errors.push({ code: 'DUPLICATE_Q_ID', message: `Duplicate question ID "${id}" inside the paper.` });
      return;
    }
    seenQIds.add(id);

    const section = (qf.SECTION || 'Core Subject').trim();
    if (!sectionOrder.includes(section)) sectionOrder.push(section);

    const typeRaw = (qf.TYPE || '').trim().toUpperCase();
    if (!VALID_TYPES.has(typeRaw)) {
      errors.push({ code: 'INVALID_TYPE', questionId: id, message: `Question ${label}: invalid TYPE "${qf.TYPE || ''}".` });
    }
    const type = (VALID_TYPES.has(typeRaw) ? typeRaw : 'MCQ') as QuestionType;
    const marks = parseFractionOrNumber(qf.MARKS, 1);
    if (!Number.isFinite(marks) || marks <= 0) {
      errors.push({ code: 'INVALID_MARKS', questionId: id, message: `Question ${label}: MARKS must be positive.` });
    }
    const defaultNeg = type === 'MCQ' ? -(marks / 3) : 0;
    const rawNeg = qf.NEG !== undefined && qf.NEG !== '' ? parseFractionOrNumber(qf.NEG, defaultNeg) : defaultNeg;
    const neg = type === 'MCQ' ? -Math.abs(rawNeg) : 0;

    if (type === 'MCQ' && Math.abs(Math.abs(neg) - marks / 3) > 0.02) {
      warnings.push({ code: 'NON_STANDARD_NEG', questionId: id, message: `Question ${label}: MCQ NEG differs from -${marks}/3.` });
    }

    const questionText = (qf.QUESTION || '').trim();
    if (!questionText) errors.push({ code: 'EMPTY_QUESTION', questionId: id, message: `Question ${label}: empty text.` });

    const options = type === 'NAT' ? {} : parseOptionsBlock(qf.OPTIONS || '');
    if (type === 'MCQ' || type === 'MSQ') {
      const missingOpts = OPTION_LABELS.filter((opt) => !options[opt] || !options[opt].trim());
      if (missingOpts.length > 0) {
        errors.push({ code: 'MALFORMED_OPTIONS', questionId: id, message: `Question ${label}: missing option(s) ${missingOpts.join(', ')}.` });
      }
    }

    const key = keyMap.get(id);
    if (!key) errors.push({ code: 'MISSING_KEY', questionId: id, message: `Question ${label}: missing ---KEY---.` });

    let answer = '';
    let tolerance = 0;
    let explanation = '';
    if (key) {
      explanation = key.explanation;
      if (type === 'MCQ') {
        const cleanAns = key.ansRaw.toUpperCase().replace(/[^A-Z]/g, '');
        if (!OPTION_LABELS.includes(cleanAns) || cleanAns.length !== 1) {
          errors.push({ code: 'INVALID_MCQ_ANS', questionId: id, message: `Question ${label}: invalid MCQ ANS "${key.ansRaw}".` });
        }
        answer = cleanAns;
      } else if (type === 'MSQ') {
        const tokens = key.ansRaw.toUpperCase().split(/[\s,;|]+/).filter(Boolean);
        const letters = tokens.length === 1 && tokens[0].length > 1 ? tokens[0].split('') : tokens;
        const uniq = [...new Set(letters)].sort();
        if (uniq.length === 0 || uniq.some((l) => !OPTION_LABELS.includes(l))) {
          errors.push({ code: 'INVALID_MSQ_ANS', questionId: id, message: `Question ${label}: invalid MSQ ANS "${key.ansRaw}".` });
        }
        answer = uniq.join(',');
      } else {
        const nat = parseNatRange(key.ansRaw, key.toleranceRaw);
        if (!nat.valid) {
          errors.push({ code: 'INVALID_NAT_ANS', questionId: id, message: `Question ${label}: invalid NAT ANS "${key.ansRaw}".` });
        } else {
          if (!nat.isRange && !key.toleranceRaw) {
            warnings.push({ code: 'MISSING_NAT_TOLERANCE', questionId: id, message: `Question ${label}: TOLERANCE omitted; exact match used.` });
          }
          answer = key.ansRaw;
          tolerance = nat.isRange ? 0 : nat.tolerance;
        }
      }
    }

    questions.push({
      id,
      orderIndex: i,
      section,
      type,
      marks,
      neg,
      negLabel: formatNegLabel(neg, type, marks),
      topic: (qf.TOPIC || 'General').trim(),
      difficulty: (qf.DIFFICULTY || 'Medium').trim(),
      tag: (qf.TAG || '').trim(),
      question: questionText,
      options,
      answer,
      tolerance,
      explanation,
    });
  });

  if (questions.length === 0) errors.push({ code: 'NO_QUESTIONS', message: 'Paper contains zero valid ---Q--- blocks.' });

  const totalMarks = Number(questions.reduce((acc, q) => acc + (Number(q.marks) || 0), 0).toFixed(2));
  if (declaredQ !== null && declaredQ !== questions.length) {
    warnings.push({ code: 'COUNT_MISMATCH', message: `TOTAL_QUESTIONS=${declaredQ}, parsed ${questions.length}.` });
  }
  if (declaredM !== null && Math.abs(declaredM - totalMarks) > 0.01) {
    warnings.push({ code: 'MARKS_MISMATCH', message: `TOTAL_MARKS=${declaredM}, sum is ${totalMarks}.` });
  }
  metadata.totalQuestions = questions.length;
  metadata.totalMarks = totalMarks;

  return { ok: errors.length === 0, metadata, questions, sections: sectionOrder, errors, warnings, duplicates: [] };
}

export function normalizeText(text: string, options: Record<string, string> = {}): string {
  const optText = Object.values(options || {}).join(' ');
  return `${text || ''} ${optText}`
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, (b) => b.replace(/```[a-z]*/gi, ' '))
    .replace(/\$\$?/g, ' ')
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Simple FNV-1a fallback for non-secure contexts
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function tokenize(norm: string): string[] {
  return norm.split(' ').filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function cosine(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const fA = new Map<string, number>();
  const fB = new Map<string, number>();
  for (const t of a) fA.set(t, (fA.get(t) || 0) + 1);
  for (const t of b) fB.set(t, (fB.get(t) || 0) + 1);
  let dot = 0, mA = 0, mB = 0;
  for (const [k, v] of fA) {
    mA += v * v;
    dot += v * (fB.get(k) || 0);
  }
  for (const v of fB.values()) mB += v * v;
  const denom = Math.sqrt(mA) * Math.sqrt(mB);
  return denom === 0 ? 0 : dot / denom;
}

export async function detectDuplicatesClient(
  newQuestions: ParsedQuestionPreview[],
  existing: Array<{ examId: string; questionId: string; normalizedText: string; hash: string }>,
  threshold = 0.8,
): Promise<DuplicateFinding[]> {
  const findings: DuplicateFinding[] = [];
  const prepExisting = existing.map((e) => ({ ...e, tokens: tokenize(e.normalizedText) }));
  const seen: Array<{ questionId: string; hash: string; tokens: string[] }> = [];

  for (const q of newQuestions) {
    const norm = normalizeText(q.question, q.options);
    const hash = await sha256Hex(norm);
    const tokens = tokenize(norm);
    let best: DuplicateFinding | null = null;

    for (const eq of prepExisting) {
      if (hash === eq.hash) {
        best = {
          newQuestionId: q.id,
          matchedExamId: eq.examId,
          matchedQuestionId: eq.questionId,
          similarity: 1,
          jaccard: 1,
          cosine: 1,
          matchType: 'EXACT',
          scope: 'DATABASE',
          matchedSnippet: '',
        };
        break;
      }
      const j = jaccard(tokens, eq.tokens);
      const c = cosine(tokens, eq.tokens);
      const s = Math.max(j, c);
      if (s >= threshold && (!best || s > best.similarity)) {
        best = {
          newQuestionId: q.id,
          matchedExamId: eq.examId,
          matchedQuestionId: eq.questionId,
          similarity: Number(s.toFixed(4)),
          jaccard: Number(j.toFixed(4)),
          cosine: Number(c.toFixed(4)),
          matchType: 'NEAR_DUPLICATE',
          scope: 'DATABASE',
          matchedSnippet: '',
        };
      }
    }

    if (!best || best.matchType !== 'EXACT') {
      for (const prev of seen) {
        if (hash === prev.hash) {
          best = {
            newQuestionId: q.id,
            matchedExamId: 'THIS_PAPER',
            matchedQuestionId: prev.questionId,
            similarity: 1,
            jaccard: 1,
            cosine: 1,
            matchType: 'EXACT',
            scope: 'INTRA_PAPER',
            matchedSnippet: '',
          };
          break;
        }
        const j = jaccard(tokens, prev.tokens);
        const c = cosine(tokens, prev.tokens);
        const s = Math.max(j, c);
        if (s >= threshold && (!best || s > best.similarity)) {
          best = {
            newQuestionId: q.id,
            matchedExamId: 'THIS_PAPER',
            matchedQuestionId: prev.questionId,
            similarity: Number(s.toFixed(4)),
            jaccard: Number(j.toFixed(4)),
            cosine: Number(c.toFixed(4)),
            matchType: 'NEAR_DUPLICATE',
            scope: 'INTRA_PAPER',
            matchedSnippet: '',
          };
        }
      }
    }

    if (best) findings.push(best);
    seen.push({ questionId: q.id, hash, tokens });
  }
  return findings;
}

export interface OrderEntry {
  attemptNumber: number;
  originalQuestionId: string;
  section: string;
  optionMap: Record<string, string> | null;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYates<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildAttemptOrderClient(
  questions: Array<{ id: string; section: string; type: QuestionType }>,
  { seed = null, shuffleOptions = false, shuffleQuestions = true }: { seed?: number | null; shuffleOptions?: boolean; shuffleQuestions?: boolean } = {},
) {
  const usedSeed = typeof seed === 'number' && Number.isFinite(seed) ? (seed >>> 0) : (Math.floor(Math.random() * 0xffffffff) >>> 0);
  const rng = mulberry32(usedSeed);
  const sectionOrder: string[] = [];
  const bySection = new Map<string, Array<{ id: string; section: string; type: QuestionType }>>();
  for (const q of questions) {
    if (!bySection.has(q.section)) {
      sectionOrder.push(q.section);
      bySection.set(q.section, []);
    }
    bySection.get(q.section)!.push(q);
  }
  const entries: OrderEntry[] = [];
  let pos = 1;
  for (const sec of sectionOrder) {
    const list = shuffleQuestions ? fisherYates(bySection.get(sec)!, rng) : [...bySection.get(sec)!];
    for (const q of list) {
      let optionMap: Record<string, string> | null = null;
      if (shuffleOptions && (q.type === 'MCQ' || q.type === 'MSQ')) {
        const perm = fisherYates(OPTION_LABELS, rng);
        optionMap = {};
        OPTION_LABELS.forEach((lbl, i) => { optionMap![lbl] = perm[i]; });
      }
      entries.push({ attemptNumber: pos++, originalQuestionId: q.id, section: q.section, optionMap });
    }
  }
  return { seed: usedSeed, shuffleOptions: Boolean(shuffleOptions), sections: sectionOrder, entries };
}

export function remapOrigToDisplay(ans: string, type: QuestionType, optionMap: Record<string, string> | null): string {
  if (!optionMap || (type !== 'MCQ' && type !== 'MSQ')) return ans;
  const rev: Record<string, string> = {};
  for (const [disp, orig] of Object.entries(optionMap)) rev[orig] = disp;
  if (type === 'MCQ') return rev[String(ans).trim().toUpperCase()] || ans;
  return String(ans).toUpperCase().split(',').map((s) => s.trim()).filter(Boolean).map((o) => rev[o] || o).sort().join(',');
}

export function remapDisplayToOrig(resp: string, type: QuestionType, optionMap: Record<string, string> | null): string {
  if (!optionMap || !resp || (type !== 'MCQ' && type !== 'MSQ')) return resp;
  if (type === 'MCQ') return optionMap[String(resp).trim().toUpperCase()] || resp;
  return String(resp).toUpperCase().split(',').map((s) => s.trim()).filter(Boolean).map((d) => optionMap[d] || d).sort().join(',');
}

export function evaluateAttemptClient(
  questions: ParsedQuestionPreview[],
  orderEntries: OrderEntry[],
  responsesByOrigId: Record<string, { status: QuestionStatus; response: string; timeSpent: number }>,
) {
  const qMap = new Map(questions.map((q) => [q.id, q]));
  let rawScore = 0, maxScore = 0, correctCount = 0, wrongCount = 0, unattemptedCount = 0, negativeMarksLost = 0, totalTimeSeconds = 0;

  const perQuestion = orderEntries
    .map((entry) => {
      const q = qMap.get(entry.originalQuestionId);
      if (!q) return null;
      maxScore += Number(q.marks || 0);
      const st = responsesByOrigId[q.id] || { status: 'not_visited' as QuestionStatus, response: '', timeSpent: 0 };
      const counted = (st.status === 'answered' || st.status === 'answered_marked') && String(st.response || '').trim() !== '';
      const officialDisplay = remapOrigToDisplay(q.answer, q.type, entry.optionMap);
      const timeSpent = Math.max(0, Number(st.timeSpent || 0));
      totalTimeSeconds += timeSpent;

      let result: 'correct' | 'wrong' | 'unattempted' = 'unattempted';
      let marksAwarded = 0;
      let negativeLost = 0;
      let userOrig = '';

      if (counted) {
        let isCorrect = false;
        if (q.type === 'MCQ') {
          userOrig = remapDisplayToOrig(st.response, 'MCQ', entry.optionMap);
          isCorrect = userOrig.toUpperCase() === q.answer.trim().toUpperCase();
        } else if (q.type === 'MSQ') {
          userOrig = remapDisplayToOrig(st.response, 'MSQ', entry.optionMap);
          const uSet = [...new Set(userOrig.toUpperCase().split(/[\s,;|]+/).filter(Boolean))].sort();
          const aSet = [...new Set(q.answer.toUpperCase().split(/[\s,;|]+/).filter(Boolean))].sort();
          isCorrect = uSet.length === aSet.length && uSet.every((v, i) => v === aSet[i]);
        } else {
          userOrig = String(st.response).trim();
          const num = Number(userOrig);
          const rng = parseNatRange(q.answer, q.tolerance);
          isCorrect = userOrig !== '' && Number.isFinite(num) && rng.valid && num >= rng.min - EPS && num <= rng.max + EPS;
        }

        if (isCorrect) {
          result = 'correct';
          marksAwarded = q.marks;
          correctCount++;
        } else {
          result = 'wrong';
          wrongCount++;
          if (q.type === 'MCQ') {
            marksAwarded = -(q.marks / 3);
            negativeLost = q.marks / 3;
          }
        }
      } else {
        unattemptedCount++;
      }

      rawScore += marksAwarded;
      negativeMarksLost += negativeLost;

      return {
        originalQuestionId: q.id,
        result,
        counted,
        marksAwarded,
        negativeLost,
        userAnswerDisplay: st.response ? String(st.response).trim() : '',
        userAnswerOriginal: userOrig,
        officialAnswerDisplay: officialDisplay,
        officialAnswerOriginal: q.answer,
        status: st.status,
        timeSpent,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const attemptedCount = correctCount + wrongCount;
  const scorePercent = maxScore > 0 ? (rawScore / maxScore) * 100 : 0;
  const accuracyPercent = attemptedCount > 0 ? (correctCount / attemptedCount) * 100 : 0;
  const attemptRatePercent = orderEntries.length > 0 ? (attemptedCount / orderEntries.length) * 100 : 0;

  return {
    summary: {
      rawScore,
      maxScore,
      scorePercent,
      accuracyPercent,
      attemptRatePercent,
      correctCount,
      wrongCount,
      unattemptedCount,
      attemptedCount,
      totalQuestions: orderEntries.length,
      negativeMarksLost,
      totalTimeSeconds,
    },
    perQuestion,
  };
}
