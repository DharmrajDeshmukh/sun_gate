import React, { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Cloud,
  Database,
  FilePlus2,
  Repeat,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { configWarning } from '../lib/supabaseClient';
import { api } from '../lib/api';
import type { MemberProfile } from '../types';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { user, isSharedMode, openIdentityModal } = useAuth();
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [membersOpen, setMembersOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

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

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6f9]">
      <header className="bg-[#1e3a5f] text-white shadow-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <NavLink to="/analytics" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-9 h-9 rounded-lg bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
              <Sun className="w-5 h-5 text-amber-300 group-hover:rotate-12 transition-transform" />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight leading-none">sun_gate</div>
              <div className="text-[11px] text-sky-200 leading-tight">GATE CBT Mock Platform</div>
            </div>
          </NavLink>

          <nav className="flex items-center gap-1 sm:gap-1.5">
            <NavLink to="/analytics" className={navLinkClass}>
              <BarChart3 className="w-4 h-4" />
              <span className="hidden sm:inline">Analytics</span>
            </NavLink>
            <NavLink to="/library" className={navLinkClass}>
              <BookOpen className="w-4 h-4" />
              <span className="hidden sm:inline">Schedule &amp; Library</span>
            </NavLink>
            <NavLink to="/import" className={navLinkClass}>
              <FilePlus2 className="w-4 h-4" />
              <span className="hidden sm:inline">Import Paper</span>
            </NavLink>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {/* Exact Mode Status Badge */}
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

            {/* Registered Students Pill + Members Popover */}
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

            {/* Active Student Identity Badge (Name · REG_NO) + Switch */}
            {user ? (
              <div className="inline-flex items-center gap-2 pl-1.5 pr-1 py-1 rounded-full bg-white/10 border border-white/20">
                <span
                  className="w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-white max-w-[160px] truncate">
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
                <span className="hidden sm:inline">Set Name / Reg No</span>
              </button>
            )}
          </div>
        </div>
      </header>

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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white/70 text-xs text-slate-500 py-3">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <span>
            sun_gate · {isSharedMode ? 'Shared Mode (Live Sync · Supabase)' : 'Local Mode (Offline Only · data/sun_gate.db)'}
          </span>
          <span>Strict TCS iON Marking Rules · MCQ: -marks/3 · MSQ &amp; NAT: 0 negative</span>
        </div>
      </footer>
    </div>
  );
};
