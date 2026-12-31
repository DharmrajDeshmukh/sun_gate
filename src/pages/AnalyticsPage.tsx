import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Award,
  Clock,
  Eye,
  FilePlus2,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatDurationShort, formatScore } from '../lib/format';
import type { AnalyticsPayload, PaperSummary } from '../types';
import { AppShell } from '../components/AppShell';
import { StartAttemptModal } from '../components/StartAttemptModal';

export const AnalyticsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, requireStudent } = useAuth();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'score' | 'accuracy'>('date');
  const [launchPaper, setLaunchPaper] = useState<PaperSummary | null>(null);
  const [launching, setLaunching] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [analyticsRes, papersRes] = await Promise.all([api.getAnalytics(), api.getPapers()]);
      setData(analyticsRes);
      setPapers(papersRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const unsub = api.subscribeToPapers(() => {
      api.getPapers().then(setPapers).catch(() => {});
    });
    return unsub;
  }, [user?.regNo]);

  const requestStartPaper = (p: PaperSummary) => {
    requireStudent(() => setLaunchPaper(p));
  };

  const filteredHistory = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = data.history.filter(
      (h) =>
        !q ||
        h.examId.toLowerCase().includes(q) ||
        h.syllabus.toLowerCase().includes(q) ||
        h.targetExam.toLowerCase().includes(q),
    );
    if (sortBy === 'score') return [...list].sort((a, b) => b.scorePercent - a.scorePercent);
    if (sortBy === 'accuracy') return [...list].sort((a, b) => b.accuracyPercent - a.accuracyPercent);
    return list;
  }, [data, search, sortBy]);

  const scatterCorrect = useMemo(
    () => (data?.speedAccuracyPoints || []).filter((p) => p.result === 'Correct'),
    [data],
  );
  const scatterWrong = useMemo(
    () => (data?.speedAccuracyPoints || []).filter((p) => p.result === 'Wrong'),
    [data],
  );

  const handleStartConfirm = async (opts: { shuffleQuestions: boolean; shuffleOptions: boolean; strictMode: boolean }) => {
    if (!launchPaper) return;
    setLaunching(true);
    try {
      const res = await api.startAttempt({
        paperId: launchPaper.id,
        shuffleQuestions: opts.shuffleQuestions,
        shuffleOptions: opts.shuffleOptions,
        strictMode: opts.strictMode,
      });
      navigate(`/exam/${res.attemptId}`);
    } catch (err: any) {
      alert(err.message || 'Could not start exam.');
      setLaunching(false);
    }
  };

  const handleDeleteAttempt = async (attemptId: number, examId: string) => {
    if (!window.confirm(`Delete this attempt for ${examId}? This permanently removes it from SQLite.`)) return;
    try {
      await api.deleteAttempt(attemptId);
      await loadAll();
    } catch (err: any) {
      alert(err.message || 'Failed to delete attempt.');
    }
  };

  const nextPendingPaper = papers.find((p) => p.status === 'Pending') || papers[0] || null;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Hero Header */}
        <div className="bg-gradient-to-r from-[#1e3a5f] to-[#2a6bb5] text-white rounded-2xl p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Historical Growth Dashboard
            </div>
            <h1 className="text-2xl font-bold tracking-tight">GATE CBT Performance &amp; Analytics</h1>
            <p className="text-sm text-sky-100">
              Every Sunday exam, shuffled attempt, negative leakage, and topic mastery saved permanently in SQLite.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {nextPendingPaper && (
              <button
                type="button"
                onClick={() => requestStartPaper(nextPendingPaper)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold text-sm shadow transition"
              >
                <Play className="w-4 h-4 fill-current" />
                {nextPendingPaper.status === 'Pending'
                  ? `Start ${nextPendingPaper.examId}`
                  : `Attempt ${nextPendingPaper.examId}`}
              </button>
            )}
            <Link
              to="/import"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold text-sm border border-white/25 transition"
            >
              <FilePlus2 className="w-4 h-4" />
              Import Sunday Paper
            </Link>
          </div>
        </div>

        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
            Loading analytics from SQLite...
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">
            {error}
          </div>
        )}

        {!loading && data && (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
              <KpiCard
                icon={<Award className="w-4 h-4 text-[#2a6bb5]" />}
                label="Sunday Tests Taken"
                value={String(data.kpis.totalTests)}
                sub={`${papers.length} paper(s) in library`}
              />
              <KpiCard
                icon={<TrendingUp className="w-4 h-4 text-emerald-600" />}
                label="Average Score %"
                value={data.kpis.totalTests > 0 ? `${formatScore(data.kpis.avgScorePercent, 1)}%` : '—'}
                sub="Across completed tests"
              />
              <KpiCard
                icon={<Award className="w-4 h-4 text-amber-600" />}
                label="Best Score"
                value={data.kpis.totalTests > 0 ? `${formatScore(data.kpis.bestScorePercent, 1)}%` : '—'}
                sub={
                  data.kpis.totalTests > 0
                    ? `${formatScore(data.kpis.bestScoreRaw, 2)} / ${formatScore(data.kpis.bestScoreMax, 2)} (${data.kpis.bestExamId})`
                    : 'No attempts yet'
                }
              />
              <KpiCard
                icon={<Target className="w-4 h-4 text-indigo-600" />}
                label="Overall Accuracy"
                value={data.kpis.totalTests > 0 ? `${formatScore(data.kpis.overallAccuracyPercent, 1)}%` : '—'}
                sub={`${data.kpis.totalCorrect}✓ / ${data.kpis.totalWrong}✗`}
              />
              <KpiCard
                icon={<Clock className="w-4 h-4 text-sky-600" />}
                label="Avg Time / Question"
                value={data.kpis.totalTests > 0 ? `${formatScore(data.kpis.avgTimePerQuestion, 1)}s` : '—'}
                sub="Active pacing speed"
              />
              <KpiCard
                icon={<AlertTriangle className="w-4 h-4 text-rose-600" />}
                label="Negative Marks Lost"
                value={data.kpis.totalTests > 0 ? `-${formatScore(data.kpis.totalNegativeMarksLost, 2)}` : '0'}
                sub="MCQ penalty leakage"
                danger={data.kpis.totalNegativeMarksLost > 0}
              />
            </div>

            {data.kpis.totalTests === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center mx-auto">
                  <TrendingUp className="w-7 h-7 text-[#2a6bb5]" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h2 className="text-lg font-bold text-slate-900">No completed attempts yet</h2>
                  <p className="text-sm text-slate-600">
                    Start the preloaded seed paper <strong>SUN_2027_W01_SAMPLE</strong> (6 GATE DA questions across
                    Probability &amp; Statistics) to populate all growth charts, topic mastery bars, and scatter plots.
                  </p>
                </div>
                {nextPendingPaper && (
                  <button
                    type="button"
                    onClick={() => requestStartPaper(nextPendingPaper)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white font-semibold text-sm shadow"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Take Sample Exam Now
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Charts Grid Row 1 */}
                <div className="grid lg:grid-cols-2 gap-5">
                  {/* Growth Line Chart */}
                  <ChartCard title="Score Growth Across Sundays" subtitle="Score %, Raw Marks, and Linear Trendline">
                    <ResponsiveContainer width="100%" height={280}>
                      <LineChart data={data.growthSeries} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="pct" unit="%" tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="raw" orientation="right" tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line
                          yAxisId="pct"
                          type="monotone"
                          dataKey="scorePercent"
                          name="Score %"
                          stroke="#2a6bb5"
                          strokeWidth={2.5}
                          dot={{ r: 4 }}
                        />
                        <Line
                          yAxisId="pct"
                          type="monotone"
                          dataKey="trendScorePercent"
                          name="Trendline %"
                          stroke="#f59e0b"
                          strokeWidth={2}
                          strokeDasharray="6 4"
                          dot={false}
                        />
                        <Line
                          yAxisId="raw"
                          type="monotone"
                          dataKey="rawScore"
                          name="Raw Marks"
                          stroke="#10b981"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  {/* Accuracy vs Attempt Rate */}
                  <ChartCard title="Accuracy vs Attempt Rate" subtitle="Balanced execution over Sunday tests">
                    <ResponsiveContainer width="100%" height={280}>
                      <ComposedChart data={data.growthSeries} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="attemptRatePercent"
                          name="Attempt Rate %"
                          fill="#93c5fd"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={42}
                        />
                        <Line
                          type="monotone"
                          dataKey="accuracyPercent"
                          name="Accuracy %"
                          stroke="#4f46e5"
                          strokeWidth={2.5}
                          dot={{ r: 4 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                {/* Charts Grid Row 2 */}
                <div className="grid lg:grid-cols-2 gap-5">
                  {/* Negative Marks Leakage */}
                  <ChartCard title="Negative Marks Leakage" subtitle="MCQ wrong-answer penalty lost per test">
                    <ResponsiveContainer width="100%" height={270}>
                      <BarChart data={data.growthSeries} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val: any) => [`-${formatScore(Number(val), 2)} marks`, 'Penalty Lost']} />
                        <Bar dataKey="negativeMarksLost" name="Penalty Lost" fill="#ef4444" radius={[4, 4, 0, 0]} maxBarSize={48} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  {/* Question-Type Breakdown */}
                  <ChartCard title="Question-Type Breakdown" subtitle="MCQ vs MSQ vs NAT accuracy % & average time (s)">
                    <ResponsiveContainer width="100%" height={270}>
                      <BarChart data={data.byType} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="type" tick={{ fontSize: 12, fontWeight: 600 }} />
                        <YAxis yAxisId="acc" unit="%" domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="time" orientation="right" unit="s" tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar yAxisId="acc" dataKey="accuracyPercent" name="Accuracy %" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={40} />
                        <Bar yAxisId="time" dataKey="avgTime" name="Avg Time (s)" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                {/* Charts Grid Row 3 */}
                <div className="grid lg:grid-cols-2 gap-5">
                  {/* Topic-wise Mastery */}
                  <ChartCard
                    title="Topic-wise Mastery (Weakest First)"
                    subtitle="Color-coded: Red (<50%), Amber (50–74%), Green (≥75%)"
                  >
                    <ResponsiveContainer width="100%" height={Math.max(260, data.topics.length * 42)}>
                      <BarChart
                        data={data.topics}
                        layout="vertical"
                        margin={{ top: 5, right: 16, left: 4, bottom: 5 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 10 }} />
                        <YAxis type="category" dataKey="topic" width={105} tick={{ fontSize: 10 }} />
                        <Tooltip
                          formatter={(val: any, _name: any, props: any) => [
                            `${formatScore(Number(val), 1)}% (${props.payload.correct}/${props.payload.attempted} correct, avg ${formatScore(props.payload.avgMarks, 2)} marks)`,
                            'Accuracy',
                          ]}
                        />
                        <Bar dataKey="accuracyPercent" name="Accuracy %" radius={[0, 4, 4, 0]} maxBarSize={24}>
                          {data.topics.map((tp, idx) => (
                            <Cell
                              key={idx}
                              fill={tp.accuracyPercent < 50 ? '#ef4444' : tp.accuracyPercent < 75 ? '#f59e0b' : '#10b981'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  {/* Speed vs Accuracy Scatter Plot */}
                  <ChartCard
                    title="Speed vs Accuracy Scatter Plot"
                    subtitle="Time spent per question (seconds) vs Correct / Wrong outcome"
                  >
                    <ResponsiveContainer width="100%" height={280}>
                      <ScatterChart margin={{ top: 15, right: 20, left: 0, bottom: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" dataKey="timeSpent" name="Time" unit="s" tick={{ fontSize: 11 }} />
                        <YAxis
                          type="number"
                          dataKey="outcomeScore"
                          name="Outcome"
                          domain={[-0.3, 1.3]}
                          ticks={[0, 1]}
                          tickFormatter={(v) => (v === 1 ? 'Correct' : 'Wrong')}
                          tick={{ fontSize: 11 }}
                        />
                        <Tooltip
                          cursor={{ strokeDasharray: '3 3' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const pt = payload[0].payload;
                            return (
                              <div className="bg-white border border-slate-300 shadow-lg rounded-lg p-2.5 text-xs space-y-0.5">
                                <div className="font-bold text-slate-900">
                                  {pt.examId} · {pt.questionId} ({pt.type})
                                </div>
                                <div className="text-slate-600">{pt.topic}</div>
                                <div>
                                  Result:{' '}
                                  <strong className={pt.result === 'Correct' ? 'text-emerald-600' : 'text-red-600'}>
                                    {pt.result}
                                  </strong>
                                </div>
                                <div>Time Spent: <strong>{pt.timeSpent}s</strong></div>
                              </div>
                            );
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Scatter name="Correct" data={scatterCorrect} fill="#10b981" />
                        <Scatter name="Wrong" data={scatterWrong} fill="#ef4444" />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>
              </>
            )}

            {/* Filterable History Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Completed Sunday Exam History</h2>
                  <p className="text-xs text-slate-500">Review detailed solutions, re-attempt shuffled, or delete entries.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter by Exam ID or syllabus..."
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2a6bb5]"
                    />
                  </div>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2a6bb5]"
                  >
                    <option value="date">Sort: Latest First</option>
                    <option value="score">Sort: Highest Score</option>
                    <option value="accuracy">Sort: Highest Accuracy</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-4 py-3">Sunday Date</th>
                      <th className="text-left px-4 py-3">Exam ID</th>
                      <th className="text-center px-3 py-3">Score</th>
                      <th className="text-center px-3 py-3">Accuracy</th>
                      <th className="text-center px-3 py-3">Negative Lost</th>
                      <th className="text-center px-3 py-3">Time Taken</th>
                      <th className="text-right px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-slate-500 text-sm">
                          No completed attempts match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((row) => {
                        const paperObj = papers.find((p) => p.id === row.paperId) || null;
                        return (
                          <tr key={row.attemptId} className="hover:bg-slate-50/80 transition">
                            <td className="px-4 py-3 whitespace-nowrap text-slate-700">{formatDate(row.sundayDate)}</td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">{row.examId}</span>
                                {row.submissionReason === 'AUTO_SUBMIT_VIOLATIONS' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                                    <ShieldAlert className="w-3 h-3" />
                                    Auto ({row.violationCount}/3)
                                  </span>
                                )}
                                {row.submissionReason !== 'AUTO_SUBMIT_VIOLATIONS' && row.violationCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    {row.violationCount} warn
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[260px]">
                                {row.syllabus}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center whitespace-nowrap">
                              <div className="font-bold text-[#1e3a5f]">{formatScore(row.scorePercent, 1)}%</div>
                              <div className="text-[11px] text-slate-500">
                                {formatScore(row.rawScore, 2)} / {formatScore(row.maxScore, 2)}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center whitespace-nowrap">
                              <span className="font-semibold text-slate-800">{formatScore(row.accuracyPercent, 1)}%</span>
                              <div className="text-[11px] text-slate-500">
                                {row.correctCount}✓ {row.wrongCount}✗ {row.unattemptedCount}–
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center font-semibold text-rose-600 whitespace-nowrap">
                              {row.negativeMarksLost > 0 ? `-${formatScore(row.negativeMarksLost, 2)}` : '0'}
                            </td>
                            <td className="px-3 py-3 text-center text-slate-600 whitespace-nowrap">
                              {formatDurationShort(row.totalTimeSeconds)}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <Link
                                  to={`/review/${row.attemptId}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#1e3a5f] text-xs font-semibold border border-sky-200"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Report
                                </Link>
                                {paperObj && (
                                  <button
                                    type="button"
                                    onClick={() => requestStartPaper(paperObj)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold border border-amber-200"
                                    title="Re-attempt with fresh shuffle seed"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Re-attempt
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAttempt(row.attemptId, row.examId)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                                  title="Delete attempt"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      <StartAttemptModal
        paper={launchPaper}
        loading={launching}
        onClose={() => setLaunchPaper(null)}
        onConfirm={handleStartConfirm}
      />
    </AppShell>
  );
};

const KpiCard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  danger?: boolean;
}> = ({ icon, label, value, sub, danger = false }) => (
  <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-sm flex flex-col justify-between gap-1.5 sm:gap-2 min-w-0">
    <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-slate-500">
      <span className="truncate">{label}</span>
      <span className="shrink-0">{icon}</span>
    </div>
    <div className={`text-xl sm:text-2xl font-bold tracking-tight ${danger ? 'text-rose-600' : 'text-slate-900'}`}>{value}</div>
    <div className="text-[10px] sm:text-[11px] text-slate-500 truncate" title={sub}>{sub}</div>
  </div>
);

const ChartCard: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-5 shadow-sm overflow-hidden">
    <div className="mb-3">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <p className="text-xs text-slate-500">{subtitle}</p>
    </div>
    {children}
  </div>
);
