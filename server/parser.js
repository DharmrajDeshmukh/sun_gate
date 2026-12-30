/**
 * Strict parser and smart validator for the <<<SUN_GATE_PAPER>>> ... <<<END_PAPER>>> schema.
 */

const VALID_TYPES = new Set(['MCQ', 'MSQ', 'NAT']);
const OPTION_LABELS = ['A', 'B', 'C', 'D'];

export function parseFractionOrNumber(raw, fallback = 0) {
  if (raw === undefined || raw === null) return fallback;
  const cleaned = String(raw).trim();
  if (!cleaned) return fallback;
  const fracMatch = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const num = parseFloat(fracMatch[1]);
    const den = parseFloat(fracMatch[2]);
    if (den !== 0 && Number.isFinite(num) && Number.isFinite(den)) {
      return num / den;
    }
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

export function formatNegLabel(negValue, type, marks) {
  if (type !== 'MCQ' || !negValue || negValue === 0) return '0';
  const absNeg = Math.abs(negValue);
  if (Math.abs(absNeg - 1 / 3) < 0.01) return '-1/3';
  if (Math.abs(absNeg - 2 / 3) < 0.01) return '-2/3';
  if (Math.abs(absNeg - marks / 3) < 0.01) return `-${marks}/3`;
  return `-${Number(absNeg.toFixed(2))}`;
}

export function parseNatRange(ansRaw, toleranceRaw = 0) {
  const ans = String(ansRaw ?? '').trim();
  // Explicit range formats: "[2.4, 2.6]", "2.4 to 2.6", "2.4..2.6"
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
  // Standard single numeric value + tolerance
  if (/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(ans)) {
    const value = parseFloat(ans);
    const tol = Math.abs(parseFractionOrNumber(toleranceRaw, 0));
    if (Number.isFinite(value)) {
      return { valid: true, isRange: false, value, min: value - tol, max: value + tol, tolerance: tol };
    }
  }
  return { valid: false, isRange: false, value: NaN, min: NaN, max: NaN, tolerance: 0 };
}

function parseOptionsBlock(optionsRaw) {
  const lines = String(optionsRaw || '').split('\n');
  const options = {};
  let currentLabel = null;
  let buffer = [];

  const flush = () => {
    if (currentLabel) {
      options[currentLabel] = buffer.join('\n').trim();
    }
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

function parseFieldsBlock(blockText, multilineKeys = []) {
  const lines = blockText.split('\n');
  const fields = {};
  let currentKey = null;
  let buffer = [];
  let inCodeFence = false;

  const multilineSet = new Set(multilineKeys.map((k) => k.toUpperCase()));

  const flush = () => {
    if (currentKey) {
      fields[currentKey] = buffer.join('\n').trim();
    }
    buffer = [];
  };

  for (const line of lines) {
    if (line.trimStart().startsWith('```')) {
      inCodeFence = !inCodeFence;
    }

    if (!inCodeFence) {
      const kvMatch = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*:\s*(.*)$/);
      if (kvMatch) {
        const key = kvMatch[1].toUpperCase();
        // Inside multiline keys like QUESTION/OPTIONS/EXPLANATION, only break on known schema keys
        const isKnownKey = multilineSet.has(key) ||
          ['ID', 'SECTION', 'TYPE', 'MARKS', 'NEG', 'TOPIC', 'DIFFICULTY', 'TAG', 'QUESTION', 'OPTIONS',
            'ANS', 'TOLERANCE', 'EXPLANATION', 'EXAM_ID', 'SUNDAY_DATE', 'TARGET_EXAM', 'SYLLABUS',
            'TOTAL_QUESTIONS', 'TOTAL_MARKS', 'DURATION_MINUTES'].includes(key);

        if (isKnownKey) {
          flush();
          currentKey = key;
          if (kvMatch[2] !== '') {
            buffer.push(kvMatch[2]);
          }
          continue;
        }
      }
    }

    if (currentKey) {
      buffer.push(line);
    }
  }
  flush();

  return fields;
}

export function parseSunGatePaper(rawInput) {
  const errors = [];
  const warnings = [];
  const raw = String(rawInput || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const startMarker = '<<<SUN_GATE_PAPER>>>';
  const endMarker = '<<<END_PAPER>>>';
  const startIdx = raw.indexOf(startMarker);
  const endIdx = raw.indexOf(endMarker);

  if (startIdx === -1) {
    errors.push({ code: 'MISSING_START_MARKER', message: `Missing required start marker: ${startMarker}` });
  }
  if (endIdx === -1) {
    errors.push({ code: 'MISSING_END_MARKER', message: `Missing required end marker: ${endMarker}` });
  }
  if (startIdx !== -1 && endIdx !== -1 && endIdx <= startIdx) {
    errors.push({ code: 'INVALID_MARKER_ORDER', message: `${endMarker} appears before ${startMarker}.` });
  }

  if (errors.length > 0) {
    return { ok: false, metadata: null, questions: [], sections: [], errors, warnings };
  }

  const body = raw.slice(startIdx + startMarker.length, endIdx).trim();

  // Split by ---Q--- and ---KEY--- markers outside code fences
  const sectionsRaw = [];
  const lines = body.split('\n');
  let currentMarker = 'META';
  let currentLines = [];
  let inFence = false;

  const pushChunk = () => {
    sectionsRaw.push({ kind: currentMarker, text: currentLines.join('\n').trim() });
    currentLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
    }
    if (!inFence && /^===.*===$/.test(trimmed)) {
      // Ignore section divider headers like === QUESTIONS === or === ANSWER_KEY ===
      continue;
    }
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
    declaredTotalQuestions: metaFields.TOTAL_QUESTIONS ? Number(metaFields.TOTAL_QUESTIONS) : null,
    declaredTotalMarks: metaFields.TOTAL_MARKS ? Number(metaFields.TOTAL_MARKS) : null,
    durationMinutes: metaFields.DURATION_MINUTES ? Number(metaFields.DURATION_MINUTES) : 60,
  };

  if (!metadata.examId) {
    errors.push({ code: 'MISSING_EXAM_ID', message: 'Metadata is missing required EXAM_ID.' });
  }
  if (!metadata.sundayDate) {
    warnings.push({ code: 'MISSING_SUNDAY_DATE', message: 'SUNDAY_DATE is missing; defaulting to today.' });
    metadata.sundayDate = new Date().toISOString().slice(0, 10);
  }
  if (!Number.isFinite(metadata.durationMinutes) || metadata.durationMinutes <= 0) {
    warnings.push({ code: 'INVALID_DURATION', message: 'DURATION_MINUTES invalid; defaulting to 60 minutes.' });
    metadata.durationMinutes = 60;
  }

  // Parse question blocks
  const qChunks = sectionsRaw.filter((c) => c.kind === 'Q');
  const keyChunks = sectionsRaw.filter((c) => c.kind === 'KEY');

  const keyMap = new Map();
  for (let i = 0; i < keyChunks.length; i++) {
    const kFields = parseFieldsBlock(keyChunks[i].text, ['EXPLANATION']);
    const id = (kFields.ID || '').trim();
    if (!id) {
      errors.push({ code: 'KEY_MISSING_ID', message: `Answer key block #${i + 1} is missing ID.` });
      continue;
    }
    if (keyMap.has(id)) {
      errors.push({ code: 'DUPLICATE_KEY_ID', message: `Duplicate ---KEY--- entry found for ID "${id}".` });
      continue;
    }
    keyMap.set(id, {
      id,
      ansRaw: (kFields.ANS ?? '').trim(),
      toleranceRaw: (kFields.TOLERANCE ?? '').trim(),
      explanation: (kFields.EXPLANATION || '').trim(),
    });
  }

  const seenQIds = new Set();
  const questions = [];
  const sectionOrder = [];

  for (let i = 0; i < qChunks.length; i++) {
    const qFields = parseFieldsBlock(qChunks[i].text, ['QUESTION', 'OPTIONS']);
    const id = (qFields.ID || '').trim();
    const label = id || `#${i + 1}`;

    if (!id) {
      errors.push({ code: 'Q_MISSING_ID', message: `Question block #${i + 1} is missing ID.` });
      continue;
    }
    if (seenQIds.has(id)) {
      errors.push({ code: 'DUPLICATE_Q_ID', message: `Duplicate question ID "${id}" inside the paper.` });
      continue;
    }
    seenQIds.add(id);

    const section = (qFields.SECTION || 'Core Subject').trim();
    if (!sectionOrder.includes(section)) {
      sectionOrder.push(section);
    }

    const type = (qFields.TYPE || '').trim().toUpperCase();
    if (!VALID_TYPES.has(type)) {
      errors.push({
        code: 'INVALID_TYPE',
        questionId: id,
        message: `Question ${label}: invalid TYPE "${qFields.TYPE || ''}". Must be MCQ, MSQ, or NAT.`,
      });
    }

    const marks = parseFractionOrNumber(qFields.MARKS, 1);
    if (!Number.isFinite(marks) || marks <= 0) {
      errors.push({
        code: 'INVALID_MARKS',
        questionId: id,
        message: `Question ${label}: MARKS must be a positive number.`,
      });
    }

    const defaultNeg = type === 'MCQ' ? -(marks / 3) : 0;
    const rawNeg = qFields.NEG !== undefined && qFields.NEG !== '' ? parseFractionOrNumber(qFields.NEG, defaultNeg) : defaultNeg;
    // Normalize negative sign if someone wrote "1/3" instead of "-1/3"
    const neg = type === 'MCQ' ? -Math.abs(rawNeg) : 0;

    if (type === 'MCQ' && Math.abs(Math.abs(neg) - marks / 3) > 0.02) {
      warnings.push({
        code: 'NON_STANDARD_NEG',
        questionId: id,
        message: `Question ${label}: MCQ NEG (${qFields.NEG}) differs from official GATE rule (-${marks}/3). Evaluator enforces official -marks/3.`,
      });
    }
    if ((type === 'MSQ' || type === 'NAT') && qFields.NEG && Math.abs(parseFractionOrNumber(qFields.NEG, 0)) > 0) {
      warnings.push({
        code: 'MSQ_NAT_NEG_IGNORED',
        questionId: id,
        message: `Question ${label}: ${type} has no negative marking in GATE. Ignoring NEG="${qFields.NEG}".`,
      });
    }

    const questionText = (qFields.QUESTION || '').trim();
    if (!questionText) {
      errors.push({
        code: 'EMPTY_QUESTION',
        questionId: id,
        message: `Question ${label}: QUESTION text is empty.`,
      });
    }

    const options = type === 'NAT' ? {} : parseOptionsBlock(qFields.OPTIONS || '');
    if (type === 'MCQ' || type === 'MSQ') {
      const missingOpts = OPTION_LABELS.filter((opt) => !options[opt] || !options[opt].trim());
      if (missingOpts.length > 0) {
        errors.push({
          code: 'MALFORMED_OPTIONS',
          questionId: id,
          message: `Question ${label} (${type}): missing or empty option(s) ${missingOpts.join(', ')}.`,
        });
      }
    }

    const topic = (qFields.TOPIC || 'General').trim();
    const difficulty = (qFields.DIFFICULTY || 'Medium').trim();
    const tag = (qFields.TAG || '').trim();

    if (!qFields.TOPIC) {
      warnings.push({
        code: 'MISSING_TOPIC',
        questionId: id,
        message: `Question ${label}: TOPIC is empty; defaulting to "General".`,
      });
    }

    // Match key entry
    const key = keyMap.get(id);
    if (!key) {
      errors.push({
        code: 'MISSING_KEY',
        questionId: id,
        message: `Question ${label}: no matching ---KEY--- entry found.`,
      });
    }

    let answer = '';
    let tolerance = 0;
    let explanation = '';

    if (key) {
      explanation = key.explanation;
      if (!explanation) {
        warnings.push({
          code: 'MISSING_EXPLANATION',
          questionId: id,
          message: `Question ${label}: explanation is empty.`,
        });
      }

      if (type === 'MCQ') {
        const cleanAns = key.ansRaw.toUpperCase().replace(/[^A-Z]/g, '');
        if (!OPTION_LABELS.includes(cleanAns) || cleanAns.length !== 1) {
          errors.push({
            code: 'INVALID_MCQ_ANS',
            questionId: id,
            message: `Question ${label} (MCQ): invalid ANS "${key.ansRaw}". Must be a single letter A, B, C, or D.`,
          });
        }
        answer = cleanAns;
      } else if (type === 'MSQ') {
        const tokens = key.ansRaw
          .toUpperCase()
          .split(/[\s,;|]+/)
          .filter(Boolean);
        const letters = tokens.length === 1 && tokens[0].length > 1
          ? tokens[0].split('')
          : tokens;
        const uniqueSorted = [...new Set(letters)].sort();
        const invalid = uniqueSorted.filter((l) => !OPTION_LABELS.includes(l));
        if (uniqueSorted.length === 0 || invalid.length > 0) {
          errors.push({
            code: 'INVALID_MSQ_ANS',
            questionId: id,
            message: `Question ${label} (MSQ): invalid ANS "${key.ansRaw}". Use comma-separated A–D (e.g., A,C).`,
          });
        }
        answer = uniqueSorted.join(',');
      } else if (type === 'NAT') {
        const parsedNat = parseNatRange(key.ansRaw, key.toleranceRaw);
        if (!parsedNat.valid) {
          errors.push({
            code: 'INVALID_NAT_ANS',
            questionId: id,
            message: `Question ${label} (NAT): invalid ANS "${key.ansRaw}". Must be a number or range like [2.4, 2.6] or "2.4 to 2.6".`,
          });
        } else {
          if (!parsedNat.isRange && (!key.toleranceRaw || key.toleranceRaw === '')) {
            warnings.push({
              code: 'MISSING_NAT_TOLERANCE',
              questionId: id,
              message: `Question ${label} (NAT): TOLERANCE not specified; exact match (0) will be used.`,
            });
          }
          answer = key.ansRaw;
          tolerance = parsedNat.isRange ? 0 : parsedNat.tolerance;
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
      topic,
      difficulty,
      tag,
      question: questionText,
      options,
      answer,
      tolerance,
      explanation,
    });
  }

  // Check orphan keys
  for (const keyId of keyMap.keys()) {
    if (!seenQIds.has(keyId)) {
      warnings.push({
        code: 'ORPHAN_KEY',
        questionId: keyId,
        message: `---KEY--- entry "${keyId}" has no matching ---Q--- block and will be ignored.`,
      });
    }
  }

  if (questions.length === 0) {
    errors.push({ code: 'NO_QUESTIONS', message: 'Paper contains zero valid ---Q--- question blocks.' });
  }

  const computedTotalMarks = Number(questions.reduce((acc, q) => acc + (Number(q.marks) || 0), 0).toFixed(2));
  if (metadata.declaredTotalQuestions !== null && metadata.declaredTotalQuestions !== questions.length) {
    warnings.push({
      code: 'COUNT_MISMATCH',
      message: `Metadata declares TOTAL_QUESTIONS=${metadata.declaredTotalQuestions}, but parsed ${questions.length} question(s).`,
    });
  }
  if (metadata.declaredTotalMarks !== null && Math.abs(metadata.declaredTotalMarks - computedTotalMarks) > 0.01) {
    warnings.push({
      code: 'MARKS_MISMATCH',
      message: `Metadata declares TOTAL_MARKS=${metadata.declaredTotalMarks}, but sum of parsed question marks is ${computedTotalMarks}.`,
    });
  }

  metadata.totalQuestions = questions.length;
  metadata.totalMarks = computedTotalMarks;

  return {
    ok: errors.length === 0,
    metadata,
    questions,
    sections: sectionOrder,
    errors,
    warnings,
  };
}
