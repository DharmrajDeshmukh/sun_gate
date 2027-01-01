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
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 animate-pulse">
        <div className="h-5 w-48 bg-slate-200 rounded" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 w-full bg-slate-100 rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">{error}</div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto">
          <Trophy className="w-5 h-5 text-slate-400" />
        </div>
        <p className="text-sm text-slate-600">No completed attempts on the leaderboard yet.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 pr-12">
        <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
          <Trophy className="w-4 h-4 text-amber-500" />
          <span>Leaderboard{examId ? ` · ${examId}` : ''}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          {isCached && updatedAt && (
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-medium">
              Cached · {new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <span>{entries.length} ranked</span>
        </div>
      </div>

      <div className="overflow-x-auto -mx-2 px-2">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-center px-3 py-3 w-16">Rank</th>
              <th className="text-left px-3 py-3">Name</th>
              <th className="text-left px-3 py-3">Reg No</th>
              <th className="text-right px-3 py-3 whitespace-nowrap">Marks</th>
              <th className="text-right px-3 py-3 whitespace-nowrap">Score %</th>
              <th className="text-right px-3 py-3 whitespace-nowrap">Accuracy</th>
              <th className="text-right px-3 py-3 whitespace-nowrap">Time</th>
              <th className="text-right px-4 py-3 whitespace-nowrap">Submitted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((row, idx) => {
              const isMe = Boolean(currentRegNo && normalizeRegNo(row.studentRegNo) === currentRegNo);
              const medal =
                row.rank === 1
                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                  : row.rank === 2
                    ? 'bg-slate-200 text-slate-800 border border-slate-300'
                    : row.rank === 3
                      ? 'bg-orange-100 text-orange-800 border border-orange-300'
                      : 'bg-slate-50 text-slate-600 border border-slate-200';

              return (
                <tr
                  key={`${row.studentRegNo}_${idx}`}
                  className={isMe ? 'bg-blue-50/60' : 'hover:bg-slate-50/70 transition'}
                >
                  <td className="px-3 py-3 text-center tabular-nums">
                    <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-semibold text-xs ${medal}`}>
                      {row.rank}
                    </span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: row.avatarColor || '#1e3a5f' }}
                      >
                        {row.studentName.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="font-medium text-slate-900">{row.studentName}</span>
                      {isMe && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-semibold">
                          You
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {row.studentRegNo || '—'}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                    {formatScore(row.totalScore, 2)} / {formatScore(row.maxScore, 2)}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-[#1e3a5f] whitespace-nowrap tabular-nums">
                    {formatScore(row.scorePercent, 1)}%
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-emerald-700 whitespace-nowrap tabular-nums">
                    {formatScore(row.accuracy, 1)}%
                  </td>
                  <td className="px-3 py-3 text-right text-slate-600 whitespace-nowrap tabular-nums">
                    {formatDurationShort(row.timeTakenSec)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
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
