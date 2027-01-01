import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock,
  Delete,
  FileText,
  Info,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Send,
  ShieldAlert,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { isSharedMode } from '../lib/supabaseClient';
import { forceReloadLatestApp } from '../lib/pwa';
import { formatClock } from '../lib/format';
import type { AttemptPayload, ExamQuestionItem, PaperSummary, QuestionStatus, SubmissionReason, ViolationLog } from '../types';
import { MathMarkdown } from '../components/MathMarkdown';
import { GatePaletteBadge } from '../components/GatePaletteBadge';
import { ScientificCalculator } from '../components/ScientificCalculator';
import { WaitingLobbyCard } from '../components/WaitingLobbyCard';

type ResponseMap = Record<string, { status: QuestionStatus; response: string; timeSpent: number }>;

function sanitizeNatInput(raw: string): string {
  // Allow optional leading minus, digits, and single decimal point
  let cleaned = raw.replace(/[^0-9.\-]/g, '');
  const isNeg = cleaned.startsWith('-');
  cleaned = cleaned.replace(/-/g, '');
  if (isNeg) cleaned = '-' + cleaned;
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx !== -1) {
    cleaned = cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, '');
  }
  return cleaned;
}

export const ExamPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, requireStudent } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<AttemptPayload | null>(null);
  const [responses, setResponses] = useState<ResponseMap>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [lobbyPaper, setLobbyPaper] = useState<PaperSummary | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fiveMinAlerted, setFiveMinAlerted] = useState(false);
  const [candidateName, setCandidateName] = useState(() =>
    user?.displayName || localStorage.getItem('sun_gate_candidate_name') || 'Candidate',
  );

  useEffect(() => {
    if (user?.displayName) setCandidateName(user.displayName);
  }, [user?.displayName]);
  const [violationCount, setViolationCount] = useState(0);
  const [violationLogs, setViolationLogs] = useState<ViolationLog[]>([]);
  const [warningModal, setWarningModal] = useState<{ open: boolean; count: number; reason: string }>({
    open: false,
    count: 0,
    reason: '',
  });
  const [autoSubmittedForViolation, setAutoSubmittedForViolation] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const responsesRef = useRef<ResponseMap>({});
  const remainingRef = useRef(0);
  const elapsedRef = useRef(0);
  const activeIdxRef = useRef(0);
  const attemptIdRef = useRef<number | null>(null);
  const submittedRef = useRef(false);
  const violationCountRef = useRef(0);
  const violationLogsRef = useRef<ViolationLog[]>([]);
  const enteredFullscreenRef = useRef(false);
  const lastViolationAtRef = useRef(0);
  const proctorArmedRef = useRef(false);
  const suppressProctorRef = useRef(false);
  const lobbyStartingRef = useRef(false);

  const MAX_WARNINGS = 2;

  useEffect(() => {
    responsesRef.current = responses;
  }, [responses]);

  useEffect(() => {
    remainingRef.current = remainingSeconds;
  }, [remainingSeconds]);

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    activeIdxRef.current = activeIndex;
  }, [activeIndex]);

  // Load attempt (supports numeric attemptId — positive server ID or negative local ID — OR paper examId auto-start)
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setLobbyPaper(null);
      setAutoSubmittedForViolation(false);
      setSubmitting(false);
      submittedRef.current = false;
      lobbyStartingRef.current = false;
      attemptIdRef.current = null;
      try {
        const trimmedId = (id || '').trim();
        if (!trimmedId) throw new Error('Missing exam identifier.');
        const isNumericId = /^-?\d+$/.test(trimmedId) && Number.isSafeInteger(Number(trimmedId));
        let targetAttemptId = Number(trimmedId);
        if (!isNumericId) {
          const [papers, timeRes] = await Promise.all([api.getPapers(), api.getServerTime()]);
          const offset = timeRes.ms - Date.now();
          setServerOffsetMs(offset);
          const matched = papers.find((p) => p.examId === trimmedId);
          if (!matched) throw new Error(`Paper "${trimmedId}" not found.`);
          if (
            matched.isScheduled &&
            matched.scheduledStartAt &&
            Date.now() + offset < Date.parse(matched.scheduledStartAt)
          ) {
            if (!cancelled) {
              setLobbyPaper(matched);
              setLoading(false);
            }
            return;
          }
          if (!user && isSharedMode) {
            if (!cancelled) {
              setLobbyPaper(matched);
              setLoading(false);
            }
            return;
          }
          const started = await api.startAttempt({
            paperId: matched.id,
            shuffleQuestions: true,
            shuffleOptions: false,
            strictMode: matched.strictMode,
          });
          if (cancelled) return;
          navigate(`/exam/${started.attemptId}`, { replace: true });
          return;
        }

        const data = await api.getAttempt(targetAttemptId);
        if (cancelled) return;

        if (data.status === 'completed') {
          navigate(`/review/${data.attemptId}`, { replace: true });
          return;
        }

        attemptIdRef.current = data.attemptId;

        // Restore persisted proctor warning count & logs
        const initialCount = Number(data.violationCount || 0);
        const initialLogs: ViolationLog[] = Array.isArray(data.violationLogs) ? data.violationLogs : [];
        let bestCount = initialCount;
        let bestLogs = initialLogs;
        try {
          const savedViolations = Number(localStorage.getItem(`sun_gate_violations_${data.attemptId}`) || '0');
          const savedLogsRaw = localStorage.getItem(`sun_gate_violation_logs_${data.attemptId}`);
          if (Number.isFinite(savedViolations) && savedViolations > bestCount) {
            bestCount = savedViolations;
          }
          if (savedLogsRaw) {
            const parsedLogs = JSON.parse(savedLogsRaw);
            if (Array.isArray(parsedLogs) && parsedLogs.length > bestLogs.length) bestLogs = parsedLogs;
          }
        } catch {
          // ignore storage error
        }
        violationCountRef.current = bestCount;
        violationLogsRef.current = bestLogs;
        setViolationCount(bestCount);
        setViolationLogs(bestLogs);

        const initResponses: ResponseMap = {};
        data.questions.forEach((q) => {
          initResponses[q.key] = { ...q.state };
        });

        // Merge any newer localStorage backup (offline safety)
        const lsKey = `sun_gate_backup_${data.attemptId}`;
        try {
          const rawBackup = localStorage.getItem(lsKey);
          if (rawBackup) {
            const parsed = JSON.parse(rawBackup);
            if (parsed.responses) {
              for (const [k, v] of Object.entries<any>(parsed.responses)) {
                if (initResponses[k] && (v.timeSpent || 0) >= (initResponses[k].timeSpent || 0)) {
                  initResponses[k] = v;
                }
              }
            }
            if (typeof parsed.remainingSeconds === 'number' && parsed.remainingSeconds < data.remainingSeconds) {
              data.remainingSeconds = parsed.remainingSeconds;
            }
            if (typeof parsed.elapsedSeconds === 'number' && parsed.elapsedSeconds > (data.elapsedSeconds || 0)) {
              data.elapsedSeconds = parsed.elapsedSeconds;
            }
            if (typeof parsed.currentQuestionIndex === 'number' && parsed.currentQuestionIndex >= 0) {
              data.currentQuestionIndex = parsed.currentQuestionIndex;
            }
          }
        } catch {
          // ignore corrupt localStorage
        }

        setAttempt(data);
        setResponses(initResponses);
        responsesRef.current = initResponses;
        const startIdx = Math.min(Math.max(0, data.currentQuestionIndex || 0), Math.max(0, data.questions.length - 1));
        setActiveIndex(startIdx);
        setRemainingSeconds(data.remainingSeconds);
        remainingRef.current = data.remainingSeconds;
        setElapsedSeconds(data.elapsedSeconds || 0);
        elapsedRef.current = data.elapsedSeconds || 0;

        // Attempt fullscreen entry automatically when strict mode is enabled (graceful fallback)
        if (data.strictMode && typeof document.documentElement.requestFullscreen === 'function') {
          document.documentElement.requestFullscreen().then(() => {
            enteredFullscreenRef.current = true;
            setIsFullscreen(true);
          }).catch(() => {
            // Browser blocked auto-fullscreen without user gesture; user gets banner button
          });
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load exam session.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id, navigate]);

  const persistProgress = useCallback(async (customResponses?: ResponseMap, customIdx?: number) => {
    const aid = attemptIdRef.current;
    if (!aid || submittedRef.current) return;
    const payload = {
      remainingSeconds: remainingRef.current,
      elapsedSeconds: elapsedRef.current,
      currentQuestionIndex: customIdx ?? activeIdxRef.current,
      violationCount: violationCountRef.current,
      violationLogs: violationLogsRef.current,
      responses: customResponses ?? responsesRef.current,
    };
    try {
      localStorage.setItem(`sun_gate_backup_${aid}`, JSON.stringify(payload));
    } catch {
      // ignore quota error
    }
    try {
      await api.saveProgress(aid, payload);
    } catch {
      // offline-first: backup already in localStorage
    }
  }, []);

  const handleFinalSubmit = useCallback(async (reason: SubmissionReason = 'MANUAL') => {
    const aid = attemptIdRef.current;
    if (!aid || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      await api.submitAttempt(aid, {
        remainingSeconds: remainingRef.current,
        elapsedSeconds: elapsedRef.current,
        submissionReason: reason,
        violationCount: violationCountRef.current,
        violationLogs: violationLogsRef.current,
        responses: responsesRef.current,
      });
      localStorage.removeItem(`sun_gate_backup_${aid}`);
      localStorage.removeItem(`sun_gate_violations_${aid}`);
      localStorage.removeItem(`sun_gate_violation_logs_${aid}`);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      navigate(`/review/${aid}`, { replace: true });
    } catch (err: any) {
      submittedRef.current = false;
      setSubmitting(false);
      alert(`Failed to submit exam: ${err.message}`);
    }
  }, [navigate]);

  // Countdown timer (when timed) OR elapsed stopwatch (when untimed) + active per-question time tracker
  useEffect(() => {
    if (!attempt || attempt.status === 'completed') return;
    const timer = window.setInterval(() => {
      if (submittedRef.current) return;

      if (attempt.isTimed) {
        setRemainingSeconds((prev) => {
          const next = Math.max(0, prev - 1);
          remainingRef.current = next;
          return next;
        });
      }
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        elapsedRef.current = next;
        return next;
      });

      const currentQ = attempt.questions[activeIdxRef.current];
      if (currentQ) {
        setResponses((prev) => {
          const existing = prev[currentQ.key] || { status: 'not_answered', response: '', timeSpent: 0 };
          const updated = {
            ...prev,
            [currentQ.key]: { ...existing, timeSpent: existing.timeSpent + 1 },
          };
          responsesRef.current = updated;
          return updated;
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [attempt]);

  // Low-time warning & clean auto-submit side effects (timed exams only, StrictMode safe)
  useEffect(() => {
    if (!attempt || attempt.status === 'completed' || !attempt.isTimed) return;
    if (remainingSeconds <= 300 && !fiveMinAlerted) {
      setFiveMinAlerted(true);
    }
    if (remainingSeconds === 0 && !submittedRef.current) {
      handleFinalSubmit('TIME_UP');
    }
  }, [attempt, remainingSeconds, fiveMinAlerted, handleFinalSubmit]);

  // Periodic IndexedDB / DB autosave every 5 seconds
  useEffect(() => {
    if (!attempt) return;
    const autosave = window.setInterval(() => {
      persistProgress();
    }, 5000);
    return () => window.clearInterval(autosave);
  }, [attempt, persistProgress]);

  // Strict GATE-style Proctoring:
  // Warning 1 & Warning 2 on tab switch / minimize / window switch; 3rd violation auto-submits!
  // Also warns via native browser dialog if user tries to close/cut the tab or window.
  useEffect(() => {
    if (!attempt || attempt.status === 'completed') return;

    proctorArmedRef.current = false;
    const armTimer = window.setTimeout(() => {
      proctorArmedRef.current = true;
    }, 1200);

    const registerViolation = (eventName: string, reason: string) => {
      if (!attempt.strictMode) return;
      if (!proctorArmedRef.current || submittedRef.current || suppressProctorRef.current) return;
      const now = Date.now();
      // 1.5s debounce so a single Alt+Tab (blur + visibilitychange) counts as ONE violation
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      const nextCount = violationCountRef.current + 1;
      const entry: ViolationLog = {
        count: nextCount,
        event: eventName,
        timestamp: new Date().toISOString(),
      };
      const nextLogs = [...violationLogsRef.current, entry];

      violationCountRef.current = nextCount;
      violationLogsRef.current = nextLogs;
      setViolationCount(nextCount);
      setViolationLogs(nextLogs);

      const aid = attemptIdRef.current;
      if (aid) {
        try {
          localStorage.setItem(`sun_gate_violations_${aid}`, String(nextCount));
          localStorage.setItem(`sun_gate_violation_logs_${aid}`, JSON.stringify(nextLogs));
        } catch {
          // ignore
        }
        api.saveProgress(aid, {
          violationCount: nextCount,
          violationLogs: nextLogs,
        }).catch(() => {});
      }

      if (nextCount > MAX_WARNINGS) {
        setWarningModal({ open: false, count: nextCount, reason });
        setAutoSubmittedForViolation(true);
        handleFinalSubmit('AUTO_SUBMIT_VIOLATIONS');
      } else {
        setWarningModal({ open: true, count: nextCount, reason });
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        registerViolation('TAB_OR_MINIMIZE', 'You switched tabs, minimized the browser, or hid the exam window.');
      }
    };

    const isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

    const onWindowBlur = () => {
      // Skip window.blur on touch devices so virtual keyboard / rotation never cause false warnings;
      // visibilitychange === 'hidden' accurately catches real app/tab switches on phones & tablets.
      if (isTouchDevice) return;
      if (!document.hidden) {
        registerViolation('WINDOW_BLUR', 'You left the exam window or switched to another application.');
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (submittedRef.current) return;
      const aid = attemptIdRef.current;
      if (aid) {
        const payload = JSON.stringify({
          remainingSeconds: remainingRef.current,
          elapsedSeconds: elapsedRef.current,
          currentQuestionIndex: activeIdxRef.current,
          violationCount: violationCountRef.current,
          violationLogs: violationLogsRef.current,
          responses: responsesRef.current,
        });
        try {
          localStorage.setItem(`sun_gate_backup_${aid}`, payload);
        } catch {
          // ignore
        }
        try {
          if (isSharedMode) {
            api.saveProgress(aid, {
              remainingSeconds: remainingRef.current,
              elapsedSeconds: elapsedRef.current,
              currentQuestionIndex: activeIdxRef.current,
              violationCount: violationCountRef.current,
              violationLogs: violationLogsRef.current,
              responses: responsesRef.current,
            }).catch(() => {});
          } else {
            fetch(`/api/attempts/${aid}/progress`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: payload,
              keepalive: true,
            });
          }
        } catch {
          // ignore network errors on unload
        }
      }
      e.preventDefault();
      e.returnValue = 'Exam is in progress! Leaving or closing this window may auto-submit your test.';
      return e.returnValue;
    };

    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);
      if (activeFs) {
        enteredFullscreenRef.current = true;
      } else if (attempt.strictMode && enteredFullscreenRef.current) {
        registerViolation('EXIT_FULLSCREEN', 'You exited fullscreen mode during a strict exam.');
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      window.clearTimeout(armTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [attempt, handleFinalSubmit]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if browser disallows
    }
  };

  const currentQuestion: ExamQuestionItem | null = attempt?.questions[activeIndex] ?? null;
  const activeSection = currentQuestion?.section ?? attempt?.sections[0] ?? '';

  const sectionQuestions = useMemo(() => {
    if (!attempt) return [];
    return attempt.questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => q.section === activeSection);
  }, [attempt, activeSection]);

  const overallCounts = useMemo(() => {
    const counts = {
      not_visited: 0,
      not_answered: 0,
      answered: 0,
      marked: 0,
      answered_marked: 0,
    };
    if (!attempt) return counts;
    for (const q of attempt.questions) {
      const st = responses[q.key]?.status || 'not_visited';
      counts[st]++;
    }
    return counts;
  }, [attempt, responses]);

  const sectionBreakdown = useMemo(() => {
    if (!attempt) return [];
    return attempt.sections.map((sec) => {
      const qs = attempt.questions.filter((q) => q.section === sec);
      const counts = {
        section: sec,
        total: qs.length,
        not_visited: 0,
        not_answered: 0,
        answered: 0,
        marked: 0,
        answered_marked: 0,
      };
      for (const q of qs) {
        const st = responses[q.key]?.status || 'not_visited';
        counts[st]++;
      }
      return counts;
    });
  }, [attempt, responses]);

  const goToIndex = (targetIdx: number) => {
    if (!attempt || targetIdx < 0 || targetIdx >= attempt.questions.length) return;
    const targetQ = attempt.questions[targetIdx];
    setResponses((prev) => {
      const targetState = prev[targetQ.key] || { status: 'not_visited', response: '', timeSpent: 0 };
      if (targetState.status !== 'not_visited') return prev;
      const updated: ResponseMap = {
        ...prev,
        [targetQ.key]: { ...targetState, status: 'not_answered' as QuestionStatus },
      };
      responsesRef.current = updated;
      persistProgress(updated, targetIdx);
      return updated;
    });
    setActiveIndex(targetIdx);
    activeIdxRef.current = targetIdx;
    persistProgress(undefined, targetIdx);
  };

  const handleSelectSection = (sec: string) => {
    if (!attempt) return;
    const first = attempt.questions.findIndex((q) => q.section === sec);
    if (first !== -1) goToIndex(first);
  };

  const updateCurrentResponseValue = (newVal: string) => {
    if (!currentQuestion) return;
    setResponses((prev) => {
      const cur = prev[currentQuestion.key] || { status: 'not_answered', response: '', timeSpent: 0 };
      const updated = {
        ...prev,
        [currentQuestion.key]: {
          ...cur,
          response: newVal,
        },
      };
      responsesRef.current = updated;
      persistProgress(updated, activeIdxRef.current);
      return updated;
    });
  };

  const handleMcqChange = (label: string) => {
    updateCurrentResponseValue(label);
  };

  const handleMsqToggle = (label: string) => {
    if (!currentQuestion) return;
    const curVal = responses[currentQuestion.key]?.response || '';
    const set = new Set(curVal ? curVal.split(',').filter(Boolean) : []);
    if (set.has(label)) set.delete(label);
    else set.add(label);
    updateCurrentResponseValue([...set].sort().join(','));
  };

  const handleNatKeypad = (key: string) => {
    if (!currentQuestion) return;
    const curVal = responses[currentQuestion.key]?.response || '';
    if (key === 'CLEAR') {
      updateCurrentResponseValue('');
    } else if (key === 'BACKSPACE') {
      updateCurrentResponseValue(curVal.slice(0, -1));
    } else if (key === '-') {
      updateCurrentResponseValue(curVal.startsWith('-') ? curVal.slice(1) : `-${curVal}`);
    } else if (key === '.') {
      if (!curVal.includes('.')) updateCurrentResponseValue(curVal === '' ? '0.' : `${curVal}.`);
    } else {
      updateCurrentResponseValue(curVal + key);
    }
  };

  const advanceNext = (updatedMap: ResponseMap) => {
    if (!attempt) return;
    const nextIdx = activeIndex < attempt.questions.length - 1 ? activeIndex + 1 : 0;
    const nextQ = attempt.questions[nextIdx];
    const nextState = updatedMap[nextQ.key] || { status: 'not_visited', response: '', timeSpent: 0 };
    if (nextState.status === 'not_visited') {
      updatedMap = {
        ...updatedMap,
        [nextQ.key]: { ...nextState, status: 'not_answered' as QuestionStatus },
      };
    }
    responsesRef.current = updatedMap;
    setResponses(updatedMap);
    setActiveIndex(nextIdx);
    activeIdxRef.current = nextIdx;
    persistProgress(updatedMap, nextIdx);
  };

  const handleSaveAndNext = () => {
    if (!currentQuestion) return;
    const latest = responsesRef.current;
    const cur = latest[currentQuestion.key] || { status: 'not_answered', response: '', timeSpent: 0 };
    const hasVal = String(cur.response || '').trim() !== '';
    const updated: ResponseMap = {
      ...latest,
      [currentQuestion.key]: {
        ...cur,
        status: hasVal ? 'answered' : 'not_answered',
      },
    };
    advanceNext(updated);
  };

  const handleMarkForReviewAndNext = () => {
    if (!currentQuestion) return;
    const latest = responsesRef.current;
    const cur = latest[currentQuestion.key] || { status: 'not_answered', response: '', timeSpent: 0 };
    const hasVal = String(cur.response || '').trim() !== '';
    const updated: ResponseMap = {
      ...latest,
      [currentQuestion.key]: {
        ...cur,
        status: hasVal ? 'answered_marked' : 'marked',
      },
    };
    advanceNext(updated);
  };

  const handleClearResponse = () => {
    if (!currentQuestion) return;
    const latest = responsesRef.current;
    const cur = latest[currentQuestion.key] || { status: 'not_answered', response: '', timeSpent: 0 };
    const updated: ResponseMap = {
      ...latest,
      [currentQuestion.key]: {
        ...cur,
        response: '',
        status: 'not_answered',
      },
    };
    responsesRef.current = updated;
    setResponses(updated);
    persistProgress(updated, activeIdxRef.current);
  };

  const handlePrevious = () => {
    if (!attempt || activeIndex <= 0) return;
    goToIndex(activeIndex - 1);
  };

  const editCandidateName = () => {
    suppressProctorRef.current = true;
    const next = window.prompt('Enter candidate display name:', candidateName);
    window.setTimeout(() => {
      suppressProctorRef.current = false;
    }, 300);
    if (next && next.trim()) {
      setCandidateName(next.trim());
      localStorage.setItem('sun_gate_candidate_name', next.trim());
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9]">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-[#1e3a5f] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Loading GATE CBT exam console...</p>
        </div>
      </div>
    );
  }

  if (lobbyPaper) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#f0f3f7] to-sky-100 flex items-center justify-center p-4">
        <WaitingLobbyCard
          paper={lobbyPaper}
          serverOffsetMs={serverOffsetMs}
          onUnlockedStart={() => {
            if (lobbyStartingRef.current) return;
            requireStudent(async () => {
              if (lobbyStartingRef.current) return;
              lobbyStartingRef.current = true;
              try {
                const started = await api.startAttempt({
                  paperId: lobbyPaper.id,
                  shuffleQuestions: true,
                  shuffleOptions: false,
                  strictMode: lobbyPaper.strictMode,
                });
                navigate(`/exam/${started.attemptId}`, { replace: true });
              } catch (err: any) {
                lobbyStartingRef.current = false;
                alert(err.message || 'Exam could not start yet.');
              }
            });
          }}
        />
      </div>
    );
  }

  if (error || !attempt || !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] p-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">Unable to load exam</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{error || 'Exam payload was empty.'}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => navigate('/library')}
              className="px-4 py-2 rounded-lg bg-[#1e3a5f] text-white text-sm font-medium hover:bg-[#162d4b] transition"
            >
              Back to Paper Library
            </button>
            <button
              type="button"
              onClick={() => forceReloadLatestApp()}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition"
            >
              Reload Latest Version
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentResp = responses[currentQuestion.key] || { status: 'not_answered', response: '', timeSpent: 0 };
  const isTimeLow = attempt.isTimed && remainingSeconds <= 300;
  const selectedMsqSet = new Set(
    currentQuestion.type === 'MSQ' && currentResp.response ? currentResp.response.split(',') : [],
  );

  return (
    <div className="h-[100dvh] flex flex-col bg-[#f0f3f7] overflow-hidden select-none">
      {/* TOP BAR (TCS iON Style, compact on mobile) */}
      <header className="bg-[#1e293b] text-white px-3 sm:px-4 h-14 flex items-center justify-between gap-2 shrink-0 border-b border-slate-700/80">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="px-2 py-1 rounded-md bg-amber-400 text-[#0f172a] font-extrabold text-[10px] sm:text-xs tracking-wider shrink-0">
            sun_gate
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold truncate leading-tight">
              {attempt.examId}{' '}
              <span className="text-slate-300 font-normal hidden sm:inline">· {attempt.targetExam}</span>
            </div>
            <div className="text-[11px] text-slate-400 truncate leading-tight hidden md:block">
              {attempt.syllabus}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setInstructionsOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-700/70 hover:bg-slate-600/80 text-xs font-medium text-slate-100 transition"
          >
            <Info className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden lg:inline">Instructions</span>
          </button>
          <button
            type="button"
            onClick={() => setPaperModalOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-700/70 hover:bg-slate-600/80 text-xs font-medium text-slate-100 transition"
          >
            <FileText className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden lg:inline">Question Paper</span>
          </button>
          <button
            type="button"
            onClick={() => setCalcOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
              calcOpen ? 'bg-amber-400 text-slate-900' : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
            title="Toggle GATE Virtual Scientific Calculator"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Calculator</span>
          </button>

          {/* Proctoring Warnings Counter (only when strictMode is enabled) */}
          {attempt.strictMode && (
            <div
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold tabular-nums border ${
                violationCount === 0
                  ? 'bg-emerald-900/50 border-emerald-500/40 text-emerald-200'
                  : violationCount === 1
                    ? 'bg-amber-600 border-amber-300 text-white'
                    : 'bg-red-700 border-red-300 text-white animate-pulse'
              }`}
              title="Exam Focus Warnings (2 warnings allowed; 3rd violation auto-submits)"
            >
              <ShieldAlert className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span className="hidden md:inline">Warnings:</span>
              <span>{Math.min(violationCount, MAX_WARNINGS)}/{MAX_WARNINGS}</span>
            </div>
          )}

          {/* Mobile / Tablet Palette Button (< lg) */}
          <button
            type="button"
            onClick={() => setMobilePaletteOpen(true)}
            className="lg:hidden inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 text-[11px] font-semibold tabular-nums text-white transition"
            title="Open Question Palette"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-amber-300" />
            <span>
              {overallCounts.answered + overallCounts.answered_marked}/{attempt.questions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-700/70 hover:bg-slate-600/80 text-slate-100 transition"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen Exam Mode'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={editCandidateName}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 border border-slate-600/80 text-xs text-slate-200 hover:bg-slate-700 transition"
            title="Click to edit candidate name"
          >
            <User className="w-3.5 h-3.5 text-emerald-400" />
            <span className="max-w-[90px] truncate">{candidateName}</span>
          </button>

          {/* Live Countdown Timer (Timed) OR Gentle Elapsed Stopwatch (Untimed) */}
          {attempt.isTimed ? (
            <div
              className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg font-mono tabular-nums text-xs sm:text-sm font-semibold tracking-wider border ${
                isTimeLow
                  ? 'bg-red-600 border-red-400 text-white animate-pulse'
                  : 'bg-slate-900/90 border-slate-600 text-amber-300'
              }`}
              title="Remaining Time"
            >
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 hidden sm:inline" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
          ) : (
            <div
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg font-mono tabular-nums text-[11px] sm:text-sm font-semibold border bg-emerald-950/70 border-emerald-500/40 text-emerald-200"
              title="Untimed Mode — Elapsed Stopwatch"
            >
              <Clock className="w-3.5 h-3.5 hidden sm:inline" />
              <span className="hidden sm:inline">Elapsed:</span>
              <span>{formatClock(elapsedSeconds)}</span>
            </div>
          )}
        </div>
      </header>

      {/* Subtle Offline Toast inside Exam (NEVER triggers anti-cheat warnings) */}
      {isOffline && (
        <div className="bg-slate-800 text-amber-200 text-[11px] font-semibold px-3 py-1 flex items-center justify-center gap-1.5 shrink-0 border-b border-slate-700">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline · Answers saved locally (will auto-sync when online)</span>
        </div>
      )}

      {/* Strict Mode fullscreen prompt banner (if browser blocked auto-fullscreen) */}
      {attempt.strictMode && !isFullscreen && (
        <div className="bg-amber-500 text-slate-950 text-xs font-semibold px-4 py-1.5 flex items-center justify-center gap-3 shrink-0">
          <span>Strict anti-cheat mode is active. Please enter fullscreen for exam integrity.</span>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-2.5 py-0.5 rounded bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-bold"
          >
            Enter Fullscreen
          </button>
        </div>
      )}

      {/* Low time warning banner */}
      {isTimeLow && (
        <div className="bg-red-600 text-white text-xs font-semibold px-4 py-1 text-center shrink-0">
          Warning: Less than 5 minutes remaining! The exam will auto-submit automatically at 00:00:00.
        </div>
      )}

      {/* MAIN SPLIT BODY */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT WORKSPACE (~75%) */}
        <div className="flex-1 flex flex-col min-w-0 bg-white">
          {/* SECTION TABS */}
          <div className="bg-slate-100/90 border-b border-slate-200 px-3 sm:px-5 py-2 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap no-scrollbar shrink-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mr-1 shrink-0">Sections:</span>
            {sectionBreakdown.map((sec) => {
              const isActive = sec.section === activeSection;
              const done = sec.answered + sec.answered_marked;
              return (
                <button
                  key={sec.section}
                  type="button"
                  onClick={() => handleSelectSection(sec.section)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition ${
                    isActive
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{sec.section}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {done}/{sec.total}
                  </span>
                </button>
              );
            })}
          </div>

          {/* QUESTION META BAR (Topic/Tag/OrigID deliberately HIDDEN during exam!) */}
          <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="text-sm sm:text-base font-semibold text-slate-900 tabular-nums">
                Question No. {currentQuestion.attemptNumber}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide border ${
                  currentQuestion.type === 'MCQ'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : currentQuestion.type === 'MSQ'
                      ? 'bg-purple-50 text-purple-700 border-purple-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {currentQuestion.type}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs font-medium tabular-nums">
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                +{currentQuestion.marks} {currentQuestion.marks === 1 ? 'Mark' : 'Marks'}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-md border ${
                  currentQuestion.type === 'MCQ'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                Neg: {currentQuestion.negLabel}
              </span>
            </div>
          </div>

          {/* QUESTION CONTENT & RESPONSE INPUT (Scrollable) */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5 pb-8 select-text">
            <div className="max-w-3xl space-y-6">
              <div className="text-[14px] sm:text-[15px] leading-relaxed text-slate-900 max-w-full overflow-x-hidden">
                <MathMarkdown content={currentQuestion.question} />
              </div>

              {/* MCQ */}
              {currentQuestion.type === 'MCQ' && (
                <div className="space-y-2.5 pt-1">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Select ONE correct option
                  </div>
                  {(['A', 'B', 'C', 'D'] as const).map((label) => {
                    const selected = currentResp.response === label;
                    return (
                      <label
                        key={label}
                        className={`flex items-start gap-3 p-3.5 min-h-[48px] rounded-xl border cursor-pointer transition ${
                          selected
                            ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600/20'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`mcq_${currentQuestion.key}`}
                          checked={selected}
                          onChange={() => handleMcqChange(label)}
                          className="mt-1 w-4 h-4 accent-blue-600 shrink-0"
                        />
                        <span className="font-semibold text-slate-700 shrink-0 w-5 tabular-nums">{label}.</span>
                        <div className="flex-1 min-w-0 text-[15px] leading-relaxed text-slate-900">
                          <MathMarkdown content={currentQuestion.options[label] || ''} inline />
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* MSQ */}
              {currentQuestion.type === 'MSQ' && (
                <div className="space-y-2.5 pt-1">
                  <div className="text-[11px] font-semibold text-purple-700 uppercase tracking-wider">
                    Select ALL correct options (Multiple Select — no negative marking)
                  </div>
                  {(['A', 'B', 'C', 'D'] as const).map((label) => {
                    const checked = selectedMsqSet.has(label);
                    return (
                      <label
                        key={label}
                        className={`flex items-start gap-3 p-3.5 min-h-[48px] rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'border-purple-600 bg-purple-50/50 ring-1 ring-purple-600/20'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleMsqToggle(label)}
                          className="mt-1 w-4 h-4 accent-purple-600 shrink-0"
                        />
                        <span className="font-semibold text-slate-700 shrink-0 w-5 tabular-nums">{label}.</span>
                        <div className="flex-1 min-w-0 text-[15px] leading-relaxed text-slate-900">
                          <MathMarkdown content={currentQuestion.options[label] || ''} inline />
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* NAT (with physical keyboard + GATE virtual numeric keypad) */}
              {currentQuestion.type === 'NAT' && (
                <div className="pt-1 space-y-3 w-full max-w-[320px]">
                  <div className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">
                    Enter Numerical Answer (type or use keypad)
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={currentResp.response}
                      onChange={(e) => updateCurrentResponseValue(sanitizeNatInput(e.target.value))}
                      placeholder="Enter value..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 font-mono tabular-nums text-xl font-semibold text-right text-slate-900 placeholder:text-slate-300 transition"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      {['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handleNatKeypad(k)}
                          className="h-11 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 hover:border-slate-300 active:scale-95 font-mono tabular-nums text-base font-semibold text-slate-800 transition"
                        >
                          {k}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleNatKeypad('BACKSPACE')}
                        className="col-span-2 h-11 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 active:scale-[0.98] text-amber-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                      >
                        <Delete className="w-4 h-4" />
                        Backspace
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNatKeypad('CLEAR')}
                        className="h-11 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 active:scale-[0.98] text-rose-700 text-xs font-semibold transition"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ACTION FOOTER BAR (compact safe-area on mobile, balanced grouping on desktop) */}
          <footer className="bg-slate-50 border-t border-slate-200 px-3 sm:px-6 pt-2.5 sm:py-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMarkForReviewAndNext}
                className="px-3 sm:px-3.5 py-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs sm:text-sm font-medium transition"
              >
                <span className="sm:hidden">Review</span>
                <span className="hidden sm:inline">Mark for Review &amp; Next</span>
              </button>
              <button
                type="button"
                onClick={handleClearResponse}
                className="px-3 sm:px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs sm:text-sm font-medium transition"
              >
                Clear
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={handlePrevious}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs sm:text-sm font-medium transition"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="sm:hidden">Prev</span>
                <span className="hidden sm:inline">Previous</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAndNext}
                className="px-3 sm:px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs sm:text-sm font-medium transition whitespace-nowrap"
              >
                Save &amp; Next
              </button>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(true)}
                className="lg:hidden inline-flex items-center gap-1 px-3 sm:px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-medium transition"
              >
                <Send className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                Submit
              </button>
            </div>
          </footer>
        </div>

        {/* Collapse/Expand Toggle Tab (desktop lg+) */}
        <button
          type="button"
          onClick={() => setPaletteOpen((o) => !o)}
          className="hidden lg:flex items-center justify-center w-4 bg-slate-200 hover:bg-slate-300 border-l border-r border-slate-300 text-slate-600 shrink-0"
          title={paletteOpen ? 'Collapse Question Palette' : 'Expand Question Palette'}
        >
          {paletteOpen ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>

        {/* RIGHT SIDEBAR PALETTE (desktop lg+) */}
        {paletteOpen && (
          <aside className="hidden lg:flex flex-col w-[300px] xl:w-[320px] bg-slate-50 border-l border-slate-200 shrink-0 min-h-0">
            {/* Candidate mini profile */}
            <div className="p-3.5 bg-white border-b border-slate-200 flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-full bg-[#1e3a5f] text-white flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 truncate">{candidateName}</div>
                <div className="text-[11px] text-slate-500">
                  {attempt.shuffleOptions ? 'Shuffled Qs & Options' : 'Shuffled Questions'}
                </div>
              </div>
            </div>

            {/* Authentic 5-State GATE Legend with Live Counts */}
            <div className="p-3.5 border-b border-slate-200 bg-white grid grid-cols-2 gap-x-2.5 gap-y-2.5 text-[11px] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <GatePaletteBadge status="answered" label={overallCounts.answered} size="sm" className="shrink-0" />
                <span className="text-slate-600 leading-tight font-medium truncate">Answered</span>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <GatePaletteBadge status="not_answered" label={overallCounts.not_answered} size="sm" className="shrink-0" />
                <span className="text-slate-600 leading-tight font-medium truncate">Not Answered</span>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <GatePaletteBadge status="not_visited" label={overallCounts.not_visited} size="sm" className="shrink-0" />
                <span className="text-slate-600 leading-tight font-medium truncate">Not Visited</span>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <GatePaletteBadge status="marked" label={overallCounts.marked} size="sm" className="shrink-0" />
                <span className="text-slate-600 leading-tight font-medium truncate">Marked</span>
              </div>
              <div className="col-span-2 flex items-center gap-2 pt-0.5 border-t border-slate-100">
                <GatePaletteBadge status="answered_marked" label={overallCounts.answered_marked} size="sm" className="shrink-0" />
                <span className="text-slate-600 leading-tight font-medium">
                  Answered &amp; Marked <span className="text-emerald-700 font-semibold">(evaluated)</span>
                </span>
              </div>
            </div>

            {/* Section Palette Header */}
            <div className="px-3.5 py-2 bg-[#1e3a5f] text-white text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
              <span className="truncate">{activeSection}</span>
              <span className="text-slate-300 font-normal text-[11px] shrink-0">Palette</span>
            </div>

            {/* Clickable Question Grid */}
            <div className="flex-1 overflow-y-auto p-3.5">
              <div className="grid grid-cols-5 gap-2">
                {sectionQuestions.map(({ q, idx }) => {
                  const st = responses[q.key]?.status || 'not_visited';
                  return (
                    <GatePaletteBadge
                      key={q.key}
                      status={st}
                      label={q.attemptNumber}
                      active={idx === activeIndex}
                      className="!w-full !h-auto aspect-square text-xs"
                      onClick={() => goToIndex(idx)}
                      title={`Question ${q.attemptNumber} (${q.type}, +${q.marks})`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Sidebar Submit Footer */}
            <div className="p-3.5 bg-white border-t border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(true)}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                Submit Exam
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* MOBILE / TABLET SLIDE-OVER QUESTION PALETTE DRAWER (< lg) */}
      {mobilePaletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] lg:hidden flex justify-end"
          onClick={() => setMobilePaletteOpen(false)}
        >
          <div
            className="w-[88vw] max-w-[340px] h-full bg-[#eaf1f8] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#1e3a5f] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <LayoutGrid className="w-4 h-4 text-amber-300" />
                <span>Question Palette</span>
              </div>
              <button
                type="button"
                onClick={() => setMobilePaletteOpen(false)}
                className="p-1.5 rounded hover:bg-white/15"
                aria-label="Close palette"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick action shortcuts for mobile */}
            <div className="px-3 py-2 bg-white border-b border-slate-200 flex items-center gap-2 text-xs shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobilePaletteOpen(false);
                  setInstructionsOpen(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
              >
                <Info className="w-3.5 h-3.5 text-sky-600" /> Instructions
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePaletteOpen(false);
                  setPaperModalOpen(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
              >
                <FileText className="w-3.5 h-3.5 text-sky-600" /> Full Paper
              </button>
            </div>

            {/* 5-state legend */}
            <div className="p-3 border-b border-slate-300 bg-white/90 grid grid-cols-2 gap-x-2 gap-y-2 text-[11px] shrink-0">
              <div className="flex items-center gap-2">
                <GatePaletteBadge status="answered" label={overallCounts.answered} size="sm" />
                <span className="text-slate-700 font-medium">Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <GatePaletteBadge status="not_answered" label={overallCounts.not_answered} size="sm" />
                <span className="text-slate-700 font-medium">Not Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <GatePaletteBadge status="not_visited" label={overallCounts.not_visited} size="sm" />
                <span className="text-slate-700 font-medium">Not Visited</span>
              </div>
              <div className="flex items-center gap-2">
                <GatePaletteBadge status="marked" label={overallCounts.marked} size="sm" />
                <span className="text-slate-700 font-medium">Marked</span>
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <GatePaletteBadge status="answered_marked" label={overallCounts.answered_marked} size="sm" />
                <span className="text-slate-700 font-medium">
                  Ans &amp; Marked <span className="text-emerald-700 font-bold">(evaluated)</span>
                </span>
              </div>
            </div>

            {/* Section filter strip */}
            <div className="px-3 py-2 bg-[#2a6bb5] text-white flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {sectionBreakdown.map((sec) => (
                <button
                  key={sec.section}
                  type="button"
                  onClick={() => handleSelectSection(sec.section)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap ${
                    sec.section === activeSection ? 'bg-white text-[#1e3a5f]' : 'bg-white/15 text-white'
                  }`}
                >
                  {sec.section}
                </button>
              ))}
            </div>

            {/* Clickable question grid (auto-closes drawer on tap!) */}
            <div className="flex-1 overflow-y-auto p-3.5">
              <div className="grid grid-cols-5 gap-2">
                {sectionQuestions.map(({ q, idx }) => {
                  const st = responses[q.key]?.status || 'not_visited';
                  return (
                    <GatePaletteBadge
                      key={q.key}
                      status={st}
                      label={q.attemptNumber}
                      active={idx === activeIndex}
                      className="!w-full !h-auto aspect-square text-xs"
                      onClick={() => {
                        goToIndex(idx);
                        setMobilePaletteOpen(false);
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="p-3 bg-white border-t border-slate-300 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobilePaletteOpen(false);
                  setSubmitModalOpen(true);
                }}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                Submit Exam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DRAGGABLE GATE VIRTUAL SCIENTIFIC CALCULATOR */}
      <ScientificCalculator open={calcOpen} onClose={() => setCalcOpen(false)} />

      {/* VIEW INSTRUCTIONS MODAL */}
      {instructionsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-2xl w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-slate-100 text-[#1e3a5f] flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
                <h2 className="font-semibold text-base text-slate-900 truncate">Official GATE CBT Exam Instructions</h2>
              </div>
              <button
                type="button"
                onClick={() => setInstructionsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto text-sm leading-relaxed text-slate-700 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
                  <div className="font-semibold text-blue-900">MCQ</div>
                  <div className="text-xs text-blue-700 mt-1 tabular-nums">1-mark: -1/3 wrong<br />2-mark: -2/3 wrong</div>
                </div>
                <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200">
                  <div className="font-semibold text-purple-900">MSQ</div>
                  <div className="text-xs text-purple-700 mt-1">Exact set match only<br />No negative marking</div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="font-semibold text-amber-900">NAT</div>
                  <div className="text-xs text-amber-800 mt-1">Range/tolerance check<br />No negative marking</div>
                </div>
              </div>
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900">Question Palette Status Rules</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-600">
                  <li><strong className="text-slate-800">Answered (Green):</strong> Will be evaluated during grading.</li>
                  <li><strong className="text-slate-800">Answered &amp; Marked for Review (Purple + Green dot):</strong> <em>Will be evaluated</em> per official GATE rules.</li>
                  <li><strong className="text-slate-800">Marked for Review (Purple, no answer):</strong> Will NOT be evaluated.</li>
                  <li><strong className="text-slate-800">Not Answered (Red):</strong> You visited the question but saved no response.</li>
                  <li><strong className="text-slate-800">Not Visited (Grey):</strong> You have not opened the question yet.</li>
                </ul>
              </div>
              <div className="space-y-1">
                <h4 className="font-semibold text-slate-900">Timer &amp; Auto-Submit</h4>
                <p className="text-slate-600">The countdown timer turns red under 5 minutes and automatically submits your exam cleanly at 00:00:00. All progress is auto-saved offline in SQLite every 10 seconds.</p>
              </div>
              <div className="space-y-1 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <h4 className="font-semibold text-amber-900 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-700" />
                  Exam Integrity / Window Switch Rule
                </h4>
                <p className="text-amber-900/90 text-xs leading-relaxed">
                  Switching tabs, minimizing the browser, opening another window/application, or attempting to close the exam window is monitored.
                  You receive <strong>2 warnings</strong>; on the <strong>3rd violation</strong>, your exam is <strong>auto-submitted immediately</strong>.
                </p>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setInstructionsOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium transition"
              >
                Close Instructions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW FULL QUESTION PAPER MODAL (No answers/topics shown!) */}
      {paperModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-4xl w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-slate-100 text-[#1e3a5f] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-semibold text-base text-slate-900 truncate">Full Question Paper</h2>
                  <p className="text-xs text-slate-500 font-mono truncate">{attempt.examId}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaperModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-6 divide-y divide-slate-200">
              {attempt.questions.map((q, idx) => (
                <div key={q.key} className="pt-5 first:pt-0 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 tabular-nums">Q{q.attemptNumber}.</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">{q.section}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 font-semibold">{q.type}</span>
                      <span className="text-xs text-slate-500 tabular-nums">+{q.marks} / {q.negLabel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPaperModalOpen(false);
                        goToIndex(idx);
                      }}
                      className="text-xs font-medium text-blue-600 hover:underline tabular-nums"
                    >
                      Jump to Q{q.attemptNumber} →
                    </button>
                  </div>
                  <div className="text-sm leading-relaxed text-slate-800">
                    <MathMarkdown content={q.question} />
                  </div>
                  {(q.type === 'MCQ' || q.type === 'MSQ') && (
                    <div className="grid sm:grid-cols-2 gap-2 text-sm text-slate-700 pt-1">
                      {(['A', 'B', 'C', 'D'] as const).map((lbl) => (
                        <div key={lbl} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="font-semibold mr-1.5">{lbl})</span>
                          <MathMarkdown content={q.options[lbl] || ''} inline />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setPaperModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium transition"
              >
                Back to Exam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROCTORING WARNING MODAL (Warnings 1 & 2 before Auto-Submit) */}
      {warningModal.open && (
        <div className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl border border-red-300 max-w-md w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden">
            <div
              className={`px-5 py-4 text-white flex items-center gap-3 shrink-0 ${
                warningModal.count >= MAX_WARNINGS ? 'bg-red-700' : 'bg-amber-600'
              }`}
            >
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider opacity-90">
                  {warningModal.count >= MAX_WARNINGS ? 'Final Warning' : 'Exam Focus Warning'}
                </div>
                <h3 className="text-base font-semibold leading-tight tabular-nums">
                  Warning {warningModal.count} of {MAX_WARNINGS}
                </h3>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-sm text-slate-700">
              <p className="font-medium text-slate-900">{warningModal.reason}</p>
              {warningModal.count >= MAX_WARNINGS ? (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 font-medium text-xs leading-relaxed">
                  FINAL WARNING (2 of 2): One more tab switch, minimize, or app switch will <strong>AUTOMATICALLY SUBMIT</strong> your exam.
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  Warning 1 of 2: You left the exam window. Leaving again will give your final warning.
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={() => {
                    toggleFullscreen();
                    setWarningModal((w) => ({ ...w, open: false }));
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium transition"
                >
                  Return in Fullscreen
                </button>
              )}
              <button
                type="button"
                onClick={() => setWarningModal((w) => ({ ...w, open: false }))}
                className="px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-medium transition"
              >
                I Understand, Resume
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AUTO-SUBMITTING FOR VIOLATIONS OVERLAY */}
      {autoSubmittedForViolation && (
        <div className="fixed inset-0 z-[70] bg-red-950/85 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-red-200 max-w-md w-full p-6 text-center space-y-3">
            <ShieldAlert className="w-11 h-11 text-red-600 mx-auto" />
            <h3 className="text-lg font-semibold text-red-700">Exam Auto-Submitted</h3>
            <p className="text-sm text-slate-600 leading-relaxed tabular-nums">
              Maximum allowed warnings ({MAX_WARNINGS}) were exceeded. Your saved responses are being evaluated now...
            </p>
          </div>
        </div>
      )}

      {/* SUBMIT CONFIRMATION MODAL */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-2xl w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <h2 className="font-semibold text-base text-slate-900">Exam Submission Summary</h2>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <p className="text-sm text-slate-600">
                Please review your attempt summary below before final submission.{' '}
                {attempt.isTimed ? (
                  <>
                    Time remaining:{' '}
                    <strong className="font-mono tabular-nums text-slate-900">{formatClock(remainingSeconds)}</strong>.
                  </>
                ) : (
                  <>
                    Elapsed time:{' '}
                    <strong className="font-mono tabular-nums text-slate-900">{formatClock(elapsedSeconds)}</strong>.
                  </>
                )}
              </p>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-3.5 py-2.5 font-semibold">Section</th>
                      <th className="text-right px-2.5 py-2.5 font-semibold">Total</th>
                      <th className="text-right px-2.5 py-2.5 font-semibold text-emerald-700">Answered</th>
                      <th className="text-right px-2.5 py-2.5 font-semibold text-purple-700">Ans &amp; Marked*</th>
                      <th className="text-right px-2.5 py-2.5 font-semibold text-rose-700">Not Ans</th>
                      <th className="text-right px-2.5 py-2.5 font-semibold text-purple-600">Marked</th>
                      <th className="text-right px-3.5 py-2.5 font-semibold text-slate-500">Not Visited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {sectionBreakdown.map((sec) => (
                      <tr key={sec.section}>
                        <td className="px-3.5 py-2.5 font-medium text-slate-800">{sec.section}</td>
                        <td className="text-right px-2.5 py-2.5 text-slate-700">{sec.total}</td>
                        <td className="text-right px-2.5 py-2.5 font-semibold text-emerald-700">{sec.answered}</td>
                        <td className="text-right px-2.5 py-2.5 font-semibold text-purple-700">{sec.answered_marked}</td>
                        <td className="text-right px-2.5 py-2.5 text-rose-700">{sec.not_answered}</td>
                        <td className="text-right px-2.5 py-2.5 text-purple-600">{sec.marked}</td>
                        <td className="text-right px-3.5 py-2.5 text-slate-500">{sec.not_visited}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                *Both <strong>Answered</strong> and <strong>Answered &amp; Marked for Review</strong> are counted for official GATE evaluation. Marked (without response) is ignored.
              </p>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSubmitModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 transition disabled:opacity-50"
              >
                Resume Exam
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleFinalSubmit('MANUAL')}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition disabled:opacity-60"
              >
                {submitting ? 'Evaluating...' : 'Confirm & Submit Exam'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
