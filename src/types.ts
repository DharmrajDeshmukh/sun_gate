export type QuestionType = 'MCQ' | 'MSQ' | 'NAT';

export type QuestionStatus =
  | 'not_visited'
  | 'not_answered'
  | 'answered'
  | 'marked'
  | 'answered_marked';

export type SubmissionReason = 'MANUAL' | 'TIME_UP' | 'AUTO_SUBMIT_VIOLATIONS';

export interface ViolationLog {
  count: number;
  event: string;
  timestamp: string;
}

export interface UserProfile {
  regNo: string;
  displayName: string;
  avatarColor: string;
  isLocal: boolean;
}

export interface MemberProfile {
  regNo: string;
  displayName: string;
  avatarColor: string;
  createdAt: string;
}

export interface PaperScheduleOptions {
  title?: string;
  durationMinutes?: number;
  isScheduled?: boolean;
  scheduledStartAt?: string | null;
  isTimed?: boolean;
  strictMode?: boolean;
  createdByRegNo?: string | null;
  createdByName?: string;
}

export interface LeaderboardEntry {
  rank: number;
  studentName: string;
  studentRegNo: string;
  avatarColor: string;
  totalScore: number;
  maxScore: number;
  scorePercent: number;
  accuracy: number;
  timeTakenSec: number;
  submittedAt: string;
}

export interface PaperSummary {
  id: number;
  examId: string;
  title?: string;
  sundayDate: string;
  targetExam: string;
  syllabus: string;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  sections: string[];
  typeCounts: { MCQ: number; MSQ: number; NAT: number };
  isScheduled: boolean;
  scheduledStartAt: string | null;
  isTimed: boolean;
  strictMode: boolean;
  createdBy?: string | null;
  createdByRegNo?: string | null;
  createdByName: string;
  canEdit?: boolean;
  syncStatus?: 'synced' | 'pending' | 'error';
  syncError?: string | null;
  createdAt: string;
  status: 'Pending' | 'Completed';
  totalAttempts: number;
  completedAttempts: number;
  bestScorePercent: number | null;
  bestRawScore: number | null;
  latestCompletedAttemptId: number | null;
  activeAttemptId: number | null;
}

export interface DiagnosticIssue {
  code: string;
  questionId?: string;
  message: string;
}

export interface DuplicateFinding {
  newQuestionId: string;
  matchedExamId: string;
  matchedQuestionId: string;
  similarity: number;
  jaccard: number;
  cosine: number;
  matchType: 'EXACT' | 'NEAR_DUPLICATE';
  scope: 'DATABASE' | 'INTRA_PAPER';
  matchedSnippet: string;
}

export interface ParsedQuestionPreview {
  id: string;
  orderIndex: number;
  section: string;
  type: QuestionType;
  marks: number;
  neg: number;
  negLabel: string;
  topic: string;
  difficulty: string;
  tag: string;
  question: string;
  options: Record<string, string>;
  answer: string;
  tolerance: number;
  explanation: string;
}

export interface ValidationReport {
  ok: boolean;
  metadata: {
    examId: string;
    sundayDate: string;
    targetExam: string;
    syllabus: string;
    totalQuestions: number;
    totalMarks: number;
    durationMinutes: number;
  } | null;
  sections: string[];
  questions: ParsedQuestionPreview[];
  errors: DiagnosticIssue[];
  warnings: DiagnosticIssue[];
  duplicates: DuplicateFinding[];
}

export interface ExamQuestionItem {
  attemptNumber: number;
  key: string; // originalQuestionId (kept internal; hidden in exam UI)
  section: string;
  type: QuestionType;
  marks: number;
  neg: number;
  negLabel: string;
  question: string;
  options: Record<string, string>;
  state: {
    status: QuestionStatus;
    response: string;
    timeSpent: number;
  };
}

export interface AttemptPayload {
  attemptId: number;
  paperId: number;
  examId: string;
  sundayDate: string;
  targetExam: string;
  syllabus: string;
  durationMinutes: number;
  totalQuestions: number;
  totalMarks: number;
  status: 'in_progress' | 'completed';
  shuffleSeed: number;
  shuffleOptions: boolean;
  isTimed: boolean;
  strictMode: boolean;
  currentQuestionIndex: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  violationCount: number;
  violationLogs: ViolationLog[];
  submissionReason: SubmissionReason;
  startedAt: string;
  submittedAt: string | null;
  sections: string[];
  questions: ExamQuestionItem[];
}

export interface ReviewItem {
  attemptNumber: number;
  originalQuestionId: string;
  section: string;
  type: QuestionType;
  marks: number;
  neg: number;
  negLabel: string;
  topic: string;
  difficulty: string;
  tag: string;
  question: string;
  options: Record<string, { text: string; originalLabel: string }>;
  optionMap: Record<string, string> | null;
  explanation: string;
  tolerance: number;
  status: QuestionStatus;
  counted: boolean;
  result: 'correct' | 'wrong' | 'unattempted';
  userAnswerDisplay: string;
  userAnswerOriginal: string;
  officialAnswerDisplay: string;
  officialAnswerOriginal: string;
  marksAwarded: number;
  negativeLost: number;
  timeSpent: number;
}

export interface ReviewPayload {
  attempt: {
    id: number;
    paperId: number;
    examId: string;
    sundayDate: string;
    targetExam: string;
    syllabus: string;
    durationMinutes: number;
    shuffleSeed: number;
    shuffleOptions: boolean;
    isTimed: boolean;
    strictMode: boolean;
    submissionReason: SubmissionReason;
    violationCount: number;
    violationLogs: ViolationLog[];
    syncStatus?: 'synced' | 'pending';
    startedAt: string;
    submittedAt: string;
    rawScore: number;
    maxScore: number;
    scorePercent: number;
    accuracyPercent: number;
    attemptRatePercent: number;
    correctCount: number;
    wrongCount: number;
    unattemptedCount: number;
    negativeMarksLost: number;
    totalTimeSeconds: number;
    totalQuestions: number;
  };
  items: ReviewItem[];
}

export interface HistoryEntry {
  attemptId: number;
  paperId: number;
  examId: string;
  sundayDate: string;
  label: string;
  targetExam: string;
  syllabus: string;
  submittedAt: string;
  shuffleSeed: number;
  shuffleOptions: boolean;
  submissionReason: SubmissionReason;
  violationCount: number;
  syncStatus?: 'synced' | 'pending';
  rawScore: number;
  maxScore: number;
  scorePercent: number;
  accuracyPercent: number;
  attemptRatePercent: number;
  correctCount: number;
  wrongCount: number;
  unattemptedCount: number;
  negativeMarksLost: number;
  totalTimeSeconds: number;
  totalQuestions: number;
  trendScorePercent?: number;
}

export interface AnalyticsPayload {
  kpis: {
    totalTests: number;
    avgScorePercent: number;
    bestScorePercent: number;
    bestScoreRaw: number;
    bestScoreMax: number;
    bestExamId: string | null;
    overallAccuracyPercent: number;
    avgTimePerQuestion: number;
    totalNegativeMarksLost: number;
    totalCorrect: number;
    totalWrong: number;
    totalUnattempted: number;
  };
  growthSeries: HistoryEntry[];
  topics: Array<{
    topic: string;
    total: number;
    attempted: number;
    correct: number;
    wrong: number;
    marksEarned: number;
    marksPossible: number;
    accuracyPercent: number;
    avgMarks: number;
    avgTime: number;
  }>;
  byType: Array<{
    type: QuestionType;
    total: number;
    attempted: number;
    correct: number;
    wrong: number;
    marksEarned: number;
    marksPossible: number;
    accuracyPercent: number;
    avgTime: number;
  }>;
  speedAccuracyPoints: Array<{
    attemptId: number;
    examId: string;
    questionId: string;
    topic: string;
    type: QuestionType;
    difficulty: string;
    marks: number;
    timeSpent: number;
    result: 'Correct' | 'Wrong';
    outcomeScore: number;
  }>;
  history: HistoryEntry[];
}
