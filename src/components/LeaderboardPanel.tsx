import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { normalizeRegNo } from '../lib/studentStorage';
import { formatDurationShort, formatScore } from '../lib/format';
import type { LeaderboardEntry } from '../types';

interface LeaderboardPanelProps {
  paperId: number;
  examId?: string;
}

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({ paperId, examId }) => {
  const { user } = useAuth();
  const currentRegNo = user ? normalizeRegNo(user.regNo) : '';

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [isCached, setIsCached] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getLeaderboardWithMeta(paperId)
      .then((res) => {
        if (!cancelled) {
          setEntries(res.entries);
          setIsCached(res.cached);
          setUpdatedAt(res.updatedAt);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load leaderboard.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [paperId]);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading leaderboard...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{error}</div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        No completed attempts on the leaderboard yet.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 bg-gradient-to-r from-[#1e3a5f] to-[#2a6bb5] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Trophy className="w-4 h-4 text-amber-300" />
          <span>Shared Rank Leaderboard {examId ? `— ${examId}` : ''}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-sky-100">
          {isCached && updatedAt && (
            <span className="px-2 py-0.5 rounded bg-white/15 text-amber-200 text-[10px] font-semibold">
              Cached · last updated {new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <span>{entries.length} ranked</span>
        </div>
      </div>

      <div className="overflow-x-auto -mx-2 px-2">
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-center px-3 py-3 w-16">Rank</th>
              <th className="text-left px-3 py-3">Name</th>
              <th className="text-left px-3 py-3">Reg No</th>
              <th className="text-center px-3 py-3">Marks</th>
              <th className="text-center px-3 py-3">Score %</th>
              <th className="text-center px-3 py-3">Accuracy %</th>
              <th className="text-center px-3 py-3">Time Taken</th>
              <th className="text-right px-4 py-3">Submitted At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((row, idx) => {
              const isMe = Boolean(currentRegNo && normalizeRegNo(row.studentRegNo) === currentRegNo);
              const medal =
                row.rank === 1
                  ? 'bg-amber-400 text-slate-900'
                  : row.rank === 2
                    ? 'bg-slate-300 text-slate-900'
                    : row.rank === 3
                      ? 'bg-amber-700 text-white'
                      : 'bg-slate-100 text-slate-700';

              return (
                <tr
                  key={`${row.studentRegNo}_${idx}`}
                  className={isMe ? 'bg-sky-50/90 ring-1 ring-inset ring-sky-200' : 'hover:bg-slate-50/70'}
                >
                  <td className="px-3 py-3 text-center">
                    <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-extrabold text-xs ${medal}`}>
                      {row.rank}
                    </span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: row.avatarColor || '#2a6bb5' }}
                      >
                        {row.studentName.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="font-semibold text-slate-900">{row.studentName}</span>
                      {isMe && (
                        <span className="px-1.5 py-0.5 rounded bg-[#1e3a5f] text-white text-[10px] font-bold">
                          You
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {row.studentRegNo || '—'}
                  </td>
                  <td className="px-3 py-3 text-center font-bold text-[#1e3a5f] whitespace-nowrap">
                    {formatScore(row.totalScore, 2)} / {formatScore(row.maxScore, 2)}
                  </td>
                  <td className="px-3 py-3 text-center font-bold text-slate-800 whitespace-nowrap">
                    {formatScore(row.scorePercent, 1)}%
                  </td>
                  <td className="px-3 py-3 text-center font-semibold text-emerald-700 whitespace-nowrap">
                    {formatScore(row.accuracy, 1)}%
                  </td>
                  <td className="px-3 py-3 text-center text-slate-600 whitespace-nowrap">
                    {formatDurationShort(row.timeTakenSec)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-500 whitespace-nowrap">
                    {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
