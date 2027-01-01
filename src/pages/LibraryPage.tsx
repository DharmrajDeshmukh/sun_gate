import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  LayoutGrid,
  List,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Trophy,
  User,
  WifiOff,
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

type LibraryFilter = 'all' | 'scheduled' | 'upcoming' | 'completed';

export const LibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, requireStudent } = useAuth();
  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [search, setSearch] = useState('');
  const [launchPaper, setLaunchPaper] = useState<PaperSummary | null>(null);
  const [editPaper, setEditPaper] = useState<PaperSummary | null>(null);
  const [leaderboardPaper, setLeaderboardPaper] = useState<PaperSummary | null>(null);
  const [syllabusPaper, setSyllabusPaper] = useState<PaperSummary | null>(null);
  const [launching, setLaunching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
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

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await api.retrySync();
      await loadPapers(true);
    } finally {
      setRefreshing(false);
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
    isTimed: boolean;
  }) => {
    if (!launchPaper) return;
    setLaunching(true);
    try {
      const started = await api.startAttempt({
        paperId: launchPaper.id,
        shuffleQuestions: opts.shuffleQuestions,
        shuffleOptions: opts.shuffleOptions,
        strictMode: opts.strictMode,
        isTimed: opts.isTimed,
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

  const filteredPapers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return papers.filter((p) => {
      const matchesSearch =
        !q ||
        p.examId.toLowerCase().includes(q) ||
        (p.title || '').toLowerCase().includes(q) ||
        p.syllabus.toLowerCase().includes(q) ||
        p.targetExam.toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (filter === 'scheduled') return p.isScheduled;
      if (filter === 'upcoming') return isPaperLocked(p) || p.status === 'Pending';
      if (filter === 'completed') return p.status === 'Completed';
      return true;
    });
  }, [papers, filter, search, serverOffsetMs]);

  const filterPill = (key: LibraryFilter, label: string, count: number) => (
    <button
      key={key}
      type="button"
      onClick={() => setFilter(key)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition tabular-nums border ${
        filter === key
          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      <span>{label}</span>
      <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${filter === key ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
        {count}
      </span>
    </button>
  );

  const counts = useMemo(
    () => ({
      all: papers.length,
      scheduled: papers.filter((p) => p.isScheduled).length,
      upcoming: papers.filter((p) => isPaperLocked(p) || p.status === 'Pending').length,
      completed: papers.filter((p) => p.status === 'Completed').length,
    }),
    [papers, serverOffsetMs],
  );

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Clean page header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Library &amp; Schedule
            </h1>
            <p className="text-sm text-slate-500">
              Browse Sunday mock papers, check syllabi, join scheduled lobbies, and view rankings.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition disabled:opacity-50"
              title="Sync pending papers & refresh latest list from Supabase"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Syncing…' : 'Refresh'}</span>
            </button>
            <Link
              to="/import"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Import Paper</span>
            </Link>
          </div>
        </div>

        {/* Filter strip + Search + View toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
            {filterPill('all', 'All', counts.all)}
            {filterPill('scheduled', 'Scheduled', counts.scheduled)}
            {filterPill('upcoming', 'Upcoming', counts.upcoming)}
            {filterPill('completed', 'Completed', counts.completed)}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exam or syllabus…"
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500"
              />
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-md transition ${viewMode === 'cards' ? 'bg-slate-100 text-slate-900' : 'text-slate-400 hover:text-slate-600'}`}
                title="Card view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md transition ${viewMode === 'table' ? 'bg-slate-100 text-slate-900' : 'text-slate-400 hover:text-slate-600'}`}
                title="Table view"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Skeleton loading state */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 animate-pulse">
                <div className="flex justify-between">
                  <div className="h-4 w-24 bg-slate-200 rounded" />
                  <div className="h-5 w-16 bg-slate-100 rounded-full" />
                </div>
                <div className="space-y-2">
                  <div className="h-5 w-2/3 bg-slate-200 rounded" />
                  <div className="h-3.5 w-full bg-slate-100 rounded" />
                  <div className="h-3.5 w-4/5 bg-slate-100 rounded" />
                </div>
                <div className="flex gap-2">
                  <div className="h-5 w-14 bg-slate-100 rounded" />
                  <div className="h-5 w-14 bg-slate-100 rounded" />
                  <div className="h-5 w-14 bg-slate-100 rounded" />
                </div>
                <div className="h-9 w-full bg-slate-200 rounded-lg mt-4" />
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">{error}</div>
        )}

        {/* Empty state */}
        {!loading && filteredPapers.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
            <div className="w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center mx-auto">
              {typeof navigator !== 'undefined' && !navigator.onLine ? (
                <WifiOff className="w-5 h-5 text-slate-400" />
              ) : (
                <BookOpen className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <p className="text-sm text-slate-600">
              {typeof navigator !== 'undefined' && !navigator.onLine && papers.length === 0
                ? 'Connect once to download papers for offline use.'
                : papers.length === 0
                  ? 'No mock papers in the library yet.'
                  : 'No papers match your current filter.'}
            </p>
            {papers.length === 0 ? (
              <Link
                to="/import"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                Import Paper
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => { setFilter('all'); setSearch(''); }}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium"
              >
                Reset Filters
              </button>
            )}
          </div>
        )}

        {/* Symmetric Card Grid (every card flex flex-col h-full for exact baseline alignment) */}
        {!loading && filteredPapers.length > 0 && viewMode === 'cards' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredPapers.map((p) => {
              const locked = isPaperLocked(p);
              if (locked) {
                return (
                  <div key={p.id} className="h-full flex flex-col gap-2">
                    {p.syncStatus === 'error' && (
                      <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-[11px] text-rose-700">
                        <span className="truncate">
                          <strong>Sync Error:</strong> {p.syncError || 'Failed to publish to Supabase'}
                        </span>
                        <button
                          type="button"
                          onClick={handleManualRefresh}
                          className="shrink-0 font-semibold underline hover:text-rose-900"
                        >
                          Retry
                        </button>
                      </div>
                    )}
                    {p.syncStatus === 'pending' && (
                      <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-[11px] text-amber-800">
                        <span>Pending Sync — not yet visible to others</span>
                        <button
                          type="button"
                          onClick={handleManualRefresh}
                          className="shrink-0 font-semibold underline hover:text-amber-950"
                        >
                          Retry
                        </button>
                      </div>
                    )}
                    <div className="flex-1">
                      <WaitingLobbyCard
                        paper={p}
                        serverOffsetMs={serverOffsetMs}
                        onUnlockedStart={() => requestStartPaper(p)}
                        gridCard
                      />
                    </div>
                  </div>
                );
              }
              return (
                <article
                  key={p.id}
                  className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 p-5 flex flex-col h-full transition"
                >
                  {/* Top meta row */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {formatDate(p.sundayDate)}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {p.syncStatus === 'error' ? (
                        <button
                          type="button"
                          onClick={handleManualRefresh}
                          title={p.syncError || 'Sync failed — click to retry'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        >
                          <AlertCircle className="w-3 h-3" />
                          Sync Error · Retry
                        </button>
                      ) : p.syncStatus === 'pending' ? (
                        <button
                          type="button"
                          onClick={handleManualRefresh}
                          title={p.syncError || 'Pending upload to Supabase — click to retry'}
                          className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                        >
                          Pending Sync
                        </button>
                      ) : p.syncStatus === 'synced' ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50/70 text-emerald-700 border border-emerald-200">
                          Synced
                        </span>
                      ) : null}
                      {p.status === 'Completed' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Completed
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          Pending
                        </span>
                      )}
                    </div>
                  </div>
                  {p.syncStatus === 'error' && p.syncError && (
                    <div className="mb-3 px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 leading-snug break-words">
                      <span className="font-semibold">Sync Error:</span> {p.syncError}
                    </div>
                  )}

                  {/* Title & Syllabus */}
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-blue-700 uppercase tracking-wide">
                        {p.targetExam}
                      </span>
                      {p.isScheduled && (
                        <span className="text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 rounded">
                          Scheduled
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 leading-snug line-clamp-1">
                      {p.title || p.examId}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSyllabusPaper(p)}
                      className="text-left group w-full"
                      title="View full syllabus"
                    >
                      <p className="text-xs text-slate-500 line-clamp-2 min-h-[2rem] group-hover:text-slate-800 transition">
                        {p.syllabus}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 group-hover:underline mt-1">
                        <BookOpen className="w-3 h-3" />
                        View Syllabus
                      </span>
                    </button>
                  </div>

                  {/* Metadata Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 tabular-nums mt-4 pt-3 border-t border-slate-100">
                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-medium">
                      {p.totalQuestions} Qs
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-medium">
                      {p.totalMarks} Marks
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 font-medium">
                      {p.isTimed ? `${p.durationMinutes} min` : 'Untimed'}
                    </span>
                    {p.strictMode && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                        <ShieldAlert className="w-3 h-3" /> Strict
                      </span>
                    )}
                    {p.bestScorePercent !== null && (
                      <span className="ml-auto font-semibold text-[#1e3a5f]">
                        Best: {formatScore(p.bestScorePercent, 1)}%
                      </span>
                    )}
                  </div>

                  {/* Bottom action row (always aligned at same baseline!) */}
                  <div className="flex items-center gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => requestStartPaper(p)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-medium transition"
                    >
                      {p.status === 'Completed' ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Re-attempt
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Start Exam
                        </>
                      )}
                    </button>
                    {p.latestCompletedAttemptId && (
                      <Link
                        to={`/review/${p.latestCompletedAttemptId}`}
                        className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition"
                        title="Review report"
                      >
                        <Eye className="w-4 h-4" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setLeaderboardPaper(p)}
                      className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 text-amber-600 transition"
                      title="Leaderboard"
                    >
                      <Trophy className="w-4 h-4" />
                    </button>
                    {p.canEdit !== false && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditPaper(p)}
                          className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 transition"
                          title="Edit settings"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePaper(p)}
                          className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition"
                          title="Delete paper"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Table View (clean horizontal dividers only) */}
        {!loading && filteredPapers.length > 0 && viewMode === 'table' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-3 whitespace-nowrap">Date</th>
                    <th className="text-left px-4 py-3">Paper &amp; Syllabus</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">Questions</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">Marks / Time</th>
                    <th className="text-center px-3 py-3 whitespace-nowrap">Status</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">Best</th>
                    <th className="text-right px-4 py-3 whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPapers.map((p) => {
                    const locked = isPaperLocked(p);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                          <div className="text-slate-800 font-medium text-xs">{formatDate(p.sundayDate)}</div>
                          <div className="text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
                            <User className="w-3 h-3" /> {p.createdByName}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{p.title || p.examId}</span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700">
                              {p.targetExam}
                            </span>
                            {p.isScheduled && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Scheduled
                              </span>
                            )}
                            {p.syncStatus === 'error' ? (
                              <button
                                type="button"
                                onClick={handleManualRefresh}
                                title={p.syncError || 'Sync failed — click to retry'}
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                              >
                                Sync Error · Retry
                              </button>
                            ) : p.syncStatus === 'pending' ? (
                              <button
                                type="button"
                                onClick={handleManualRefresh}
                                title={p.syncError || 'Pending upload — click to retry'}
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                              >
                                Pending Sync
                              </button>
                            ) : p.syncStatus === 'synced' ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50/70 text-emerald-700 border border-emerald-200">
                                Synced
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSyllabusPaper(p)}
                            className="text-left group block mt-0.5 max-w-md"
                          >
                            <div className="text-xs text-slate-500 line-clamp-1 group-hover:text-slate-800">
                              {p.syllabus}
                            </div>
                            <span className="text-[11px] font-medium text-blue-600 group-hover:underline">
                              View Syllabus
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums">
                          <div className="font-medium text-slate-800">{p.totalQuestions}</div>
                          <div className="text-[10px] text-slate-400">
                            {p.typeCounts.MCQ}/{p.typeCounts.MSQ}/{p.typeCounts.NAT}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums">
                          <div className="font-medium text-slate-800">{p.totalMarks}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.isTimed ? `${p.durationMinutes} min` : 'Untimed'}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          {locked ? (
                            <Link
                              to={`/exam/${p.examId}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
                            >
                              <Clock className="w-3 h-3" /> Lobby
                            </Link>
                          ) : p.status === 'Completed' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                              Completed ({p.completedAttempts})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums">
                          {p.bestScorePercent !== null ? (
                            <span className="font-semibold text-slate-900">{formatScore(p.bestScorePercent, 1)}%</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {locked ? (
                              <WaitingLobbyCard
                                paper={p}
                                serverOffsetMs={serverOffsetMs}
                                onUnlockedStart={() => requestStartPaper(p)}
                                compact
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => requestStartPaper(p)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-medium"
                              >
                                {p.status === 'Completed' ? 'Re-attempt' : 'Start'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setLeaderboardPaper(p)}
                              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                              title="Leaderboard"
                            >
                              <Trophy className="w-4 h-4" />
                            </button>
                            {p.canEdit !== false && (
                              <button
                                type="button"
                                onClick={() => setEditPaper(p)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                title="Edit settings"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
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

      {/* Uniform Syllabus Modal */}
      {syllabusPaper && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setSyllabusPaper(null)}
        >
          <div
            className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <BookOpen className="w-4 h-4 text-[#1e3a5f]" />
                <span>Paper Syllabus</span>
              </div>
              <button
                type="button"
                onClick={() => setSyllabusPaper(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Close syllabus"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[11px]">
                    {syllabusPaper.targetExam}
                  </span>
                  <span className="tabular-nums">{formatDate(syllabusPaper.sundayDate)}</span>
                  <span>· by {syllabusPaper.createdByName}</span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {syllabusPaper.title || syllabusPaper.examId}
                </h3>
              </div>

              <div className="flex flex-wrap gap-2 text-xs text-slate-600 tabular-nums">
                <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 font-medium">
                  {syllabusPaper.totalQuestions} Qs ({syllabusPaper.typeCounts.MCQ} MCQ · {syllabusPaper.typeCounts.MSQ} MSQ · {syllabusPaper.typeCounts.NAT} NAT)
                </span>
                <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 font-medium">
                  {syllabusPaper.totalMarks} Marks
                </span>
                <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 font-medium">
                  {syllabusPaper.isTimed ? `${syllabusPaper.durationMinutes} min` : 'Untimed'}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Full Syllabus
                </div>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {syllabusPaper.syllabus}
                </p>
                {syllabusPaper.syllabus.includes(',') && (
                  <div className="flex flex-wrap gap-1.5 pt-2.5 border-t border-slate-200">
                    {syllabusPaper.syllabus
                      .split(/[,;\n]+/)
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .map((topic, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs text-slate-700"
                        >
                          {topic}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyllabusPaper(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/70"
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium"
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
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setLeaderboardPaper(null)}
        >
          <div className="max-w-3xl w-[94vw] max-h-[85dvh] overflow-y-auto relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLeaderboardPaper(null)}
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
              aria-label="Close leaderboard"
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
