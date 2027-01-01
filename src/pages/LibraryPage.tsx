import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  LayoutGrid,
  List,
  Pencil,
  Play,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatScore } from '../lib/format';
import type { PaperSummary } from '../types';
import { AppShell } from '../components/AppShell';
import { StartAttemptModal } from '../components/StartAttemptModal';
import { EditPaperModal } from '../components/EditPaperModal';
import { WaitingLobbyCard } from '../components/WaitingLobbyCard';
import { LeaderboardPanel } from '../components/LeaderboardPanel';

export const LibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, requireStudent } = useAuth();
  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [launchPaper, setLaunchPaper] = useState<PaperSummary | null>(null);
  const [editPaper, setEditPaper] = useState<PaperSummary | null>(null);
  const [leaderboardPaper, setLeaderboardPaper] = useState<PaperSummary | null>(null);
  const [syllabusPaper, setSyllabusPaper] = useState<PaperSummary | null>(null);
  const [launching, setLaunching] = useState(false);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const loadPapers = async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [res, timeRes] = await Promise.all([api.getPapers(), api.getServerTime()]);
      setPapers(res);
      setServerOffsetMs(timeRes.ms - Date.now());
    } catch (err: any) {
      if (!silent) setError(err.message || 'Failed to load paper library.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadPapers();
    const unsub = api.subscribeToPapers(() => loadPapers(true));
    return unsub;
  }, [user?.regNo]);

  const requestStartPaper = (p: PaperSummary) => {
    requireStudent(() => setLaunchPaper(p));
  };

  const handleStartConfirm = async (opts: {
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    strictMode: boolean;
  }) => {
    if (!launchPaper) return;
    setLaunching(true);
    try {
      const started = await api.startAttempt({
        paperId: launchPaper.id,
        shuffleQuestions: opts.shuffleQuestions,
        shuffleOptions: opts.shuffleOptions,
        strictMode: opts.strictMode,
      });
      navigate(`/exam/${started.attemptId}`);
    } catch (err: any) {
      alert(err.message || 'Failed to launch exam.');
      setLaunching(false);
    }
  };

  const handleEditSave = async (paperId: number, updates: any) => {
    await api.updatePaper(paperId, updates);
    await loadPapers(true);
  };

  const handleDeletePaper = async (paper: PaperSummary) => {
    if (!window.confirm(`Delete "${paper.examId}" and all its stored questions & attempts?`)) return;
    try {
      await api.deletePaper(paper.id);
      await loadPapers();
    } catch (err: any) {
      alert(err.message || 'Failed to delete paper.');
    }
  };

  const isPaperLocked = (p: PaperSummary) => {
    if (!p.isScheduled || !p.scheduledStartAt) return false;
    return Date.now() + serverOffsetMs < Date.parse(p.scheduledStartAt);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Sunday Schedule &amp; Paper Library</h1>
            <p className="text-sm text-slate-600">
              Chronological schedule with live countdown sync, optional untimed practice, and shared leaderboards.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-2 ${viewMode === 'table' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                title="Table view"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-2 ${viewMode === 'cards' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                title="Card view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
            <Link
              to="/import"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-semibold shadow-sm"
            >
              <FilePlus2 className="w-4 h-4" />
              Import Paper
            </Link>
          </div>
        </div>

        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
            Loading library...
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{error}</div>
        )}

        {!loading && papers.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
            {typeof navigator !== 'undefined' && !navigator.onLine ? (
              <>
                <p className="text-slate-800 font-semibold text-sm">You are currently offline</p>
                <p className="text-slate-500 text-xs max-w-sm mx-auto">
                  Connect once to download papers for offline use. After that, you can open sun_gate and take exams anytime with Wi-Fi off.
                </p>
              </>
            ) : (
              <p className="text-slate-600 text-sm">No Sunday papers found in your library.</p>
            )}
            <Link
              to="/import"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1e3a5f] text-white text-sm font-semibold"
            >
              <FilePlus2 className="w-4 h-4" />
              Import Your First Paper
            </Link>
          </div>
        )}

        {!loading && papers.length > 0 && viewMode === 'table' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-3">Sunday Date</th>
                    <th className="text-left px-4 py-3">Exam ID &amp; Syllabus</th>
                    <th className="text-center px-3 py-3">Mode / Rules</th>
                    <th className="text-center px-3 py-3">Status</th>
                    <th className="text-center px-3 py-3">Best Score</th>
                    <th className="text-right px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {papers.map((p) => {
                    const locked = isPaperLocked(p);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatDate(p.sundayDate)}
                          </div>
                          <div className="text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5 block">
                            <User className="w-3 h-3" /> {p.createdByName}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900">{p.title || p.examId}</span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                              {p.targetExam}
                            </span>
                            {p.isScheduled && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                                Scheduled
                              </span>
                            )}
                            {p.syncStatus === 'pending' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                Pending sync
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSyllabusPaper(p)}
                            className="text-left group block mt-0.5 max-w-md"
                            title="Click to view full syllabus"
                          >
                            <div className="text-xs text-slate-500 group-hover:text-[#1e3a5f] line-clamp-2 transition">
                              {p.syllabus}
                            </div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2a6bb5] group-hover:underline mt-0.5">
                              <BookOpen className="w-3 h-3" />
                              View Syllabus
                            </span>
                          </button>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {p.totalQuestions} Qs ({p.typeCounts.MCQ} MCQ · {p.typeCounts.MSQ} MSQ · {p.typeCounts.NAT} NAT) · {p.totalMarks} marks
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          <div className="inline-flex flex-col items-center gap-1 text-[11px]">
                            <span className={`px-2 py-0.5 rounded font-semibold ${p.isTimed ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                              {p.isTimed ? `${p.durationMinutes} min` : 'Untimed'}
                            </span>
                            {p.strictMode && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                <ShieldAlert className="w-3 h-3" /> Strict
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          {locked ? (
                            <Link
                              to={`/exam/${p.examId}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              Lobby
                            </Link>
                          ) : p.status === 'Completed' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Completed ({p.completedAttempts})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              <Clock className="w-3.5 h-3.5" />
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          {p.bestScorePercent !== null ? (
                            <div>
                              <div className="font-bold text-[#1e3a5f]">{formatScore(p.bestScorePercent, 1)}%</div>
                              <div className="text-[11px] text-slate-500">
                                {formatScore(p.bestRawScore, 2)} / {p.totalMarks}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {p.isScheduled && locked ? (
                              <WaitingLobbyCard
                                paper={p}
                                serverOffsetMs={serverOffsetMs}
                                onUnlockedStart={() => requestStartPaper(p)}
                                compact
                              />
                            ) : (
                              <>
                                {p.activeAttemptId && (
                                  <Link
                                    to={`/exam/${p.activeAttemptId}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
                                  >
                                    Resume
                                  </Link>
                                )}
                                <button
                                  type="button"
                                  onClick={() => requestStartPaper(p)}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-xs font-semibold ${
                                    p.isScheduled && p.status === 'Pending'
                                      ? 'bg-emerald-600 hover:bg-emerald-700'
                                      : 'bg-[#1e3a5f] hover:bg-[#162d4b]'
                                  }`}
                                >
                                  {p.status === 'Completed' ? (
                                    <>
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Re-attempt
                                    </>
                                  ) : (
                                    <>
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                      {p.isScheduled ? 'Start Exam Now' : 'Start'}
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                            {p.latestCompletedAttemptId && (
                              <Link
                                to={`/review/${p.latestCompletedAttemptId}`}
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#1e3a5f] text-xs font-semibold border border-sky-200"
                                title="View Report & Solutions"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => setLeaderboardPaper(p)}
                              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 transition"
                              title="View Leaderboard"
                            >
                              <Trophy className="w-4 h-4" />
                            </button>
                            {p.canEdit !== false && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditPaper(p)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-[#1e3a5f] hover:bg-slate-100 transition"
                                  title="Edit scheduling / timer / strict mode"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePaper(p)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                                  title="Delete paper"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && papers.length > 0 && viewMode === 'cards' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {papers.map((p) => {
              const locked = isPaperLocked(p);
              if (locked) {
                return (
                  <WaitingLobbyCard
                    key={p.id}
                    paper={p}
                    serverOffsetMs={serverOffsetMs}
                    onUnlockedStart={() => requestStartPaper(p)}
                  />
                );
              }
              return (
                <div
                  key={p.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {formatDate(p.sundayDate)}
                      </span>
                      {p.status === 'Completed' ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Completed
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          Pending
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-[11px] font-bold text-sky-700 uppercase">{p.targetExam}</div>
                      <h3 className="text-base font-bold text-slate-900">{p.title || p.examId}</h3>
                      <button
                        type="button"
                        onClick={() => setSyllabusPaper(p)}
                        className="text-left group w-full mt-1"
                        title="Click to view full syllabus"
                      >
                        <p className="text-xs text-slate-600 group-hover:text-[#1e3a5f] line-clamp-2 transition">
                          {p.syllabus}
                        </p>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2a6bb5] group-hover:underline mt-1">
                          <BookOpen className="w-3 h-3" />
                          View Syllabus
                        </span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {p.totalQuestions} Qs
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {p.totalMarks} marks
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {p.isTimed ? `${p.durationMinutes} min` : 'Untimed'}
                      </span>
                      {p.strictMode && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold border border-amber-200">
                          Strict
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => requestStartPaper(p)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-semibold"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {p.status === 'Completed' ? 'Re-attempt' : 'Start Exam'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeaderboardPaper(p)}
                      className="p-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200"
                      title="Leaderboard"
                    >
                      <Trophy className="w-4 h-4" />
                    </button>
                    {p.canEdit !== false && (
                      <button
                        type="button"
                        onClick={() => setEditPaper(p)}
                        className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200"
                        title="Edit settings"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <StartAttemptModal
        paper={launchPaper}
        loading={launching}
        onClose={() => setLaunchPaper(null)}
        onConfirm={handleStartConfirm}
      />

      <EditPaperModal
        paper={editPaper}
        onClose={() => setEditPaper(null)}
        onSave={handleEditSave}
      />

      {syllabusPaper && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setSyllabusPaper(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-[94vw] max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1e3a5f] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <BookOpen className="w-4 h-4 text-amber-300" />
                <span>Paper Syllabus</span>
              </div>
              <button
                type="button"
                onClick={() => setSyllabusPaper(null)}
                className="p-1 rounded hover:bg-white/15"
                aria-label="Close syllabus"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                    {syllabusPaper.targetExam}
                  </span>
                  <span className="text-xs text-slate-500">
                    {formatDate(syllabusPaper.sundayDate)}
                  </span>
                  <span className="text-xs text-slate-400">· by {syllabusPaper.createdByName}</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  {syllabusPaper.title || syllabusPaper.examId}
                </h3>
                {syllabusPaper.title && syllabusPaper.title !== syllabusPaper.examId && (
                  <div className="text-xs font-mono text-slate-500">{syllabusPaper.examId}</div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                  {syllabusPaper.totalQuestions} Questions ({syllabusPaper.typeCounts.MCQ} MCQ · {syllabusPaper.typeCounts.MSQ} MSQ · {syllabusPaper.typeCounts.NAT} NAT)
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                  {syllabusPaper.totalMarks} Marks
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                  {syllabusPaper.isTimed ? `${syllabusPaper.durationMinutes} min` : 'Untimed'}
                </span>
                {syllabusPaper.strictMode && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                    <ShieldAlert className="w-3.5 h-3.5" /> Strict Mode
                  </span>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Full Syllabus Topics
                </div>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {syllabusPaper.syllabus}
                </p>
                {syllabusPaper.syllabus.includes(',') && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200">
                    {syllabusPaper.syllabus
                      .split(/[,;\n]+/)
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .map((topic, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-full bg-white border border-slate-300 text-xs font-medium text-slate-700"
                        >
                          {topic}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyllabusPaper(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-200"
              >
                Close
              </button>
              {!isPaperLocked(syllabusPaper) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = syllabusPaper;
                    setSyllabusPaper(null);
                    requestStartPaper(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-semibold"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {syllabusPaper.status === 'Completed' ? 'Re-attempt' : 'Start Exam'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {leaderboardPaper && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4">
          <div className="max-w-3xl w-[94vw] max-h-[90dvh] overflow-y-auto relative">
            <button
              type="button"
              onClick={() => setLeaderboardPaper(null)}
              className="absolute -top-3 -right-3 z-10 w-8 h-8 rounded-full bg-white text-slate-700 shadow-lg border border-slate-200 flex items-center justify-center hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
            <LeaderboardPanel paperId={leaderboardPaper.id} examId={leaderboardPaper.examId} />
          </div>
        </div>
      )}
    </AppShell>
  );
};
