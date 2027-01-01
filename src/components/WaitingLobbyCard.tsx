import React, { useEffect, useState } from 'react';
import { Calendar, Clock, Lock, Play, ShieldAlert, User } from 'lucide-react';
import type { PaperSummary } from '../types';

interface WaitingLobbyCardProps {
  paper: PaperSummary;
  serverOffsetMs: number;
  onUnlockedStart: () => void;
  compact?: boolean;
  gridCard?: boolean;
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
  gridCard = false,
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
    return unlocked ? (
      <button
        type="button"
        onClick={onUnlockedStart}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition"
      >
        <Play className="w-3 h-3 fill-current" />
        Start Exam Now
      </button>
    ) : (
      <button
        type="button"
        disabled
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-xs font-medium cursor-not-allowed tabular-nums"
        title={`Starts in ${formatLobbyCountdown(diffMs)}`}
      >
        <Lock className="w-3 h-3" />
        {paper.scheduledStartAt ? formatLocalTime(paper.scheduledStartAt) : 'Locked'}
      </button>
    );
  }

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col ${
        gridCard ? 'h-full p-5' : 'max-w-xl w-[94vw] shadow-lg'
      }`}
    >
      {!gridCard && (
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-50">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-medium mb-2">
            <Clock className="w-3.5 h-3.5" />
            {unlocked ? 'Exam Live Now' : 'Scheduled Waiting Lobby'}
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            {paper.title || paper.examId}
          </h2>
          <p className="text-xs text-slate-500 mt-1">{paper.examId} · {paper.targetExam}</p>
        </div>
      )}

      {gridCard && (
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            {paper.sundayDate}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Lock className="w-3 h-3" />
            {unlocked ? 'Live' : 'Locked'}
          </span>
        </div>
      )}

      <div className={`${gridCard ? 'flex-1 flex flex-col' : 'p-6 space-y-5 text-center'}`}>
        {gridCard && (
          <div className="space-y-1.5 flex-1">
            <div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wide">
              {paper.targetExam}
            </div>
            <h3 className="text-base font-semibold text-slate-900 leading-snug line-clamp-1">
              {paper.title || paper.examId}
            </h3>
            <p className="text-xs text-slate-500 line-clamp-2 min-h-[2rem]">{paper.syllabus}</p>
          </div>
        )}

        {!gridCard && (
          <>
            <p className="text-sm text-slate-600 leading-relaxed">{paper.syllabus}</p>
            <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Questions</div>
                <div className="font-semibold text-slate-900 text-base mt-0.5">{paper.totalQuestions}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Total Marks</div>
                <div className="font-semibold text-slate-900 text-base mt-0.5">{paper.totalMarks}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Duration</div>
                <div className="font-semibold text-slate-900 text-base mt-0.5">
                  {paper.isTimed ? `${paper.durationMinutes}m` : 'Untimed'}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <User className="w-3.5 h-3.5" /> Created by <strong className="text-slate-700">{paper.createdByName}</strong>
              </span>
              {paper.strictMode && (
                <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                  <ShieldAlert className="w-3.5 h-3.5" /> Strict Anti-Cheat (2 warnings)
                </span>
              )}
            </div>
          </>
        )}

        <div className={gridCard ? 'mt-4 pt-3 border-t border-slate-100 space-y-2.5' : 'space-y-3 pt-1'}>
          {!unlocked ? (
            <>
              <div
                className={`rounded-lg bg-slate-900 text-white font-mono tabular-nums font-semibold tracking-wider text-center ${
                  gridCard ? 'py-2 px-3 text-sm' : 'py-4 px-5 text-xl sm:text-2xl'
                }`}
              >
                {formatLobbyCountdown(diffMs)}
              </div>
              <button
                type="button"
                disabled
                className={`w-full rounded-lg bg-slate-100 border border-slate-200 text-slate-500 font-medium cursor-not-allowed inline-flex items-center justify-center gap-1.5 tabular-nums ${
                  gridCard ? 'py-2 text-xs' : 'py-2.5 text-sm'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Unlocks at {paper.scheduledStartAt ? formatLocalTime(paper.scheduledStartAt) : '—'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onUnlockedStart}
              className={`w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                gridCard ? 'py-2 text-xs' : 'py-3 text-sm'
              }`}
            >
              <Play className="w-4 h-4 fill-current" />
              Start Exam Now
            </button>
          )}
          {!gridCard && !unlocked && (
            <p className="text-[11px] text-slate-400">
              Synced to server UTC time. Unlocks automatically when the countdown reaches zero.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
