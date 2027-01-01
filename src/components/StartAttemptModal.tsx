import React, { useEffect, useState } from 'react';
import { Clock, Play, ShieldAlert, Shuffle, X } from 'lucide-react';
import type { PaperSummary } from '../types';

interface StartAttemptModalProps {
  paper: PaperSummary | null;
  onClose: () => void;
  onConfirm: (opts: { shuffleQuestions: boolean; shuffleOptions: boolean; strictMode: boolean; isTimed: boolean }) => void;
  loading?: boolean;
}

export const StartAttemptModal: React.FC<StartAttemptModalProps> = ({
  paper,
  onClose,
  onConfirm,
  loading = false,
}) => {
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [strictMode, setStrictMode] = useState(false);
  const [isTimed, setIsTimed] = useState(true);

  useEffect(() => {
    if (paper) {
      setStrictMode(paper.strictMode);
      setIsTimed(true);
    }
  }, [paper]);

  if (!paper) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-[94vw] max-w-md max-h-[85dvh] flex flex-col overflow-hidden">
        <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-slate-100 text-[#1e3a5f] flex items-center justify-center shrink-0">
              <Shuffle className="w-4 h-4" />
            </span>
            <h2 className="font-semibold text-base text-slate-900 truncate">Launch Exam Session</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          <div>
            <div className="text-[11px] font-semibold text-blue-600 uppercase tracking-wider">{paper.targetExam}</div>
            <h3 className="text-lg font-semibold text-slate-900 tracking-tight mt-0.5">{paper.title || paper.examId}</h3>
            <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">{paper.syllabus}</p>
            <div className="flex flex-wrap gap-2 mt-3 text-xs tabular-nums">
              <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                {paper.totalQuestions} Questions
              </span>
              <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                {paper.totalMarks} Marks
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                <Clock className="w-3 h-3 text-slate-500" />
                {paper.isTimed ? `${paper.durationMinutes} min` : 'Untimed'}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-200 pt-4">
            <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">Shuffle Question Sequence</div>
                <div className="text-xs text-slate-500 leading-relaxed mt-0.5">
                  Randomizes question order within each section using a saved Fisher-Yates seed.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">Shuffle MCQ/MSQ options too</div>
                <div className="text-xs text-slate-500 leading-relaxed mt-0.5">
                  Safely remaps A–D labels and answer keys dynamically so grading stays 100% accurate.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg border border-blue-200 bg-blue-50/40 hover:bg-blue-50/70 cursor-pointer transition">
              <input
                type="checkbox"
                checked={isTimed}
                onChange={(e) => setIsTimed(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
              />
              <div>
                <div className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  Countdown Timer (Decreasing)
                </div>
                <div className="text-xs text-slate-500 leading-relaxed mt-0.5 tabular-nums">
                  {isTimed
                    ? `Counts down from ${paper.durationMinutes} min to 00:00:00 and auto-submits when time runs out.`
                    : 'Untimed stopwatch mode (counts up gently, no auto-submit).'}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg border border-amber-200 bg-amber-50/50 hover:bg-amber-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={strictMode}
                onChange={(e) => setStrictMode(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
              />
              <div>
                <div className="text-sm font-medium text-amber-950 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  Strict Anti-Cheat Mode
                </div>
                <div className="text-xs text-amber-900/80 leading-relaxed mt-0.5">
                  Monitors fullscreen exit, tab switching, &amp; window blur. 2 warnings allowed; 3rd violation auto-submits immediately.
                </div>
              </div>
            </label>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onConfirm({ shuffleQuestions, shuffleOptions, strictMode, isTimed })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[#1e3a5f] hover:bg-[#162d4b] text-white transition disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {loading ? 'Starting...' : 'Begin CBT Exam'}
          </button>
        </div>
      </div>
    </div>
  );
};
