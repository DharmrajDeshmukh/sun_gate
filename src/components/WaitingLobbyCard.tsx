import React, { useEffect, useState } from 'react';
import { Calendar, Clock, Lock, Play, ShieldAlert, User } from 'lucide-react';
import type { PaperSummary } from '../types';

interface WaitingLobbyCardProps {
  paper: PaperSummary;
  serverOffsetMs: number;
  onUnlockedStart: () => void;
  compact?: boolean;
}

export function formatLobbyCountdown(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(days)}d : ${pad(hours)}h : ${pad(mins)}m : ${pad(secs)}s`;
}

export function formatLocalTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
}

export const WaitingLobbyCard: React.FC<WaitingLobbyCardProps> = ({
  paper,
  serverOffsetMs,
  onUnlockedStart,
  compact = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    setNowMs(Date.now() + serverOffsetMs);
    const timer = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [serverOffsetMs]);

  const unlockMs = paper.scheduledStartAt ? Date.parse(paper.scheduledStartAt) : 0;
  const diffMs = Math.max(0, unlockMs - nowMs);
  const unlocked = diffMs <= 0;

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        {unlocked ? (
          <button
            type="button"
            onClick={onUnlockedStart}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm animate-pulse"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start Exam Now
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200 text-slate-600 text-xs font-semibold cursor-not-allowed"
            title={`Starts in ${formatLobbyCountdown(diffMs)}`}
          >
            <Lock className="w-3.5 h-3.5" />
            Unlocks at {paper.scheduledStartAt ? formatLocalTime(paper.scheduledStartAt) : '—'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-[#2a6bb5]/30 shadow-xl max-w-xl w-full overflow-hidden">
      <div className="bg-gradient-to-r from-[#1e3a5f] to-[#2a6bb5] text-white px-6 py-5">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-amber-300 text-xs font-bold mb-2">
          <Clock className="w-3.5 h-3.5" />
          {unlocked ? 'Exam Live Now' : 'Scheduled Waiting Lobby'}
        </div>
        <h2 className="text-2xl font-bold">{paper.title || paper.examId}</h2>
        <p className="text-xs text-sky-100 mt-1">{paper.examId} · {paper.targetExam}</p>
      </div>

      <div className="p-6 space-y-5 text-center">
        <p className="text-sm text-slate-700">{paper.syllabus}</p>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">Questions</div>
            <div className="font-bold text-slate-900 text-sm">{paper.totalQuestions}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">Total Marks</div>
            <div className="font-bold text-slate-900 text-sm">{paper.totalMarks}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">Mode</div>
            <div className="font-bold text-slate-900 text-sm">
              {paper.isTimed ? `${paper.durationMinutes} min` : 'Untimed'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <User className="w-3.5 h-3.5" />
            Created by <strong>{paper.createdByName}</strong>
          </span>
          {paper.scheduledStartAt && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {new Date(paper.scheduledStartAt).toLocaleString()}
            </span>
          )}
          {paper.strictMode && (
            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
              <ShieldAlert className="w-3.5 h-3.5" />
              Strict Anti-Cheat (2 warnings)
            </span>
          )}
        </div>

        {!unlocked ? (
          <div className="space-y-3 pt-1">
            <div className="py-3.5 px-3 sm:py-4 sm:px-5 rounded-xl bg-slate-900 text-amber-300 font-mono text-lg sm:text-3xl font-extrabold tracking-wider sm:tracking-widest shadow-inner flex flex-wrap items-center justify-center gap-x-2">
              {formatLobbyCountdown(diffMs)}
            </div>
            <button
              type="button"
              disabled
              className="w-full py-3 rounded-xl bg-slate-200 text-slate-600 font-bold text-sm cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              Unlocks at {paper.scheduledStartAt ? formatLocalTime(paper.scheduledStartAt) : '—'}
            </button>
            <div className="text-[11px] text-slate-500">
              Clock synced with server time. This button unlocks automatically at the exact start second.
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onUnlockedStart}
            className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-base shadow-lg transition inline-flex items-center justify-center gap-2"
          >
            <Play className="w-5 h-5 fill-current" />
            Start Exam Now
          </button>
        )}
      </div>
    </div>
  );
};
