/**
 * Seeded Mulberry32 PRNG + Fisher-Yates shuffler for reproducible exam attempts.
 * Randomizes question order within each section and optionally remaps MCQ/MSQ options.
 */

const OPTION_LABELS = ['A', 'B', 'C', 'D'];

export function createSeed(input = null) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0);
  }
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fisherYatesShuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates an attempt question ordering:
 * - Preserves section order as defined in the paper
 * - Shuffles question sequence within each section
 * - Optionally shuffles A/B/C/D options per MCQ/MSQ question with exact key remapping
 */
export function buildAttemptOrder(questions, { seed = null, shuffleOptions = false, shuffleQuestions = true } = {}) {
  const usedSeed = createSeed(seed);
  const rng = mulberry32(usedSeed);

  const sectionOrder = [];
  const bySection = new Map();

  for (const q of questions) {
    if (!bySection.has(q.section)) {
      sectionOrder.push(q.section);
      bySection.set(q.section, []);
    }
    bySection.get(q.section).push(q);
  }

  const orderedEntries = [];
  let attemptPos = 1;

  for (const section of sectionOrder) {
    const group = bySection.get(section);
    const shuffledGroup = shuffleQuestions ? fisherYatesShuffle(group, rng) : [...group];

    for (const q of shuffledGroup) {
      let optionMap = null;
      if (shuffleOptions && (q.type === 'MCQ' || q.type === 'MSQ')) {
        // optionMap[displayedLabel] = originalLabel
        const perm = fisherYatesShuffle(OPTION_LABELS, rng);
        optionMap = {};
        for (let i = 0; i < OPTION_LABELS.length; i++) {
          optionMap[OPTION_LABELS[i]] = perm[i];
        }
      }

      orderedEntries.push({
        attemptNumber: attemptPos++,
        originalQuestionId: q.id,
        section: q.section,
        optionMap,
      });
    }
  }

  return {
    seed: usedSeed,
    shuffleOptions: Boolean(shuffleOptions),
    sections: sectionOrder,
    entries: orderedEntries,
  };
}

/**
 * Remaps an original answer string (e.g. "B" or "A,C") into displayed labels using optionMap.
 */
export function remapOriginalAnswerToDisplay(originalAnswer, type, optionMap) {
  if (!optionMap || (type !== 'MCQ' && type !== 'MSQ')) return originalAnswer;
  const reverseMap = {};
  for (const [displayLabel, origLabel] of Object.entries(optionMap)) {
    reverseMap[origLabel] = displayLabel;
  }
  if (type === 'MCQ') {
    return reverseMap[String(originalAnswer).trim().toUpperCase()] || originalAnswer;
  }
  const letters = String(originalAnswer)
    .toUpperCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return letters
    .map((orig) => reverseMap[orig] || orig)
    .sort()
    .join(',');
}

/**
 * Remaps a user's displayed response label(s) back to original option label(s).
 */
export function remapDisplayResponseToOriginal(displayResponse, type, optionMap) {
  if (!optionMap || !displayResponse || (type !== 'MCQ' && type !== 'MSQ')) {
    return displayResponse;
  }
  if (type === 'MCQ') {
    return optionMap[String(displayResponse).trim().toUpperCase()] || displayResponse;
  }
  const letters = String(displayResponse)
    .toUpperCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return letters
    .map((disp) => optionMap[disp] || disp)
    .sort()
    .join(',');
}
