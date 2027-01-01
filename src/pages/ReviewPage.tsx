import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudOff,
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
        const res = await api.getReview(Number(attemptId));
        if (cancelled) return;
        setData(res);
        const papers = await api.getPapers();
        if (!cancelled) {
          setPaperObj(papers.find((p) => p.id === res.attempt.paperId) || null);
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
  }, [attemptId, user?.regNo]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    let list = [...data.items];
    if (filter === 'wrong') list = list.filter((i) => i.result === 'wrong');
    else if (filter === 'unattempted') list = list.filter((i) => i.result === 'unattempted');
    else if (filter === 'msq_nat') list = list.filter((i) => i.type === 'MSQ' || i.type === 'NAT');
    else if (filter === 'slowest') list.sort((a, b) => b.timeSpent - a.timeSpent);
    return list;
  }, [data, filter]);

  const handleReattempt = async (opts: { shuffleQuestions: boolean; shuffleOptions: boolean; strictMode: boolean }) => {
    if (!paperObj) return;
    setLaunching(true);
    try {
      const started = await api.startAttempt({
        paperId: paperObj.id,
        shuffleQuestions: opts.shuffleQuestions,
        shuffleOptions: opts.shuffleOptions,
        strictMode: opts.strictMode,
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
      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition border ${
        filter === key
          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-sm'
          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
      }`}
    >
      {label}
      {typeof count === 'number' && (
        <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] ${filter === key ? 'bg-white/20' : 'bg-slate-100'}`}>
          {count}
        </span>
      )}
    </button>
  );

  return (
    <AppShell>
      {loading && (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
          Loading post-exam report &amp; solutions...
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{error}</div>
      )}

      {!loading && data && (
        <div className="space-y-6">
          {/* Top Breadcrumb & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/analytics"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2a6bb5] hover:underline"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Analytics Dashboard
            </Link>
            {paperObj && (
              <button
                type="button"
                onClick={() => requireStudent(() => setShowReattemptModal(true))}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold text-sm shadow-sm"
              >
                <RotateCcw className="w-4 h-4" />
                Re-attempt (Shuffled)
              </button>
            )}
          </div>

          {/* Summary Scorecard */}
          <div className="bg-gradient-to-r from-[#1e3a5f] to-[#2a6bb5] text-white rounded-2xl p-6 shadow-md space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Post-Exam Evaluation Report · {data.attempt.targetExam}
                </div>
                <h1 className="text-2xl font-bold mt-0.5">{data.attempt.examId}</h1>
                <p className="text-sm text-sky-100 mt-1">{data.attempt.syllabus}</p>
                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-sky-200">
                  <span>Date: {formatDate(data.attempt.sundayDate)}</span>
                  <span className="inline-flex items-center gap-1">
                    <Shuffle className="w-3.5 h-3.5" />
                    Seed: <code className="text-white">{data.attempt.shuffleSeed}</code>
                    {data.attempt.shuffleOptions ? ' (Q+Options shuffled)' : ' (Q sequence shuffled)'}
                  </span>
                  {data.attempt.submissionReason === 'AUTO_SUBMIT_VIOLATIONS' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-600 text-white font-bold border border-red-300">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Auto-submitted ({data.attempt.violationCount}/3 tab violations)
                    </span>
                  )}
                  {data.attempt.submissionReason === 'TIME_UP' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-900 font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      Auto-submitted (Time Up)
                    </span>
                  )}
                  {data.attempt.syncStatus === 'pending' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/50 font-bold">
                      <CloudOff className="w-3.5 h-3.5" />
                      Saved Offline — will sync automatically when online
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-white/15 border border-white/25 rounded-xl px-5 py-3 text-center min-w-[140px]">
                <div className="text-xs uppercase tracking-wider text-sky-100">Final Score</div>
                <div className="text-3xl font-extrabold text-amber-300">
                  {formatScore(data.attempt.scorePercent, 1)}%
                </div>
                <div className="text-xs text-white font-semibold">
                  {formatScore(data.attempt.rawScore, 2)} / {formatScore(data.attempt.maxScore, 2)} marks
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-4 border-t border-white/20 text-center">
              <StatPill label="Accuracy" value={`${formatScore(data.attempt.accuracyPercent, 1)}%`} />
              <StatPill label="Attempt Rate" value={`${formatScore(data.attempt.attemptRatePercent, 1)}%`} />
              <StatPill label="Correct" value={String(data.attempt.correctCount)} color="text-emerald-300" />
              <StatPill label="Wrong" value={String(data.attempt.wrongCount)} color="text-rose-300" />
              <StatPill
                label="Negative Lost"
                value={data.attempt.negativeMarksLost > 0 ? `-${formatScore(data.attempt.negativeMarksLost, 2)}` : '0'}
                color="text-rose-300"
              />
              <StatPill label="Time Taken" value={formatDurationShort(data.attempt.totalTimeSeconds)} />
            </div>
          </div>

          {/* Proctoring Violation Log (if any violations occurred) */}
          {data.attempt.violationCount > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-red-800">
                <ShieldAlert className="w-4 h-4" />
                <span>Proctoring Violation Log ({data.attempt.violationCount} recorded)</span>
              </div>
              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-xs whitespace-nowrap">
                  <thead className="text-red-700 border-b border-red-200">
                    <tr>
                      <th className="text-left py-1.5 pr-3">#</th>
                      <th className="text-left py-1.5 pr-3">Event</th>
                      <th className="text-left py-1.5">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100 text-red-900">
                    {(data.attempt.violationLogs || []).map((log, i) => (
                      <tr key={i}>
                        <td className="py-1.5 pr-3 font-bold">{log.count}</td>
                        <td className="py-1.5 pr-3 font-mono">{log.event}</td>
                        <td className="py-1.5">{new Date(log.timestamp).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Top View Switcher: Solutions vs Leaderboard */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <button
              type="button"
              onClick={() => setActiveView('solutions')}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
                activeView === 'solutions'
                  ? 'bg-[#1e3a5f] text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
              }`}
            >
              Report &amp; Solutions
            </button>
            <button
              type="button"
              onClick={() => setActiveView('leaderboard')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition ${
                activeView === 'leaderboard'
                  ? 'bg-amber-400 text-slate-900 shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Trophy className="w-4 h-4" />
              Leaderboard
            </button>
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
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No questions match this filter tab.
              </div>
            ) : (
              filteredItems.map((item) => {
                const borderColor =
                  item.result === 'correct'
                    ? 'border-l-emerald-500'
                    : item.result === 'wrong'
                      ? 'border-l-rose-500'
                      : 'border-l-slate-400';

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
                    className={`bg-white rounded-xl border border-slate-200 border-l-4 ${borderColor} shadow-sm overflow-hidden`}
                  >
                    {/* Header strip */}
                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#1e3a5f] text-sm">
                          Attempt Q{item.attemptNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                          Paper ID: {item.originalQuestionId}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[11px] font-bold">
                          {item.type}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[11px] font-medium border border-indigo-200">
                          {item.topic}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                          {item.difficulty}
                        </span>
                        {item.tag && (
                          <span className="text-[11px] text-slate-500 italic">#{item.tag}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Clock className="w-3.5 h-3.5" />
                          {item.timeSpent}s
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-bold ${
                            item.marksAwarded > 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.marksAwarded < 0
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {formatSignedMarks(item.marksAwarded)} marks
                        </span>
                        {item.result === 'correct' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Correct
                          </span>
                        ) : item.result === 'wrong' ? (
                          <span className="inline-flex items-center gap-1 text-rose-700">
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
                        className={`px-5 py-1.5 text-[11px] font-semibold border-b ${
                          item.status === 'answered_marked'
                            ? 'bg-purple-50 text-purple-800 border-purple-100'
                            : 'bg-amber-50 text-amber-800 border-amber-100'
                        }`}
                      >
                        {item.status === 'answered_marked'
                          ? 'Status: Answered & Marked for Review — COUNTED for official GATE grading.'
                          : 'Status: Marked for Review (no saved answer) — IGNORED during official GATE grading.'}
                      </div>
                    )}

                    {/* Body */}
                    <div className="p-5 space-y-4">
                      <div className="text-sm sm:text-[15px] text-slate-900">
                        <MathMarkdown content={item.question} />
                      </div>

                      {/* Options comparison for MCQ/MSQ */}
                      {(item.type === 'MCQ' || item.type === 'MSQ') && (
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          {(['A', 'B', 'C', 'D'] as const).map((dispLabel) => {
                            const opt = item.options[dispLabel];
                            const isUser = item.counted && userSet.has(dispLabel);
                            const isOfficial = offSet.has(dispLabel);
                            let cls = 'bg-slate-50 border-slate-200 text-slate-800';
                            if (isOfficial) cls = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                            else if (isUser && !isOfficial) cls = 'bg-rose-50 border-rose-400 text-rose-950';

                            return (
                              <div key={dispLabel} className={`p-3 rounded-lg border-2 text-sm flex items-start gap-2 ${cls}`}>
                                <span className="font-bold shrink-0">{dispLabel})</span>
                                <div className="flex-1 min-w-0">
                                  <MathMarkdown content={opt?.text || ''} inline />
                                  {item.optionMap && opt?.originalLabel && opt.originalLabel !== dispLabel && (
                                    <span className="ml-2 text-[10px] font-mono text-slate-500">
                                      (orig {opt.originalLabel})
                                    </span>
                                  )}
                                  <div className="flex gap-1.5 mt-1">
                                    {isOfficial && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                                        Official
                                      </span>
                                    )}
                                    {isUser && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-white text-[10px] font-bold ${
                                          isOfficial ? 'bg-blue-600' : 'bg-rose-600'
                                        }`}
                                      >
                                        Your Pick
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Answer Comparison Bar */}
                      <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-xs sm:text-sm">
                        <div>
                          <span className="text-slate-500 font-medium">Your Answer: </span>
                          <span className="font-mono font-bold text-slate-900">
                            {item.counted && item.userAnswerDisplay ? item.userAnswerDisplay : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 font-medium">Official Answer: </span>
                          <span className="font-mono font-bold text-emerald-700">
                            {item.officialAnswerDisplay}
                            {item.type === 'NAT' && item.tolerance > 0 ? ` (±${item.tolerance})` : ''}
                          </span>
                        </div>
                        {item.optionMap && (item.type === 'MCQ' || item.type === 'MSQ') && (
                          <div className="text-xs text-slate-500">
                            Original Doc Key: <strong className="font-mono">{item.officialAnswerOriginal}</strong>
                          </div>
                        )}
                      </div>

                      {/* Step-by-step Explanation */}
                      {item.explanation && (
                        <div className="p-4 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1.5">
                          <div className="text-xs font-bold uppercase tracking-wider text-[#1e3a5f]">
                            Step-by-Step Solution &amp; Shortcut
                          </div>
                          <div className="text-sm text-slate-800">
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
  color = 'text-white',
}) => (
  <div className="bg-white/10 rounded-lg py-2 px-3">
    <div className="text-[11px] text-sky-200">{label}</div>
    <div className={`text-lg font-bold ${color}`}>{value}</div>
  </div>
);
