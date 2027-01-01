import React, { useEffect, useState } from 'react';
import { Calendar, Clock, Save, ShieldAlert, X } from 'lucide-react';
import type { PaperSummary } from '../types';

interface EditPaperModalProps {
  paper: PaperSummary | null;
  onClose: () => void;
  onSave: (
    paperId: number,
    updates: {
      title: string;
      sundayDate: string;
      syllabus: string;
      durationMinutes: number;
      isScheduled: boolean;
      scheduledStartAt: string | null;
      isTimed: boolean;
      strictMode: boolean;
    },
  ) => Promise<void>;
}

function toLocalDateAndTime(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '', time: '10:00' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '10:00' };
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export const EditPaperModal: React.FC<EditPaperModalProps> = ({ paper, onClose, onSave }) => {
  const [title, setTitle] = useState('');
  const [sundayDate, setSundayDate] = useState('');
  const [syllabus, setSyllabus] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [isScheduled, setIsScheduled] = useState(false);
  const [schedDate, setSchedDate] = useState('');
  const [schedTime, setSchedTime] = useState('10:00');
  const [isTimed, setIsTimed] = useState(true);
  const [strictMode, setStrictMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!paper) return;
    setTitle(paper.title || paper.examId);
    setSundayDate(paper.sundayDate);
    setSyllabus(paper.syllabus);
    setDurationMinutes(paper.durationMinutes);
    setIsScheduled(paper.isScheduled);
    const local = toLocalDateAndTime(paper.scheduledStartAt);
    setSchedDate(local.date || paper.sundayDate);
    setSchedTime(local.time);
    setIsTimed(paper.isTimed);
    setStrictMode(paper.strictMode);
  }, [paper]);

  if (!paper) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let scheduledStartAt: string | null = null;
    if (isScheduled) {
      if (!schedDate || !schedTime) {
        alert('Please select both date and exact start time for a scheduled exam.');
        return;
      }
      const parsed = new Date(`${schedDate}T${schedTime}:00`);
      if (Number.isNaN(parsed.getTime())) {
        alert('Invalid scheduled date/time.');
        return;
      }
      scheduledStartAt = parsed.toISOString();
    }

    setSaving(true);
    try {
      await onSave(paper.id, {
        title,
        sundayDate,
        syllabus,
        durationMinutes: Math.max(1, Number(durationMinutes) || 60),
        isScheduled,
        scheduledStartAt,
        isTimed,
        strictMode,
      });
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to update paper.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden"
      >
        <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-slate-900 truncate">Edit Paper Settings</h2>
            <p className="text-xs text-slate-500 font-mono truncate">{paper.examId}</p>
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

        <div className="p-5 space-y-4 text-sm overflow-y-auto flex-1 min-h-0">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Display Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Sunday Date</label>
              <input
                type="date"
                value={sundayDate}
                onChange={(e) => setSundayDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Syllabus</label>
            <textarea
              rows={2}
              value={syllabus}
              onChange={(e) => setSyllabus(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 leading-relaxed transition"
            />
          </div>

          {/* Scheduling */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2 font-medium text-slate-800 text-sm">
                <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Schedule exact date &amp; start time</span>
              </div>
              <input
                type="checkbox"
                checked={isScheduled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsScheduled(next);
                  if (next) setStrictMode(true);
                }}
                className="w-4 h-4 accent-[#1e3a5f] shrink-0"
              />
            </label>
            {isScheduled && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Start Date (local)</label>
                  <input
                    type="date"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Start Time (local)</label>
                  <input
                    type="time"
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 tabular-nums"
                  />
                </div>
                <div className="col-span-2 text-[11px] text-slate-500">
                  Stored as UTC ISO timestamp so all friends unlock at the exact same second.
                </div>
              </div>
            )}
          </div>

          {/* Timer */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2 font-medium text-slate-800 text-sm">
                <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Enable countdown timer</span>
              </div>
              <input
                type="checkbox"
                checked={isTimed}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsTimed(next);
                  if (!next && !isScheduled) setStrictMode(false);
                }}
                className="w-4 h-4 accent-[#1e3a5f] shrink-0"
              />
            </label>
            {isTimed ? (
              <div className="flex items-center gap-2.5 pt-0.5">
                <label className="text-xs text-slate-600">Duration (minutes):</label>
                <input
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900 tabular-nums"
                />
              </div>
            ) : (
              <div className="text-[11px] text-slate-500">
                Untimed mode: displays a gentle elapsed stopwatch and never auto-submits on time.
              </div>
            )}
          </div>

          {/* Strict mode */}
          <label className="flex items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <div>
                <div className="font-medium text-slate-800 text-sm">Enable anti-cheat (strict mode)</div>
                <div className="text-[11px] text-slate-500">2 warnings, 3rd violation auto-submits exam</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={strictMode}
              onChange={(e) => setStrictMode(e.target.checked)}
              className="w-4 h-4 accent-[#1e3a5f] shrink-0"
            />
          </label>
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
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium transition disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
