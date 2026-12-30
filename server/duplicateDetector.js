import crypto from 'node:crypto';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'to', 'for', 'with', 'on', 'at', 'by', 'from', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'that', 'this', 'these', 'those', 'it', 'its', 'as',
  'and', 'or', 'if', 'then', 'than', 'which', 'what', 'when', 'where', 'who', 'how', 'can',
  'will', 'would', 'should', 'following', 'given', 'let', 'find', 'value', 'answer', 'round',
]);

export function normalizeQuestionText(text, options = {}) {
  const optText = options && typeof options === 'object'
    ? Object.values(options).join(' ')
    : '';
  const combined = `${text || ''} ${optText}`;
  return combined
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-z]*/gi, ' '))
    .replace(/\$\$?/g, ' ')
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeQuestionHash(text, options = {}) {
  const normalized = normalizeQuestionText(text, options);
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function tokenize(normalizedText) {
  return normalizedText
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function jaccardSimilarity(tokensA, tokensB) {
  if (tokensA.length === 0 && tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function cosineSimilarity(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const freqA = new Map();
  const freqB = new Map();
  for (const t of tokensA) freqA.set(t, (freqA.get(t) || 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) || 0) + 1);

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (const [term, countA] of freqA) {
    magA += countA * countA;
    const countB = freqB.get(term);
    if (countB) dot += countA * countB;
  }
  for (const countB of freqB.values()) {
    magB += countB * countB;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Checks every question in `newQuestions` against all existing stored questions
 * and against earlier questions inside `newQuestions`.
 * Flags exact (SHA-256) or near-duplicates (> 0.80 similarity).
 */
export function detectDuplicates(newQuestions, existingQuestions = [], threshold = 0.8) {
  const findings = [];

  const preparedExisting = existingQuestions.map((eq) => {
    const normalized = eq.normalizedText || normalizeQuestionText(eq.question, eq.options);
    return {
      examId: eq.examId,
      questionId: eq.questionId,
      hash: eq.hash || computeQuestionHash(eq.question, eq.options),
      tokens: tokenize(normalized),
      snippet: String(eq.question || '').slice(0, 140),
    };
  });

  const seenInPaper = [];

  for (const nq of newQuestions) {
    const normalized = normalizeQuestionText(nq.question, nq.options);
    const hash = computeQuestionHash(nq.question, nq.options);
    const tokens = tokenize(normalized);

    let bestMatch = null;

    // Compare against stored DB questions
    for (const eq of preparedExisting) {
      if (hash === eq.hash) {
        bestMatch = {
          newQuestionId: nq.id,
          matchedExamId: eq.examId,
          matchedQuestionId: eq.questionId,
          similarity: 1.0,
          jaccard: 1.0,
          cosine: 1.0,
          matchType: 'EXACT',
          scope: 'DATABASE',
          matchedSnippet: eq.snippet,
        };
        break;
      }
      const jaccard = jaccardSimilarity(tokens, eq.tokens);
      const cosine = cosineSimilarity(tokens, eq.tokens);
      const score = Math.max(jaccard, cosine);
      if (score >= threshold && (!bestMatch || score > bestMatch.similarity)) {
        bestMatch = {
          newQuestionId: nq.id,
          matchedExamId: eq.examId,
          matchedQuestionId: eq.questionId,
          similarity: Number(score.toFixed(4)),
          jaccard: Number(jaccard.toFixed(4)),
          cosine: Number(cosine.toFixed(4)),
          matchType: 'NEAR_DUPLICATE',
          scope: 'DATABASE',
          matchedSnippet: eq.snippet,
        };
      }
    }

    // Also compare within the same paper
    if (!bestMatch || bestMatch.matchType !== 'EXACT') {
      for (const prev of seenInPaper) {
        if (hash === prev.hash) {
          bestMatch = {
            newQuestionId: nq.id,
            matchedExamId: 'THIS_PAPER',
            matchedQuestionId: prev.questionId,
            similarity: 1.0,
            jaccard: 1.0,
            cosine: 1.0,
            matchType: 'EXACT',
            scope: 'INTRA_PAPER',
            matchedSnippet: prev.snippet,
          };
          break;
        }
        const jaccard = jaccardSimilarity(tokens, prev.tokens);
        const cosine = cosineSimilarity(tokens, prev.tokens);
        const score = Math.max(jaccard, cosine);
        if (score >= threshold && (!bestMatch || score > bestMatch.similarity)) {
          bestMatch = {
            newQuestionId: nq.id,
            matchedExamId: 'THIS_PAPER',
            matchedQuestionId: prev.questionId,
            similarity: Number(score.toFixed(4)),
            jaccard: Number(jaccard.toFixed(4)),
            cosine: Number(cosine.toFixed(4)),
            matchType: 'NEAR_DUPLICATE',
            scope: 'INTRA_PAPER',
            matchedSnippet: prev.snippet,
          };
        }
      }
    }

    if (bestMatch) {
      findings.push(bestMatch);
    }

    seenInPaper.push({
      questionId: nq.id,
      hash,
      tokens,
      snippet: String(nq.question || '').slice(0, 140),
    });
  }

  return findings;
}
