import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudOff,
  Filter,
  MinusCircle,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Trophy,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatDurationShort, formatScore, formatSignedMarks } from '../lib/format';
import type { PaperSummary, ReviewPayload } from '../types';
import { AppShell } from '../components/AppShell';
import { MathMarkdown } from '../components/MathMarkdown';
import { StartAttemptModal } from '../components/StartAttemptModal';
import { LeaderboardPanel } from '../components/LeaderboardPanel';

type FilterTab = 'all' | 'wrong' | 'unattempted' | 'slowest' | 'msq_nat';

export const ReviewPage: React.FC = () => {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const { user, requireStudent } = useAuth();

  const [data, setData] = useState<ReviewPayload | null>(null);
  const [paperObj, setPaperObj] = useState<PaperSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [activeView, setActiveView] = useState<'solutions' | 'leaderboard'>('solutions');
  const [showReattemptModal, setShowReattemptModal] = useState(false);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const trimmed = (attemptId || '').trim();
        if (!/^-?\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
          throw new Error(`Invalid attempt ID "${trimmed}".`);
        }
        const numericId = Number(trimmed);
        const res = await api.getReview(numericId);
        if (cancelled) return;
        setData(res);
        // If background sync promoted a negative local ID to a positive server ID, normalize URL cleanly
        if (res.attempt.id !== numericId && res.attempt.id > 0) {
          navigate(`/review/${res.attempt.id}`, { replace: true });
        }
        const papers = await api.getPapers();
        if (!cancelled) {
          setPaperObj(papers.find((p) => p.id === res.attempt.paperId || p.examId === res.attempt.examId) || null);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load review report.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [attemptId, user?.regNo, navigate]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    let list = [...data.items];
    if (filter === 'wrong') list = list.filter((i) => i.result === 'wrong');
    else if (filter === 'unattempted') list = list.filter((i) => i.result === 'unattempted');
    else if (filter === 'msq_nat') list = list.filter((i) => i.type === 'MSQ' || i.type === 'NAT');
    else if (filter === 'slowest') list.sort((a, b) => b.timeSpent - a.timeSpent);
    return list;
  }, [data, filter]);

  const handleReattempt = async (opts: { shuffleQuestions: boolean; shuffleOptions: boolean; strictMode: boolean; isTimed: boolean }) => {
    if (!paperObj) return;
    setLaunching(true);
    try {
      const started = await api.startAttempt({
        paperId: paperObj.id,
        shuffleQuestions: opts.shuffleQuestions,
        shuffleOptions: opts.shuffleOptions,
        strictMode: opts.strictMode,
        isTimed: opts.isTimed,
      });
      navigate(`/exam/${started.attemptId}`);
    } catch (err: any) {
      alert(err.message || 'Failed to start re-attempt.');
      setLaunching(false);
    }
  };

  const tabBtn = (key: FilterTab, label: string, count?: number) => (
    <button
      type="button"
      onClick={() => setFilter(key)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
        filter === key
          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
          : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:bg-slate-50'
      }`}
    >
      <span>{label}</span>
      {typeof count === 'number' && (
        <span
          className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
            filter === key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );

  return (
    <AppShell>
      {loading && (
        <div className="space-y-5 animate-pulse">
          <div className="flex items-center justify-between gap-3">
            <div className="h-5 w-48 rounded-lg bg-slate-200" />
            <div className="h-9 w-40 rounded-lg bg-slate-200" />
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap justify-between gap-4">
              <div className="space-y-2 flex-1 min-w-[200px]">
                <div className="h-3.5 w-36 rounded bg-slate-200" />
                <div className="h-7 w-56 rounded bg-slate-200" />
                <div className="h-4 w-80 max-w-full rounded bg-slate-100" />
              </div>
              <div className="h-24 w-40 rounded-xl bg-slate-100" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-4 border-t border-slate-100">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 rounded-lg bg-slate-100" />
              ))}
            </div>
          </div>
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="h-4 w-1/3 rounded bg-slate-200" />
                <div className="h-4 w-full rounded bg-slate-100" />
                <div className="h-4 w-5/6 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{error}</div>
      )}

      {!loading && data && (
        <div className="space-y-5">
          {/* Top Breadcrumb & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/analytics"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Analytics
            </Link>
            {paperObj && (
              <button
                type="button"
                onClick={() => requireStudent(() => setShowReattemptModal(true))}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white font-medium text-sm transition"
              >
                <RotateCcw className="w-4 h-4" />
                Re-attempt (Shuffled)
              </button>
            )}
          </div>

          {/* Summary Scorecard Hero */}
          <div className="bg-white rounded-xl border border-slate-200 border-t-4 border-t-[#1e3a5f] overflow-hidden">
            <div className="p-5 sm:p-6 flex flex-wrap items-start justify-between gap-5">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                  Post-Exam Evaluation Report · {data.attempt.targetExam}
                </div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 break-words">
                  {data.attempt.examId}
                </h1>
                <p className="text-sm text-slate-500 leading-relaxed">{data.attempt.syllabus}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1.5 text-xs text-slate-500">
                  <span className="tabular-nums">Date: {formatDate(data.attempt.sundayDate)}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Shuffle className="w-3.5 h-3.5 text-slate-400" />
                    Seed: <code className="font-mono text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">{data.attempt.shuffleSeed}</code>
                    <span>{data.attempt.shuffleOptions ? '(Q+Options)' : '(Q sequence)'}</span>
                  </span>
                  {data.attempt.submissionReason === 'AUTO_SUBMIT_VIOLATIONS' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 font-semibold border border-red-200 tabular-nums">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Auto-submitted ({data.attempt.violationCount}/3 tab violations)
                    </span>
                  )}
                  {data.attempt.submissionReason === 'TIME_UP' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                      <Clock className="w-3.5 h-3.5" />
                      Auto-submitted (Time Up)
                    </span>
                  )}
                  {data.attempt.syncStatus === 'pending' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                      <CloudOff className="w-3.5 h-3.5" />
                      Saved Offline — will sync automatically when online
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-4 text-center min-w-[152px] shrink-0">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Final Score</div>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums mt-0.5">
                  {formatScore(data.attempt.scorePercent, 1)}%
                </div>
                <div className="text-xs text-slate-600 font-medium tabular-nums mt-0.5">
                  {formatScore(data.attempt.rawScore, 2)} / {formatScore(data.attempt.maxScore, 2)} marks
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 border-t border-slate-200">
              <StatPill label="Accuracy" value={`${formatScore(data.attempt.accuracyPercent, 1)}%`} />
              <StatPill label="Attempt Rate" value={`${formatScore(data.attempt.attemptRatePercent, 1)}%`} />
              <StatPill label="Correct" value={String(data.attempt.correctCount)} color="text-emerald-700" />
              <StatPill label="Wrong" value={String(data.attempt.wrongCount)} color="text-rose-700" />
              <StatPill
                label="Negative Lost"
                value={data.attempt.negativeMarksLost > 0 ? `-${formatScore(data.attempt.negativeMarksLost, 2)}` : '0'}
                color={data.attempt.negativeMarksLost > 0 ? 'text-rose-700' : 'text-slate-900'}
              />
              <StatPill label="Time Taken" value={formatDurationShort(data.attempt.totalTimeSeconds)} />
            </div>
          </div>

          {/* Proctoring Violation Log (if any violations occurred) */}
          {data.attempt.violationCount > 0 && (
            <div className="bg-red-50/70 border border-red-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-800 tabular-nums">
                <ShieldAlert className="w-4 h-4" />
                <span>Proctoring Violation Log ({data.attempt.violationCount} recorded)</span>
              </div>
              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-xs whitespace-nowrap">
                  <thead className="text-red-700 border-b border-red-200">
                    <tr>
                      <th className="text-left py-2 pr-4 font-semibold">#</th>
                      <th className="text-left py-2 pr-4 font-semibold">Event</th>
                      <th className="text-right py-2 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100 text-red-900">
                    {(data.attempt.violationLogs || []).map((log, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-4 font-semibold tabular-nums">{log.count}</td>
                        <td className="py-2 pr-4 font-mono">{log.event}</td>
                        <td className="py-2 text-right tabular-nums">{new Date(log.timestamp).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Top View Switcher: Solutions vs Leaderboard */}
          <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-200">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveView('solutions')}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px ${
                  activeView === 'solutions'
                    ? 'border-[#1e3a5f] text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Report &amp; Solutions
              </button>
              <button
                type="button"
                onClick={() => setActiveView('leaderboard')}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px ${
                  activeView === 'leaderboard'
                    ? 'border-[#1e3a5f] text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Trophy className="w-4 h-4" />
                Leaderboard
              </button>
            </div>
          </div>

          {activeView === 'leaderboard' ? (
            <LeaderboardPanel paperId={data.attempt.paperId} examId={data.attempt.examId} />
          ) : (
            <>
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {tabBtn('all', 'All', data.items.length)}
            {tabBtn('wrong', 'Wrong Only', data.attempt.wrongCount)}
            {tabBtn('unattempted', 'Unattempted', data.attempt.unattemptedCount)}
            {tabBtn('slowest', 'Slowest First')}
            {tabBtn(
              'msq_nat',
              'MSQ / NAT',
              data.items.filter((i) => i.type === 'MSQ' || i.type === 'NAT').length,
            )}
          </div>

          {/* Question-by-Question Review Cards */}
          <div className="space-y-4">
            {filteredItems.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Filter className="w-5 h-5" />
                </div>
                <p className="text-sm text-slate-500">No questions match this filter tab.</p>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  Show All Questions
                </button>
              </div>
            ) : (
              filteredItems.map((item) => {
                const borderColor =
                  item.result === 'correct'
                    ? 'border-l-emerald-500'
                    : item.result === 'wrong'
                      ? 'border-l-rose-500'
                      : 'border-l-slate-300';

                const userSet = new Set(
                  item.type === 'MSQ' && item.userAnswerDisplay
                    ? item.userAnswerDisplay.split(',').filter(Boolean)
                    : item.userAnswerDisplay
                      ? [item.userAnswerDisplay]
                      : [],
                );
                const offSet = new Set(
                  item.type === 'MSQ'
                    ? item.officialAnswerDisplay.split(',').filter(Boolean)
                    : [item.officialAnswerDisplay],
                );

                return (
                  <article
                    key={item.originalQuestionId}
                    className={`bg-white rounded-xl border border-slate-200 border-l-4 ${borderColor} overflow-hidden`}
                  >
                    {/* Header strip */}
                    <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 text-sm tabular-nums">
                          Q{item.attemptNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/70 text-slate-700 font-mono text-[11px] font-medium">
                          {item.originalQuestionId}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                          {item.type}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium">
                          {item.topic}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white text-slate-500 border border-slate-200 text-[11px]">
                          {item.difficulty}
                        </span>
                        {item.tag && (
                          <span className="text-[11px] text-slate-400 italic">#{item.tag}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium tabular-nums">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {item.timeSpent}s
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono font-semibold border ${
                            item.marksAwarded > 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : item.marksAwarded < 0
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {formatSignedMarks(item.marksAwarded)} marks
                        </span>
                        {item.result === 'correct' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-4 h-4" />
                            Correct
                          </span>
                        ) : item.result === 'wrong' ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                            <XCircle className="w-4 h-4" />
                            Wrong
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <MinusCircle className="w-4 h-4" />
                            Unattempted
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Special GATE rule notice for marked states */}
                    {(item.status === 'marked' || item.status === 'answered_marked') && (
                      <div
                        className={`px-5 py-2 text-[11px] font-medium border-b ${
                          item.status === 'answered_marked'
                            ? 'bg-purple-50/70 text-purple-800 border-purple-100'
                            : 'bg-amber-50/70 text-amber-800 border-amber-100'
                        }`}
                      >
                        {item.status === 'answered_marked'
                          ? 'Status: Answered & Marked for Review — COUNTED for official GATE grading.'
                          : 'Status: Marked for Review (no saved answer) — IGNORED during official GATE grading.'}
                      </div>
                    )}

                    {/* Body */}
                    <div className="p-5 sm:p-6 space-y-5">
                      <div className="text-sm sm:text-[15px] leading-relaxed text-slate-900">
                        <MathMarkdown content={item.question} />
                      </div>

                      {/* Options comparison for MCQ/MSQ */}
                      {(item.type === 'MCQ' || item.type === 'MSQ') && (
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          {(['A', 'B', 'C', 'D'] as const).map((dispLabel) => {
                            const opt = item.options[dispLabel];
                            const isUser = item.counted && userSet.has(dispLabel);
                            const isOfficial = offSet.has(dispLabel);
                            let cls = 'bg-slate-50/70 border-slate-200 text-slate-800';
                            if (isOfficial) cls = 'bg-emerald-50/70 border-emerald-400 text-emerald-950';
                            else if (isUser && !isOfficial) cls = 'bg-rose-50/70 border-rose-300 text-rose-950';

                            return (
                              <div key={dispLabel} className={`p-3 rounded-lg border text-sm flex items-start gap-2 ${cls}`}>
                                <span className="font-semibold shrink-0 tabular-nums">{dispLabel})</span>
                                <div className="flex-1 min-w-0 leading-relaxed">
                                  <MathMarkdown content={opt?.text || ''} inline />
                                  {item.optionMap && opt?.originalLabel && opt.originalLabel !== dispLabel && (
                                    <span className="ml-2 text-[10px] font-mono text-slate-500">
                                      (orig {opt.originalLabel})
                                    </span>
                                  )}
                                  {(isOfficial || isUser) && (
                                    <div className="flex gap-1.5 mt-1.5">
                                      {isOfficial && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">
                                          Official
                                        </span>
                                      )}
                                      {isUser && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-white text-[10px] font-semibold ${
                                            isOfficial ? 'bg-blue-600' : 'bg-rose-600'
                                          }`}
                                        >
                                          Your Pick
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Side-by-Side Answer Comparison */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                          <span className="text-xs font-medium text-slate-500">Your Answer</span>
                          <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {item.counted && item.userAnswerDisplay ? item.userAnswerDisplay : '—'}
                          </span>
                        </div>
                        <div className="px-4 py-3 rounded-lg bg-emerald-50/50 border border-emerald-200 flex items-center justify-between gap-3">
                          <span className="text-xs font-medium text-emerald-700">Official Answer</span>
                          <span className="font-mono text-sm font-semibold text-emerald-800 tabular-nums">
                            {item.officialAnswerDisplay}
                            {item.type === 'NAT' && item.tolerance > 0 ? ` (±${item.tolerance})` : ''}
                          </span>
                        </div>
                      </div>
                      {item.optionMap && (item.type === 'MCQ' || item.type === 'MSQ') && (
                        <div className="text-[11px] text-slate-500 -mt-2">
                          Original Doc Key: <strong className="font-mono text-slate-700">{item.officialAnswerOriginal}</strong>
                        </div>
                      )}

                      {/* Step-by-step Explanation */}
                      {item.explanation && (
                        <div className="p-4 sm:p-5 rounded-xl bg-slate-50/90 border border-slate-200 border-l-4 border-l-blue-500 space-y-2">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                            Step-by-Step Solution &amp; Shortcut
                          </div>
                          <div className="text-sm leading-relaxed text-slate-800">
                            <MathMarkdown content={item.explanation} />
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
            </>
          )}
        </div>
      )}

      <StartAttemptModal
        paper={paperObj && showReattemptModal ? paperObj : null}
        loading={launching}
        onClose={() => setShowReattemptModal(false)}
        onConfirm={handleReattempt}
      />
    </AppShell>
  );
};

const StatPill: React.FC<{ label: string; value: string; color?: string }> = ({
  label,
  value,
  color = 'text-slate-900',
}) => (
  <div className="bg-white py-3.5 px-4 text-center">
    <div className="text-[11px] font-medium text-slate-500">{label}</div>
    <div className={`text-lg font-semibold tabular-nums mt-0.5 ${color}`}>{value}</div>
  </div>
);
