import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  CopyCheck,
  Database,
  FileText,
  FileUp,
  Lock,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { ValidationReport } from '../types';
import { AppShell } from '../components/AppShell';
import { PaperPromptModal } from '../components/PaperPromptModal';

export const ImportPage: React.FC = () => {
  const navigate = useNavigate();
  const { isSharedMode, requireStudent } = useAuth();
  const [rawText, setRawText] = useState('');
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);

  const [isScheduled, setIsScheduled] = useState(false);
  const [schedDate, setSchedDate] = useState('');
  const [schedTime, setSchedTime] = useState('10:00');
  const [isTimed, setIsTimed] = useState(true);
  const [durationOverride, setDurationOverride] = useState('');
  const [strictMode, setStrictMode] = useState(false);

  const handleLoadTemplate = async () => {
    try {
      const res = await api.getSampleTemplate();
      const updated = res.raw.replace('SUN_2027_W01_SAMPLE', 'SUN_2027_W02_COPY');
      setRawText(updated);
      setReport(null);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load template.');
    }
  };

  const readFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ''));
      setReport(null);
      setError(null);
    };
    reader.readAsText(file);
  };

  const handleValidate = async () => {
    if (!rawText.trim()) {
      setError('Paste paper text or upload a .md / .txt file first.');
      return;
    }
    setValidating(true);
    setError(null);
    try {
      const res = await api.validatePaper(rawText);
      setReport(res);
      if (res.metadata) {
        if (!durationOverride) setDurationOverride(String(res.metadata.durationMinutes));
        if (!schedDate) setSchedDate(res.metadata.sundayDate);
      }
    } catch (err: any) {
      setError(err.message || 'Validation failed.');
    } finally {
      setValidating(false);
    }
  };

  const handleSave = (launchImmediately = false) => {
    if (!report?.ok) return;

    let scheduledStartAt: string | null = null;
    if (isScheduled) {
      if (!schedDate || !schedTime) {
        setError('Please pick both a date and exact start time for the scheduled exam.');
        return;
      }
      const parsedDt = new Date(`${schedDate}T${schedTime}:00`);
      if (Number.isNaN(parsedDt.getTime())) {
        setError('Invalid scheduled date or time.');
        return;
      }
      scheduledStartAt = parsedDt.toISOString();
    }

    const durationMinutes = Number(durationOverride) > 0
      ? Math.round(Number(durationOverride))
      : report.metadata?.durationMinutes || 60;

    requireStudent(async (student) => {
      setSaving(true);
      setError(null);
      try {
        const saved = await api.importPaper(rawText, {
          title: report.metadata?.examId,
          durationMinutes,
          isScheduled,
          scheduledStartAt,
          isTimed,
          strictMode,
          createdByRegNo: student.regNo,
          createdByName: student.displayName,
        });

        const isLockedNow = isScheduled && scheduledStartAt && Date.parse(scheduledStartAt) > Date.now();
        if (saved.syncStatus === 'error') {
          setError(
            `Saved locally only — failed to publish to Supabase for other users: ${saved.syncError || 'Unknown sync error'}. Open Library and click Retry.`,
          );
          setSaving(false);
          return;
        }
        if (launchImmediately && !isLockedNow) {
          const started = await api.startAttempt({
            paperId: saved.paperId,
            shuffleQuestions: true,
            shuffleOptions: false,
            strictMode,
          });
          navigate(`/exam/${started.attemptId}`);
        } else {
          navigate('/library');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to save paper.');
        setSaving(false);
      }
    });
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Clean Page Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Import Paper</h1>
            <p className="text-sm text-slate-500">
              Upload or paste a <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-xs">&lt;&lt;&lt;SUN_GATE_PAPER&gt;&gt;&gt;</code> file to validate and publish.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 transition"
          >
            <FileText className="w-4 h-4 text-slate-500" />
            Load Sample Template
          </button>
        </div>

        {/* 2-Column Desktop Layout (lg:grid-cols-3) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* LEFT (2 cols): Upload/Paste + Validation Diagnostics */}
          <div className="lg:col-span-2 space-y-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) readFile(file);
              }}
              className={`bg-white rounded-xl border p-5 sm:p-6 space-y-4 transition ${
                dragging ? 'border-blue-500 bg-blue-50/40 border-dashed border-2' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                    <FileUp className="w-4 h-4 text-[#1e3a5f]" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">Upload or paste paper</div>
                    <div className="text-xs text-slate-500">Supports .md and .txt files</div>
                  </div>
                </div>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 border border-slate-300 transition">
                  Choose File
                  <input
                    type="file"
                    accept=".md,.txt,.markdown"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) readFile(file);
                    }}
                  />
                </label>
              </div>

              <textarea
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setReport(null);
                }}
                rows={13}
                spellCheck={false}
                placeholder={`<<<SUN_GATE_PAPER>>>\nEXAM_ID: SUN_2027_W02\nSUNDAY_DATE: 2027-01-10\nTARGET_EXAM: GATE DA\nSYLLABUS: Linear Algebra\nTOTAL_QUESTIONS: 30\nTOTAL_MARKS: 50\nDURATION_MINUTES: 90\n\n=== QUESTIONS ===\n---Q---\n...`}
                className="w-full rounded-lg border border-slate-200 p-3.5 font-mono text-xs leading-relaxed bg-slate-50 focus:bg-white focus:border-blue-500 transition"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500 tabular-nums">
                  {rawText.length > 0 ? `${rawText.length.toLocaleString()} characters` : 'Ready for input'}
                </span>
                <button
                  type="button"
                  disabled={validating || !rawText.trim()}
                  onClick={handleValidate}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium disabled:opacity-50 transition"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  {validating ? 'Validating…' : 'Validate & Check Duplicates'}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Diagnostic Report */}
            {report && (
              <div className="space-y-4">
                <div
                  className={`rounded-xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${
                    report.ok ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {report.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <h2 className={`text-sm font-semibold ${report.ok ? 'text-emerald-900' : 'text-rose-900'}`}>
                        {report.ok
                          ? 'Validation passed — ready to publish'
                          : `Validation blocked — ${report.errors.length} error(s) found`}
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        {report.errors.length} errors · {report.warnings.length} warnings · {report.duplicates.length} duplicate flags
                      </p>
                    </div>
                  </div>
                </div>

                {report.metadata && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                    <MetaItem label="Exam ID" value={report.metadata.examId || '—'} />
                    <MetaItem label="Sunday Date" value={report.metadata.sundayDate || '—'} />
                    <MetaItem label="Target Exam" value={report.metadata.targetExam || '—'} />
                    <MetaItem label="Questions" value={String(report.metadata.totalQuestions)} />
                    <MetaItem label="Total Marks" value={String(report.metadata.totalMarks)} />
                    <MetaItem
                      label="Duration"
                      value={isTimed ? `${durationOverride || report.metadata.durationMinutes} min` : 'Untimed'}
                    />
                    <div className="col-span-2 sm:col-span-3 pt-3 border-t border-slate-100">
                      <span className="text-slate-500 font-medium">Syllabus: </span>
                      <span className="text-slate-800">{report.metadata.syllabus}</span>
                    </div>
                  </div>
                )}

                {report.errors.length > 0 && (
                  <div className="bg-white rounded-xl border border-rose-200 p-5 space-y-2.5">
                    <h3 className="text-sm font-semibold text-rose-700 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      Blocking Errors ({report.errors.length})
                    </h3>
                    <ul className="space-y-1.5 text-xs text-rose-800">
                      {report.errors.map((e, idx) => (
                        <li key={idx} className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-100 font-mono">
                          [{e.code}] {e.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {report.warnings.length > 0 && (
                  <div className="bg-white rounded-xl border border-amber-200 p-5 space-y-2.5">
                    <h3 className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" />
                      Warnings ({report.warnings.length})
                    </h3>
                    <ul className="space-y-1.5 text-xs text-amber-900">
                      {report.warnings.map((w, idx) => (
                        <li key={idx} className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-100">
                          <span className="font-mono font-semibold">[{w.code}]</span> {w.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {report.duplicates.length > 0 ? (
                  <div className="bg-white rounded-xl border border-amber-200 p-5 space-y-2.5">
                    <h3 className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                      <CopyCheck className="w-4 h-4" />
                      Duplicate Alerts ({report.duplicates.length})
                    </h3>
                    <div className="space-y-2">
                      {report.duplicates.map((dup, idx) => (
                        <div key={idx} className="p-3 rounded-lg bg-amber-50 border border-amber-100 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-amber-950">
                              <code>{dup.newQuestionId}</code> matches <code>{dup.matchedExamId}</code> → <code>{dup.matchedQuestionId}</code>
                            </span>
                            <span className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold tabular-nums">
                              {dup.matchType} · {(dup.similarity * 100).toFixed(1)}%
                            </span>
                          </div>
                          <div className="text-slate-600 tabular-nums">
                            Jaccard: {(dup.jaccard * 100).toFixed(1)}% · Cosine: {(dup.cosine * 100).toFixed(1)}% ·{' '}
                            {dup.scope === 'DATABASE' ? 'Previous Stored Paper' : 'Intra-Paper'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  report.questions.length > 0 && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
                      <CopyCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      Zero duplicates found (&gt;80% similarity threshold).
                    </div>
                  )
                )}

                {/* Spoiler-Free Parsed Structure Table */}
                {report.questions.length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2 tabular-nums">
                        <Lock className="w-4 h-4 text-emerald-600" />
                        Parsed Paper Structure ({report.questions.length})
                      </h3>
                      <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        Spoiler-free · Answers hidden until review
                      </span>
                    </div>
                    <div className="overflow-x-auto -mx-2 px-2">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50/70 text-slate-500 font-medium border-b border-slate-200">
                          <tr>
                            <th className="text-left px-4 py-2.5">ID</th>
                            <th className="text-left px-3 py-2.5">Section</th>
                            <th className="text-center px-3 py-2.5">Type</th>
                            <th className="text-right px-3 py-2.5">Marks / Neg</th>
                            <th className="text-left px-3 py-2.5">Difficulty</th>
                            <th className="text-right px-4 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {report.questions.map((q) => (
                            <tr key={q.id} className="hover:bg-slate-50/60">
                              <td className="px-4 py-2.5 font-mono font-semibold text-[#1e3a5f] whitespace-nowrap">{q.id}</td>
                              <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">{q.section}</td>
                              <td className="px-3 py-2.5 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                                    q.type === 'MCQ'
                                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                      : q.type === 'MSQ'
                                        ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {q.type}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                +{q.marks} / {q.negLabel}
                              </td>
                              <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{q.difficulty || '—'}</td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Matched
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT (1 col): Prompt Helper + Exam Settings + Publish CTA */}
          <aside className="space-y-5">
            {/* Prominent Get Paper Prompt helper card */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Need a new Sunday paper?</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Copy the exact GATE paper-setter prompt to generate a zero-repeat paper formatted for instant import.
              </p>
              <button
                type="button"
                onClick={() => setPromptOpen(true)}
                className="w-full py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium inline-flex items-center justify-center gap-2 transition"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                Get Paper Prompt
              </button>
            </div>

            {/* Settings Panel */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Exam Settings</h2>

              {/* Schedule */}
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
                    <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Schedule start time</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isScheduled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsScheduled(next);
                      if (next) setStrictMode(true);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
                  />
                </label>
                {isScheduled ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <input
                      type="date"
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <input
                      type="time"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <div className="col-span-2 text-[11px] text-slate-500">
                      Stored as UTC so all users unlock together.
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">On-demand: start anytime.</p>
                )}
              </div>

              {/* Timer */}
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
                    <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Countdown timer</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isTimed}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsTimed(next);
                      if (!next && !isScheduled) setStrictMode(false);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
                  />
                </label>
                {isTimed ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Minutes</span>
                    <input
                      type="number"
                      min={1}
                      value={durationOverride}
                      onChange={(e) => setDurationOverride(e.target.value)}
                      placeholder="Auto"
                      className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs tabular-nums"
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">Untimed stopwatch mode.</p>
                )}
              </div>

              {/* Strict anti-cheat */}
              <label className="flex items-start justify-between gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-medium text-slate-800">Strict anti-cheat</div>
                    <div className="text-[11px] text-slate-500">2 warnings, 3rd auto-submits</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={strictMode}
                  onChange={(e) => setStrictMode(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
                />
              </label>

              {/* Publish CTAs */}
              <div className="pt-2 space-y-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={!report?.ok || saving}
                  onClick={() => handleSave(false)}
                  className="w-full py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-40 transition"
                >
                  <Database className="w-4 h-4" />
                  {saving ? 'Publishing…' : isSharedMode ? 'Publish Paper' : 'Save to Library'}
                </button>
                {report?.ok && !isScheduled && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(true)}
                    className="w-full py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium transition disabled:opacity-40"
                  >
                    Save &amp; Start Now
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>

      <PaperPromptModal open={promptOpen} onClose={() => setPromptOpen(false)} />
    </AppShell>
  );
};

const MetaItem: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div className="text-[11px] font-medium text-slate-500">{label}</div>
    <div className="text-sm font-semibold text-slate-900 truncate tabular-nums mt-0.5">{value}</div>
  </div>
);
