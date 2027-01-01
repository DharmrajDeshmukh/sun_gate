import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Cloud,
  CloudOff,
  Database,
  FilePlus2,
  Menu,
  Play,
  RefreshCw,
  Repeat,
  Sun,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { configWarning } from '../lib/supabaseClient';
import { api } from '../lib/api';
import { offlineDb, type ActiveExamSnapshot } from '../lib/offlineDb';
import { runSync, subscribeSyncStatus, type SyncSnapshot } from '../lib/syncEngine';
import { applySwUpdate, subscribeSwUpdate } from '../lib/pwa';
import type { MemberProfile } from '../types';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { user, isSharedMode, openIdentityModal } = useAuth();
  const navigate = useNavigate();
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [membersOpen, setMembersOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncSnap, setSyncSnap] = useState<SyncSnapshot>({
    state: typeof navigator !== 'undefined' && navigator.onLine ? 'online' : 'offline',
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });
  const [interruptedExam, setInterruptedExam] = useState<ActiveExamSnapshot | null>(null);
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => subscribeSyncStatus(setSyncSnap), []);
  useEffect(() => subscribeSwUpdate(setSwUpdateReady), []);

  // Detect interrupted in-progress exam (crash / battery dead / tab closed mid-exam)
  useEffect(() => {
    let active = true;
    offlineDb.getAllActiveExams().then((all) => {
      if (!active || all.length === 0) {
        if (active) setInterruptedExam(null);
        return;
      }
      const mine = user
        ? all.filter((s) => s.studentRegNo === user.regNo)
        : all;
      const latest = (mine.length > 0 ? mine : all).sort((a, b) => b.savedAt - a.savedAt)[0] || null;
      setInterruptedExam(latest);
    });
    return () => {
      active = false;
    };
  }, [user?.regNo]);

  useEffect(() => {
    let active = true;
    const loadMembers = () => {
      api
        .getMembers()
        .then((res) => {
          if (active) setMembers(res);
        })
        .catch(() => {
          if (active && user) {
            setMembers([
              {
                regNo: user.regNo,
                displayName: user.displayName,
                avatarColor: user.avatarColor,
                createdAt: new Date().toISOString(),
              },
            ]);
          }
        });
    };
    loadMembers();
    const timer = window.setInterval(loadMembers, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user, isSharedMode]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMembersOpen(false);
      }
    };
    if (membersOpen) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [membersOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
      isActive
        ? 'bg-white text-[#1e3a5f] shadow-sm'
        : 'text-sky-100 hover:bg-white/10 hover:text-white'
    }`;

  const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition ${
      isActive
        ? 'bg-[#1e3a5f] text-white shadow-sm'
        : 'text-slate-700 hover:bg-slate-100'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6f9] overflow-x-hidden">
      <header className="bg-[#1e3a5f] text-white shadow-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <NavLink to="/analytics" className="flex items-center gap-2 group shrink-0">
            <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
              <Sun className="w-4 h-4 md:w-5 md:h-5 text-amber-300 group-hover:rotate-12 transition-transform" />
            </div>
            <div>
              <div className="text-base md:text-lg font-bold tracking-tight leading-none">sun_gate</div>
              <div className="text-[10px] md:text-[11px] text-sky-200 leading-tight">GATE CBT Mock Platform</div>
            </div>
          </NavLink>

          {/* Desktop nav (unchanged) */}
          <nav className="hidden md:flex items-center gap-1.5">
            <NavLink to="/analytics" className={navLinkClass}>
              <BarChart3 className="w-4 h-4" />
              <span>Analytics</span>
            </NavLink>
            <NavLink to="/library" className={navLinkClass}>
              <BookOpen className="w-4 h-4" />
              <span>Schedule &amp; Library</span>
            </NavLink>
            <NavLink to="/import" className={navLinkClass}>
              <FilePlus2 className="w-4 h-4" />
              <span>Import Paper</span>
            </NavLink>
          </nav>

          {/* Desktop right controls (unchanged) */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {/* Subtle Offline / Sync Status Pill */}
            {isSharedMode && (syncSnap.state === 'offline' || syncSnap.state === 'syncing' || syncSnap.pendingCount > 0 || syncSnap.failedCount > 0) && (
              <button
                type="button"
                onClick={() => runSync(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                  syncSnap.failedCount > 0
                    ? 'bg-red-500/25 border-red-300/60 text-red-100 hover:bg-red-500/35'
                    : syncSnap.state === 'offline'
                      ? 'bg-amber-500/25 border-amber-300/60 text-amber-100'
                      : 'bg-sky-400/20 border-sky-300/50 text-sky-100 hover:bg-sky-400/30'
                }`}
                title={
                  syncSnap.lastError
                    ? `Sync issue: ${syncSnap.lastError} (click to retry)`
                    : syncSnap.pendingCount > 0
                      ? 'Pending offline items — click to retry sync'
                      : 'You are offline — cached data available'
                }
              >
                {syncSnap.state === 'syncing' ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : syncSnap.state === 'offline' ? (
                  <CloudOff className="w-3 h-3" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                <span>
                  {syncSnap.state === 'syncing'
                    ? 'Syncing...'
                    : syncSnap.failedCount > 0
                      ? `Retry Sync (${syncSnap.failedCount})`
                      : syncSnap.pendingCount > 0
                        ? `Sync (${syncSnap.pendingCount})`
                        : 'Offline'}
                </span>
              </button>
            )}

            <span
              className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                isSharedMode
                  ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100'
                  : 'bg-white/10 border-white/20 text-sky-100'
              }`}
              title={
                isSharedMode
                  ? 'Connected to Supabase Realtime'
                  : 'Running offline on local SQLite (data/sun_gate.db)'
              }
            >
              {isSharedMode ? <Cloud className="w-3.5 h-3.5" /> : <Database className="w-3.5 h-3.5" />}
              {isSharedMode ? 'Shared Mode (Live Sync)' : 'Local Mode (Offline Only)'}
            </span>

            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setMembersOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-semibold text-white transition"
                title="View registered students"
              >
                <Users className="w-3.5 h-3.5 text-amber-300" />
                <span>Users: {members.length}</span>
              </button>

              {membersOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden z-50">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="text-xs font-bold text-[#1e3a5f]">
                      Registered Students ({members.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => setMembersOpen(false)}
                      className="p-0.5 rounded hover:bg-slate-200 text-slate-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {members.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        No students registered yet.
                      </div>
                    ) : (
                      members.map((m) => (
                        <div key={m.regNo} className="px-4 py-2.5 flex items-center gap-2.5">
                          <span
                            className="w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: m.avatarColor || '#2a6bb5' }}
                          >
                            {m.displayName.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {m.displayName}
                              {user && m.regNo === user.regNo && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {m.regNo}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {user ? (
              <div className="inline-flex items-center gap-2 pl-1.5 pr-1 py-1 rounded-full bg-white/10 border border-white/20">
                <span
                  className="w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="text-xs font-semibold text-white max-w-[160px] truncate">
                  {user.displayName} <span className="text-sky-200 font-mono text-[10px]">· {user.regNo}</span>
                </span>
                <button
                  type="button"
                  onClick={openIdentityModal}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[10px] font-bold text-amber-200 transition"
                  title="Switch student on this PC"
                >
                  <Repeat className="w-3 h-3" />
                  <span>Switch</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={openIdentityModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 text-xs font-bold transition shadow-sm"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Set Name / Reg No</span>
              </button>
            )}
          </div>

          {/* Mobile compact controls (< md) */}
          <div className="flex md:hidden items-center gap-1.5 shrink-0">
            {isSharedMode && (syncSnap.state === 'offline' || syncSnap.pendingCount > 0 || syncSnap.failedCount > 0) && (
              <button
                type="button"
                onClick={() => runSync(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/25 border border-amber-300/60 text-[10px] font-bold text-amber-100"
                title="Offline / Sync status"
              >
                {syncSnap.state === 'offline' ? <WifiOff className="w-3 h-3" /> : <RefreshCw className="w-3 h-3" />}
                {syncSnap.pendingCount + syncSnap.failedCount > 0 ? syncSnap.pendingCount + syncSnap.failedCount : ''}
              </button>
            )}
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-semibold text-white">
              <Users className="w-3 h-3 text-amber-300" />
              {members.length}
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer (< md) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] md:hidden flex justify-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-[82vw] max-w-xs h-full bg-white shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-[#1e3a5f] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Sun className="w-4 h-4 text-amber-300" />
                <span>sun_gate Menu</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Student card */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                {user ? (
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-9 h-9 rounded-full text-sm font-bold flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: user.avatarColor }}
                    >
                      {user.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 truncate">{user.displayName}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">{user.regNo}</div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600">No student selected on this device yet.</div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openIdentityModal();
                  }}
                  className="w-full py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {user ? <Repeat className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  {user ? 'Switch Student' : 'Set Name / Reg No'}
                </button>
              </div>

              {/* Navigation links */}
              <nav className="space-y-1">
                <NavLink to="/library" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                  <BookOpen className="w-4 h-4" />
                  <span>Schedule &amp; Library</span>
                </NavLink>
                <NavLink to="/import" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                  <FilePlus2 className="w-4 h-4" />
                  <span>Import Paper</span>
                </NavLink>
                <NavLink to="/analytics" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                  <BarChart3 className="w-4 h-4" />
                  <span>Analytics</span>
                </NavLink>
              </nav>

              {/* Mode status */}
              <div
                className={`inline-flex w-full items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border ${
                  isSharedMode
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                {isSharedMode ? <Cloud className="w-4 h-4 shrink-0" /> : <Database className="w-4 h-4 shrink-0" />}
                <span>{isSharedMode ? 'Shared Mode (Live Sync)' : 'Local Mode (Offline Only)'}</span>
              </div>

              {/* Registered Students list */}
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wide px-1 mb-2 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Users: {members.length}
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {members.map((m) => (
                    <div key={m.regNo} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-slate-50">
                      <span
                        className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: m.avatarColor || '#2a6bb5' }}
                      >
                        {m.displayName.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-800 truncate">{m.displayName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{m.regNo}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Friendly Missing/Invalid Shared Env Setup Banner */}
      {configWarning && (
        <div className="bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Supabase Configuration Needed:</strong> {configWarning}{' '}
              Check your Vercel Environment Variables or <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-xs">.env</code> file.
            </div>
          </div>
        </div>
      )}

      {/* Safe Service Worker Update Toast (never auto-reloads during exams) */}
      {swUpdateReady && (
        <div className="bg-sky-50 border-b border-sky-200 text-sky-950 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>A new version of <strong>sun_gate</strong> is ready to use offline.</span>
            <button
              type="button"
              onClick={applySwUpdate}
              className="px-3 py-1 rounded bg-[#1e3a5f] text-white font-semibold hover:bg-[#162d4b]"
            >
              Update Now
            </button>
          </div>
        </div>
      )}

      {/* Resume Interrupted Exam Banner (crash / shutdown / battery dead recovery) */}
      {interruptedExam && (
        <div className="bg-indigo-50 border-b border-indigo-200 text-indigo-950 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                <strong>Resume Interrupted Exam:</strong>{' '}
                <code className="font-mono font-semibold">{interruptedExam.paperExamId}</code> for{' '}
                <strong>{interruptedExam.studentName}</strong> ({interruptedExam.studentRegNo}) was saved locally.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(`/exam/${interruptedExam.attemptId}`)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-bold"
              >
                <Play className="w-3 h-3 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={async () => {
                  await offlineDb.deleteActiveExam(interruptedExam.attemptId);
                  setInterruptedExam(null);
                }}
                className="px-2 py-1 rounded text-xs text-slate-500 hover:bg-indigo-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white/70 text-[11px] sm:text-xs text-slate-500 py-3">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <span>
            sun_gate · {isSharedMode ? 'Shared Mode (Live Sync · Supabase)' : 'Local Mode (Offline Only · data/sun_gate.db)'}
          </span>
          <span>Strict TCS iON Marking Rules · MCQ: -marks/3 · MSQ &amp; NAT: 0 negative</span>
        </div>
      </footer>
    </div>
  );
};
