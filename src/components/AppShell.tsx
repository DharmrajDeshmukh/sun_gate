import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  FilePlus2,
  Menu,
  Play,
  RefreshCw,
  Repeat,
  Sun,
  UserPlus,
  Users,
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

  useEffect(() => {
    let active = true;
    offlineDb.getAllActiveExams().then((all) => {
      if (!active || all.length === 0) {
        if (active) setInterruptedExam(null);
        return;
      }
      const mine = user ? all.filter((s) => s.studentRegNo === user.regNo) : all;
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
    `inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition ${
      isActive
        ? 'bg-slate-100 text-[#1e3a5f] font-semibold'
        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
    }`;

  const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition ${
      isActive
        ? 'bg-[#1e3a5f] text-white'
        : 'text-slate-700 hover:bg-slate-100'
    }`;

  const statusDotColor =
    syncSnap.failedCount > 0
      ? 'bg-rose-500'
      : syncSnap.state === 'offline'
        ? 'bg-amber-500'
        : syncSnap.state === 'syncing'
          ? 'bg-blue-500 animate-pulse'
          : isSharedMode
            ? 'bg-emerald-500'
            : 'bg-slate-400';

  const statusText =
    syncSnap.state === 'syncing'
      ? 'Syncing…'
      : syncSnap.failedCount > 0
        ? `Retry (${syncSnap.failedCount})`
        : syncSnap.pendingCount > 0
          ? `Sync (${syncSnap.pendingCount})`
          : syncSnap.state === 'offline'
            ? 'Offline'
            : isSharedMode
              ? 'Online'
              : 'Local';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] overflow-x-hidden">
      {/* Clean single-row commercial navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand + concise nav tabs */}
          <div className="flex items-center gap-6 min-w-0">
            <NavLink to="/library" className="flex items-center gap-2.5 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-[#1e3a5f] flex items-center justify-center">
                <Sun className="w-4 h-4 text-amber-300" />
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900">sun_gate</span>
            </NavLink>

            <nav className="hidden md:flex items-center gap-1">
              <NavLink to="/library" className={navLinkClass}>
                <BookOpen className="w-4 h-4" />
                <span>Library</span>
              </NavLink>
              <NavLink to="/import" className={navLinkClass}>
                <FilePlus2 className="w-4 h-4" />
                <span>Import</span>
              </NavLink>
              <NavLink to="/analytics" className={navLinkClass}>
                <BarChart3 className="w-4 h-4" />
                <span>Analytics</span>
              </NavLink>
            </nav>
          </div>

          {/* Right: Compact single-line pills (desktop) */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => isSharedMode && runSync(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600 whitespace-nowrap transition tabular-nums"
              title={
                syncSnap.lastError
                  ? `Sync issue: ${syncSnap.lastError} (click to retry)`
                  : isSharedMode
                    ? 'Shared Mode (Live Sync) — click to sync now'
                    : 'Local Mode (Offline Only)'
              }
            >
              <span className={`w-2 h-2 rounded-full ${statusDotColor}`} />
              {syncSnap.state === 'syncing' && <RefreshCw className="w-3 h-3 animate-spin text-blue-600" />}
              <span>{statusText}</span>
            </button>

            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                onClick={() => setMembersOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600 whitespace-nowrap transition tabular-nums"
                title="View registered students"
              >
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span>Users: {members.length}</span>
              </button>

              {membersOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white text-slate-900 shadow-lg border border-slate-200 overflow-hidden z-50">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 tabular-nums">
                      Registered Students ({members.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setMembersOpen(false)}
                      className="p-0.5 rounded hover:bg-slate-200 text-slate-500"
                      aria-label="Close"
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
                            className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: m.avatarColor || '#1e3a5f' }}
                          >
                            {m.displayName.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {m.displayName}
                              {user && m.regNo === user.regNo && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">{m.regNo}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {user ? (
              <div className="inline-flex items-center gap-2 pl-1.5 pr-1.5 py-1 rounded-full bg-slate-50 border border-slate-200 whitespace-nowrap">
                <span
                  className="w-6 h-6 rounded-full text-[11px] font-semibold flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="text-xs font-medium text-slate-800 max-w-[170px] truncate">
                  {user.displayName}{' '}
                  <span className="text-slate-400 font-mono text-[11px]">· {user.regNo}</span>
                </span>
                <button
                  type="button"
                  onClick={openIdentityModal}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition"
                  title="Switch student on this PC"
                >
                  Switch
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={openIdentityModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-medium whitespace-nowrap transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>

          {/* Mobile compact controls (< md) */}
          <div className="flex md:hidden items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-600 tabular-nums">
              <span className={`w-2 h-2 rounded-full ${statusDotColor}`} />
              <span>{members.length}</span>
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 border border-slate-200 transition"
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
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] md:hidden flex justify-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-[82vw] max-w-xs h-full bg-white shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 h-16 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <div className="w-7 h-7 rounded-lg bg-[#1e3a5f] flex items-center justify-center">
                  <Sun className="w-4 h-4 text-amber-300" />
                </div>
                <span>sun_gate</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Student card */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                {user ? (
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-9 h-9 rounded-full text-sm font-semibold flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: user.avatarColor }}
                    >
                      {user.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">{user.displayName}</div>
                      <div className="text-xs font-mono text-slate-500 truncate">{user.regNo}</div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600">No student set on this device.</div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openIdentityModal();
                  }}
                  className="w-full py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition"
                >
                  {user ? <Repeat className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  {user ? 'Switch Student' : 'Set Name & Reg No'}
                </button>
              </div>

              {/* Navigation links */}
              <nav className="space-y-1">
                <NavLink to="/library" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                  <BookOpen className="w-4 h-4" />
                  <span>Library</span>
                </NavLink>
                <NavLink to="/import" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                  <FilePlus2 className="w-4 h-4" />
                  <span>Import</span>
                </NavLink>
                <NavLink to="/analytics" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                  <BarChart3 className="w-4 h-4" />
                  <span>Analytics</span>
                </NavLink>
              </nav>

              {/* Status pill */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                <span className="inline-flex items-center gap-2 font-medium">
                  <span className={`w-2 h-2 rounded-full ${statusDotColor}`} />
                  {isSharedMode ? 'Shared Mode (Live Sync)' : 'Local Mode (Offline Only)'}
                </span>
                {isSharedMode && (syncSnap.pendingCount > 0 || syncSnap.failedCount > 0) && (
                  <button
                    type="button"
                    onClick={() => runSync(true)}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Retry
                  </button>
                )}
              </div>

              {/* Registered Students */}
              <div className="border-t border-slate-200 pt-4">
                <div className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1.5 tabular-nums">
                  <Users className="w-3.5 h-3.5" />
                  Users: {members.length}
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {members.map((m) => (
                    <div key={m.regNo} className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-slate-50">
                      <span
                        className="w-6 h-6 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: m.avatarColor || '#1e3a5f' }}
                      >
                        {m.displayName.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-800 truncate">{m.displayName}</div>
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

      {/* Config warning banner */}
      {configWarning && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Configuration needed:</strong> {configWarning}
            </div>
          </div>
        </div>
      )}

      {/* Safe Service Worker update prompt */}
      {swUpdateReady && (
        <div className="bg-blue-50 border-b border-blue-200 text-blue-950 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>A new version of <strong>sun_gate</strong> is ready for offline use.</span>
            <button
              type="button"
              onClick={applySwUpdate}
              className="px-3 py-1 rounded-lg bg-[#1e3a5f] text-white font-medium hover:bg-[#162d4b]"
            >
              Update Now
            </button>
          </div>
        </div>
      )}

      {/* Resume Interrupted Exam banner */}
      {interruptedExam && (
        <div className="bg-indigo-50 border-b border-indigo-200 text-indigo-950 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="truncate">
                Interrupted exam saved locally:{' '}
                <strong className="font-mono">{interruptedExam.paperExamId}</strong> ·{' '}
                {interruptedExam.studentName} ({interruptedExam.studentRegNo})
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate(`/exam/${interruptedExam.attemptId}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-xs font-medium"
              >
                <Play className="w-3 h-3 fill-current" />
                Resume Exam
              </button>
              <button
                type="button"
                onClick={async () => {
                  await offlineDb.deleteActiveExam(interruptedExam.attemptId);
                  setInterruptedExam(null);
                }}
                className="px-2 py-1 rounded-lg text-xs text-slate-600 hover:bg-indigo-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white text-xs text-slate-500 py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <span>
            sun_gate · {isSharedMode ? 'Shared Mode (Live Sync)' : 'Local Mode (Offline Only)'}
          </span>
          <span>GATE CBT rules · MCQ: −marks/3 · MSQ &amp; NAT: no negative marking</span>
        </div>
      </footer>
    </div>
  );
};
