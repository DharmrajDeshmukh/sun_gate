import { parseNatRange } from './parser.js';
import { remapDisplayResponseToOriginal, remapOriginalAnswerToDisplay } from './shuffler.js';

const EPS = 1e-9;

/**
 * Official GATE status evaluation rule:
 * - 'answered' and 'answered_marked' ARE evaluated.
 * - 'marked' (without answer), 'not_answered', 'not_visited' are NOT evaluated.
 */
export function isCountedForGrading(status, response) {
  if (status !== 'answered' && status !== 'answered_marked') return false;
  if (response === undefined || response === null) return false;
  return String(response).trim() !== '';
}

export function normalizeMsqSet(value) {
  return [...new Set(
    String(value || '')
      .toUpperCase()
      .split(/[\s,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  )].sort();
}

export function evaluateSingleQuestion(question, responseState, optionMap = null) {
  const status = responseState?.status || 'not_visited';
  const rawDisplayResponse = responseState?.response ?? '';
  const timeSpent = Math.max(0, Number(responseState?.timeSpent || 0));
  const marks = Number(question.marks || 1);

  const counted = isCountedForGrading(status, rawDisplayResponse);
  const displayOfficialAnswer = remapOriginalAnswerToDisplay(question.answer, question.type, optionMap);

  if (!counted) {
    return {
      result: 'unattempted',
      counted: false,
      marksAwarded: 0,
      negativeLost: 0,
      userAnswerDisplay: rawDisplayResponse ? String(rawDisplayResponse).trim() : '',
      userAnswerOriginal: '',
      officialAnswerDisplay: displayOfficialAnswer,
      officialAnswerOriginal: question.answer,
      status,
      timeSpent,
    };
  }

  let isCorrect = false;
  let userAnswerOriginal = String(rawDisplayResponse).trim();

  if (question.type === 'MCQ') {
    userAnswerOriginal = remapDisplayResponseToOriginal(rawDisplayResponse, 'MCQ', optionMap);
    isCorrect = userAnswerOriginal.toUpperCase() === String(question.answer).trim().toUpperCase();
  } else if (question.type === 'MSQ') {
    userAnswerOriginal = remapDisplayResponseToOriginal(rawDisplayResponse, 'MSQ', optionMap);
    const userSet = normalizeMsqSet(userAnswerOriginal);
    const ansSet = normalizeMsqSet(question.answer);
    isCorrect = userSet.length === ansSet.length && userSet.every((val, idx) => val === ansSet[idx]);
  } else if (question.type === 'NAT') {
    const cleanedUser = String(rawDisplayResponse).trim();
    const userNum = Number(cleanedUser);
    const range = parseNatRange(question.answer, question.tolerance);
    if (cleanedUser !== '' && Number.isFinite(userNum) && range.valid) {
      isCorrect = userNum >= range.min - EPS && userNum <= range.max + EPS;
    }
    userAnswerOriginal = cleanedUser;
  }

  let marksAwarded = 0;
  let negativeLost = 0;

  if (isCorrect) {
    marksAwarded = marks;
  } else if (question.type === 'MCQ') {
    // Official GATE rule: -marks/3 unrounded float internally
    const penalty = marks / 3;
    marksAwarded = -penalty;
    negativeLost = penalty;
  } else {
    // MSQ and NAT have zero negative marking
    marksAwarded = 0;
  }

  return {
    result: isCorrect ? 'correct' : 'wrong',
    counted: true,
    marksAwarded,
    negativeLost,
    userAnswerDisplay: String(rawDisplayResponse).trim(),
    userAnswerOriginal,
    officialAnswerDisplay: displayOfficialAnswer,
    officialAnswerOriginal: question.answer,
    status,
    timeSpent,
  };
}

export function evaluateAttempt(questions, orderEntries, responsesByOrigId) {
  const qMap = new Map(questions.map((q) => [q.id, q]));

  let rawScore = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unattemptedCount = 0;
  let negativeMarksLost = 0;
  let totalTimeSeconds = 0;

  const perQuestion = [];

  for (const entry of orderEntries) {
    const q = qMap.get(entry.originalQuestionId);
    if (!q) continue;
    maxScore += Number(q.marks || 0);

    const state = responsesByOrigId[q.id] || { status: 'not_visited', response: '', timeSpent: 0 };
    const evalResult = evaluateSingleQuestion(q, state, entry.optionMap);

    rawScore += evalResult.marksAwarded;
    negativeMarksLost += evalResult.negativeLost;
    totalTimeSeconds += evalResult.timeSpent;

    if (evalResult.result === 'correct') correctCount++;
    else if (evalResult.result === 'wrong') wrongCount++;
    else unattemptedCount++;

    perQuestion.push({
      attemptNumber: entry.attemptNumber,
      originalQuestionId: q.id,
      section: q.section,
      type: q.type,
      marks: q.marks,
      neg: q.neg,
      topic: q.topic,
      difficulty: q.difficulty,
      tag: q.tag,
      question: q.question,
      options: q.options,
      optionMap: entry.optionMap,
      explanation: q.explanation,
      tolerance: q.tolerance,
      ...evalResult,
    });
  }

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
