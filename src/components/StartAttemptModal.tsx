import React, { useEffect, useState } from 'react';
import { Clock, Play, ShieldAlert, Shuffle, X } from 'lucide-react';
import type { PaperSummary } from '../types';

interface StartAttemptModalProps {
  paper: PaperSummary | null;
  onClose: () => void;
  onConfirm: (opts: { shuffleQuestions: boolean; shuffleOptions: boolean; strictMode: boolean }) => void;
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

  useEffect(() => {
    if (paper) {
      setStrictMode(paper.strictMode);
    }
  }, [paper]);

  if (!paper) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-[94vw] max-w-md max-h-[90dvh] overflow-y-auto">
        <div className="bg-[#1e3a5f] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <Shuffle className="w-4 h-4 text-amber-300" />
            <span>Launch Exam Session</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/15">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <div className="text-xs font-semibold text-sky-700 uppercase tracking-wide">{paper.targetExam}</div>
            <h3 className="text-lg font-bold text-slate-900">{paper.title || paper.examId}</h3>
            <p className="text-sm text-slate-600 mt-0.5 line-clamp-2">{paper.syllabus}</p>
            <div className="flex flex-wrap gap-2 mt-2.5 text-xs">
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                {paper.totalQuestions} Questions
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                {paper.totalMarks} Marks
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                <Clock className="w-3 h-3" />
                {paper.isTimed ? `${paper.durationMinutes} min (Timed)` : 'Untimed Stopwatch'}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-200 pt-3.5">
            <label className="flex items-start gap-3 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#1e3a5f]"
              />
              <div>
                <div className="text-sm font-semibold text-slate-900">Shuffle Question Sequence</div>
                <div className="text-xs text-slate-500">
                  Randomizes question order within each section using a saved Fisher-Yates seed.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#1e3a5f]"
              />
              <div>
                <div className="text-sm font-semibold text-slate-900">Shuffle MCQ/MSQ options too</div>
                <div className="text-xs text-slate-500">
                  Safely remaps A–D labels and answer keys dynamically so grading stays 100% accurate.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-2.5 rounded-lg border border-amber-200 bg-amber-50/50 hover:bg-amber-50 cursor-pointer">
              <input
                type="checkbox"
                checked={strictMode}
                onChange={(e) => setStrictMode(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-amber-600"
              />
              <div>
                <div className="text-sm font-semibold text-amber-950 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                  Strict Anti-Cheat Mode
                </div>
                <div className="text-xs text-amber-900/80">
                  Monitors fullscreen exit, tab switching, &amp; window blur. 2 warnings allowed; 3rd violation auto-submits immediately.
                </div>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onConfirm({ shuffleQuestions, shuffleOptions, strictMode })}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold bg-[#1e3a5f] hover:bg-[#162d4b] text-white disabled:opacity-60"
            >
              <Play className="w-4 h-4 fill-current" />
              {loading ? 'Starting...' : 'Begin CBT Exam'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
