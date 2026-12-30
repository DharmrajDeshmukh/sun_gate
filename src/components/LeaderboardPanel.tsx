import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { api } from '../lib/api';
import { formatDurationShort, formatScore } from '../lib/format';
import type { LeaderboardEntry } from '../types';

interface LeaderboardPanelProps {
  paperId: number;
  examId?: string;
}

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({ paperId, examId }) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getLeaderboard(paperId)
      .then((res) => {
        if (!cancelled) setEntries(res);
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
      <div className="px-5 py-3.5 bg-gradient-to-r from-[#1e3a5f] to-[#2a6bb5] text-white flex items-center justify-between">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Trophy className="w-4 h-4 text-amber-300" />
          <span>Sunday Rank List {examId ? `— ${examId}` : ''}</span>
        </div>
        <span className="text-xs text-sky-100">{entries.length} ranked</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-center px-4 py-3 w-16">Rank</th>
              <th className="text-left px-4 py-3">Candidate</th>
              <th className="text-center px-3 py-3">Score</th>
              <th className="text-center px-3 py-3">Accuracy</th>
              <th className="text-center px-3 py-3">Time Taken</th>
              <th className="text-right px-4 py-3">Submitted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((row, idx) => {
              const medal =
                row.rank === 1
                  ? 'bg-amber-400 text-slate-900'
                  : row.rank === 2
                    ? 'bg-slate-300 text-slate-900'
                    : row.rank === 3
                      ? 'bg-amber-700 text-white'
                      : 'bg-slate-100 text-slate-700';

              return (
                <tr key={idx} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-extrabold text-xs ${medal}`}>
                      {row.rank}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: row.avatarColor || '#2a6bb5' }}
                      >
                        {row.displayName.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="font-semibold text-slate-900">{row.displayName}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-center font-bold text-[#1e3a5f]">
                    {formatScore(row.totalScore, 2)} / {formatScore(row.maxScore, 2)}
                    <div className="text-[11px] font-medium text-slate-500">
                      {formatScore(row.scorePercent, 1)}%
                    </div>
                  </td>
                  <td className="px-3 py-3 text-center font-semibold text-emerald-700">
                    {formatScore(row.accuracy, 1)}%
                  </td>
                  <td className="px-3 py-3 text-center text-slate-600">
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
