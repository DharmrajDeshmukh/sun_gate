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
  Play,
  Plus,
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

  const handleStartConfirm = async (opts: { shuffleQuestions: boolean; shuffleOptions: boolean; strictMode: boolean; isTimed: boolean }) => {
    if (!launchPaper) return;
    setLaunching(true);
    try {
      const res = await api.startAttempt({
        paperId: launchPaper.id,
        shuffleQuestions: opts.shuffleQuestions,
        shuffleOptions: opts.shuffleOptions,
        strictMode: opts.strictMode,
        isTimed: opts.isTimed,
      });
      navigate(`/exam/${res.attemptId}`);
    } catch (err: any) {
      alert(err.message || 'Could not start exam.');
      setLaunching(false);
    }
  };

  const handleDeleteAttempt = async (attemptId: number, examId: string) => {
    if (!window.confirm(`Delete this attempt for ${examId}?`)) return;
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
        {/* Calm Executive Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Performance Analytics
            </h1>
            <p className="text-sm text-slate-500">
              {user
                ? `Private growth metrics for ${user.displayName} (${user.regNo}).`
                : 'Personal score trends, accuracy, negative leakage, and topic mastery.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {nextPendingPaper && (
              <button
                type="button"
                onClick={() => requestStartPaper(nextPendingPaper)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium transition shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {nextPendingPaper.status === 'Pending' ? 'Start Next Exam' : 'Practice Again'}
              </button>
            )}
            <Link
              to="/import"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
            >
              <Plus className="w-4 h-4 text-slate-500" />
              Import
            </Link>
          </div>
        </div>

        {/* Skeleton Loader */}
        {loading && (
          <div className="space-y-5 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 h-28" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-xl border border-slate-200 p-5 h-72" />
              <div className="bg-white rounded-xl border border-slate-200 p-5 h-72" />
            </div>
          </div>
        )}

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">{error}</div>
        )}

        {!loading && data && (
          <>
            {/* Executive KPI Row (grid-cols-2 lg:grid-cols-4 gap-4) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                icon={<Award className="w-4 h-4 text-[#1e3a5f]" />}
                label="Tests Completed"
                value={String(data.kpis.totalTests)}
                sub={`${papers.length} paper(s) available`}
              />
              <KpiCard
                icon={<TrendingUp className="w-4 h-4 text-blue-600" />}
                label="Average Score"
                value={data.kpis.totalTests > 0 ? `${formatScore(data.kpis.avgScorePercent, 1)}%` : '—'}
                sub={
                  data.kpis.totalTests > 0
                    ? `Best: ${formatScore(data.kpis.bestScorePercent, 1)}% (${formatScore(data.kpis.bestScoreRaw, 1)}/${formatScore(data.kpis.bestScoreMax, 0)})`
                    : 'No attempts yet'
                }
              />
              <KpiCard
                icon={<Target className="w-4 h-4 text-emerald-600" />}
                label="Overall Accuracy"
                value={data.kpis.totalTests > 0 ? `${formatScore(data.kpis.overallAccuracyPercent, 1)}%` : '—'}
                sub={`${data.kpis.totalCorrect} correct · ${data.kpis.totalWrong} wrong`}
              />
              <KpiCard
                icon={<AlertTriangle className="w-4 h-4 text-rose-600" />}
                label="Negative Marks Lost"
                value={data.kpis.totalTests > 0 ? `−${formatScore(data.kpis.totalNegativeMarksLost, 2)}` : '0'}
                sub={
                  data.kpis.totalTests > 0
                    ? `Avg pace: ${formatScore(data.kpis.avgTimePerQuestion, 0)}s / question`
                    : 'MCQ penalty leakage'
                }
                danger={data.kpis.totalNegativeMarksLost > 0}
              />
            </div>

            {data.kpis.totalTests === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
                <div className="w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center mx-auto">
                  <TrendingUp className="w-5 h-5 text-slate-400" />
                </div>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Complete your first Sunday mock exam to unlock score trends, topic mastery, and speed analysis.
                </p>
                {nextPendingPaper ? (
                  <button
                    type="button"
                    onClick={() => requestStartPaper(nextPendingPaper)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start Exam
                  </button>
                ) : (
                  <Link
                    to="/library"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium"
                  >
                    Browse Library
                  </Link>
                )}
              </div>
            ) : (
              <>
                {/* Balanced 2-Column Chart Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <ChartCard title="Score Growth" subtitle="Score %, raw marks, and trendline across Sundays">
                    <ResponsiveContainer width="100%" height={270}>
                      <LineChart data={data.growthSeries} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                        <YAxis yAxisId="pct" unit="%" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis yAxisId="raw" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line yAxisId="pct" type="monotone" dataKey="scorePercent" name="Score %" stroke="#2563eb" strokeWidth={2} dot={{ r: 3.5 }} />
                        <Line yAxisId="pct" type="monotone" dataKey="trendScorePercent" name="Trend %" stroke="#f59e0b" strokeWidth={1.75} strokeDasharray="5 4" dot={false} />
                        <Line yAxisId="raw" type="monotone" dataKey="rawScore" name="Raw Marks" stroke="#10b981" strokeWidth={1.75} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard title="Accuracy vs Attempt Rate" subtitle="Execution balance across completed tests">
                    <ResponsiveContainer width="100%" height={270}>
                      <ComposedChart data={data.growthSeries} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                        <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="attemptRatePercent" name="Attempt Rate %" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={36} />
                        <Line type="monotone" dataKey="accuracyPercent" name="Accuracy %" stroke="#1e3a5f" strokeWidth={2} dot={{ r: 3.5 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard title="Negative Marks Leakage" subtitle="MCQ wrong-answer penalty per test">
                    <ResponsiveContainer width="100%" height={270}>
                      <BarChart data={data.growthSeries} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }}
                          formatter={(val: any) => [`−${formatScore(Number(val), 2)} marks`, 'Penalty']}
                        />
                        <Bar dataKey="negativeMarksLost" name="Penalty Lost" fill="#ef4444" radius={[4, 4, 0, 0]} maxBarSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard title="Question-Type Breakdown" subtitle="Accuracy % and average time by type">
                    <ResponsiveContainer width="100%" height={270}>
                      <BarChart data={data.byType} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="type" tick={{ fontSize: 12, fill: '#334155', fontWeight: 500 }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                        <YAxis yAxisId="acc" unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis yAxisId="time" orientation="right" unit="s" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar yAxisId="acc" dataKey="accuracyPercent" name="Accuracy %" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={36} />
                        <Bar yAxisId="time" dataKey="avgTime" name="Avg Time (s)" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>

                  <ChartCard title="Topic Mastery (Weakest First)" subtitle="Red <50% · Amber 50–74% · Green ≥75%">
                    <ResponsiveContainer width="100%" height={Math.max(270, data.topics.length * 38)}>
                      <BarChart data={data.topics} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                        <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="topic" width={115} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }}
                          formatter={(val: any, _name: any, props: any) => [
                            `${formatScore(Number(val), 1)}% (${props.payload.correct}/${props.payload.attempted})`,
                            'Accuracy',
                          ]}
                        />
                        <Bar dataKey="accuracyPercent" name="Accuracy %" radius={[0, 4, 4, 0]} maxBarSize={20}>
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

                  <ChartCard title="Speed vs Accuracy" subtitle="Time spent per question vs outcome">
                    <ResponsiveContainer width="100%" height={270}>
                      <ScatterChart margin={{ top: 12, right: 16, left: -8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" dataKey="timeSpent" name="Time" unit="s" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                        <YAxis
                          type="number"
                          dataKey="outcomeScore"
                          name="Outcome"
                          domain={[-0.3, 1.3]}
                          ticks={[0, 1]}
                          tickFormatter={(v) => (v === 1 ? 'Correct' : 'Wrong')}
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ strokeDasharray: '3 3' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const pt = payload[0].payload;
                            return (
                              <div className="bg-white border border-slate-200 shadow-md rounded-lg p-2.5 text-xs space-y-0.5 tabular-nums">
                                <div className="font-semibold text-slate-900">{pt.examId} · {pt.questionId} ({pt.type})</div>
                                <div className="text-slate-500">{pt.topic}</div>
                                <div className={pt.result === 'Correct' ? 'text-emerald-600 font-medium' : 'text-rose-600 font-medium'}>
                                  {pt.result} · {pt.timeSpent}s
                                </div>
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

            {/* Clean History Table (horizontal dividers only, right-aligned numbers) */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Attempt History</h2>
                  <p className="text-xs text-slate-500">Open full solutions, re-attempt shuffled, or remove entries.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter exam…"
                      className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm focus:border-blue-500"
                    />
                  </div>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white text-slate-700"
                  >
                    <option value="date">Latest First</option>
                    <option value="score">Highest Score</option>
                    <option value="accuracy">Highest Accuracy</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto -mx-2 px-2">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="text-left px-4 py-3 whitespace-nowrap">Date</th>
                      <th className="text-left px-4 py-3">Exam</th>
                      <th className="text-right px-3 py-3 whitespace-nowrap">Score</th>
                      <th className="text-right px-3 py-3 whitespace-nowrap">Accuracy</th>
                      <th className="text-right px-3 py-3 whitespace-nowrap">Penalty</th>
                      <th className="text-right px-3 py-3 whitespace-nowrap">Time</th>
                      <th className="text-right px-4 py-3 whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-10 text-slate-500 text-sm">
                          No completed attempts found.
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((row) => {
                        const paperObj = papers.find((p) => p.id === row.paperId) || null;
                        return (
                          <tr key={row.attemptId} className="hover:bg-slate-50/70 transition">
                            <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600 tabular-nums">
                              {formatDate(row.sundayDate)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">{row.examId}</span>
                                {row.submissionReason === 'AUTO_SUBMIT_VIOLATIONS' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                    <ShieldAlert className="w-3 h-3" /> Auto ({row.violationCount}/3)
                                  </span>
                                )}
                                {row.syncStatus === 'pending' && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-medium">
                                    Unsynced
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[260px]">{row.syllabus}</div>
                            </td>
                            <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                              <div className="font-semibold text-slate-900">{formatScore(row.scorePercent, 1)}%</div>
                              <div className="text-[11px] text-slate-500">
                                {formatScore(row.rawScore, 2)} / {formatScore(row.maxScore, 2)}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                              <div className="font-medium text-slate-800">{formatScore(row.accuracyPercent, 1)}%</div>
                              <div className="text-[11px] text-slate-500">
                                {row.correctCount}✓ {row.wrongCount}✗ {row.unattemptedCount}–
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-medium text-rose-600 whitespace-nowrap tabular-nums">
                              {row.negativeMarksLost > 0 ? `−${formatScore(row.negativeMarksLost, 2)}` : '0'}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-600 whitespace-nowrap tabular-nums">
                              {formatDurationShort(row.totalTimeSeconds)}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <Link
                                  to={`/review/${row.attemptId}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Review
                                </Link>
                                {paperObj && (
                                  <button
                                    type="button"
                                    onClick={() => requestStartPaper(paperObj)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Re-attempt
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAttempt(row.attemptId, row.examId)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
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
  <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-2 min-w-0">
    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
      <span className="truncate">{label}</span>
      <span className="shrink-0">{icon}</span>
    </div>
    <div className={`text-2xl font-semibold tracking-tight tabular-nums ${danger ? 'text-rose-600' : 'text-slate-900'}`}>
      {value}
    </div>
    <div className="text-xs text-slate-500 truncate tabular-nums" title={sub}>{sub}</div>
  </div>
);

const ChartCard: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <div className="bg-white rounded-xl border border-slate-200 p-5 overflow-hidden">
    <div className="mb-4">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
    </div>
    {children}
  </div>
);
