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

  // Scheduling, Timer & Anti-Cheat options (Upgrade 1 & 3)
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
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Smart Paper Import &amp; Brain Validator</h1>
            <p className="text-sm text-slate-600">
              Parses <code className="px-1.5 py-0.5 rounded bg-slate-200 text-xs">&lt;&lt;&lt;SUN_GATE_PAPER&gt;&gt;&gt;</code> format,
              runs sanity checks, and checks SHA-256 + Jaccard/Cosine duplicates against{' '}
              {isSharedMode ? 'all shared papers' : 'SQLite'}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPromptOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-900 text-sm font-bold shadow-sm transition"
            >
              <Sparkles className="w-4 h-4" />
              Get Paper Prompt
            </button>
            <button
              type="button"
              onClick={handleLoadTemplate}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
            >
              <FileText className="w-4 h-4 text-[#2a6bb5]" />
              Load Template
            </button>
          </div>
        </div>

        {/* Upload Dropzone + Textarea */}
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
          className={`bg-white rounded-xl border-2 border-dashed p-5 space-y-4 transition ${
            dragging ? 'border-[#2a6bb5] bg-sky-50' : 'border-slate-300'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-slate-700">
              <FileUp className="w-5 h-5 text-[#2a6bb5]" />
              <span>Drag &amp; drop a <strong>.md</strong> / <strong>.txt</strong> paper file, or paste raw paper text below.</span>
            </div>
            <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 border border-slate-300">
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
            rows={12}
            spellCheck={false}
            placeholder={`<<<SUN_GATE_PAPER>>>\nEXAM_ID: SUN_2027_W02\nSUNDAY_DATE: 2027-01-10\nTARGET_EXAM: GATE DA\nSYLLABUS: Linear Algebra\nTOTAL_QUESTIONS: 30\nTOTAL_MARKS: 50\nDURATION_MINUTES: 90\n\n=== QUESTIONS ===\n---Q---\n...`}
            className="w-full rounded-lg border border-slate-300 p-3.5 font-mono text-xs leading-relaxed bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2a6bb5]"
          />

          {/* Scheduling, Timer & Strict Mode Controls */}
          <div className="grid md:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            {/* Schedule toggle */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Calendar className="w-4 h-4 text-[#2a6bb5] shrink-0" />
                  <span>Schedule exact date &amp; start time for all users</span>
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
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="time"
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    className="px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                  <div className="col-span-2 text-[10px] text-slate-500">
                    Local timezone → stored as UTC ISO timestamp.
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Anytime / On-Demand: users can start immediately.
                </div>
              )}
            </div>

            {/* Timer toggle */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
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
                  className="mt-0.5 w-4 h-4 accent-[#1e3a5f] shrink-0"
                />
              </label>
              {isTimed ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-600">Minutes:</span>
                  <input
                    type="number"
                    min={1}
                    value={durationOverride}
                    onChange={(e) => setDurationOverride(e.target.value)}
                    placeholder="Auto from paper"
                    className="w-28 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Untimed: shows elapsed stopwatch; never auto-submits on time.
                </div>
              )}
            </div>

            {/* Anti-cheat strict mode */}
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Enable anti-cheat (2 warnings, 3rd auto-submit)</span>
                </div>
                <input
                  type="checkbox"
                  checked={strictMode}
                  onChange={(e) => setStrictMode(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                />
              </label>
              <div className="text-[11px] text-amber-900/80">
                Tracks fullscreen exit, tab switch, and app blur. Default ON for scheduled exams, optional for practice.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {rawText.length > 0 ? `${rawText.length.toLocaleString()} characters loaded` : 'Ready for input'}
            </div>
            <button
              type="button"
              disabled={validating || !rawText.trim()}
              onClick={handleValidate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-semibold disabled:opacity-50 shadow-sm"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              {validating ? 'Parsing & Scanning Duplicates...' : 'Parse, Validate & Detect Duplicates'}
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* DIAGNOSTIC REPORT */}
        {report && (
          <div className="space-y-5">
            <div
              className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
                report.ok ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
              }`}
            >
              <div className="flex items-start gap-3">
                {report.ok ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <h2 className={`text-base font-bold ${report.ok ? 'text-emerald-900' : 'text-red-900'}`}>
                    {report.ok
                      ? `Schema Validated — Ready to ${isSharedMode ? 'Publish to Group' : 'Save'}!`
                      : `Validation Blocked — ${report.errors.length} Error(s) Found`}
                  </h2>
                  <p className="text-xs text-slate-700 mt-0.5">
                    {report.errors.length} error(s) · {report.warnings.length} warning(s) ·{' '}
                    {report.duplicates.length} duplicate flag(s)
                  </p>
                </div>
              </div>

              {report.ok && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(false)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-emerald-600 text-emerald-800 hover:bg-emerald-100 text-sm font-semibold disabled:opacity-50"
                  >
                    <Database className="w-4 h-4" />
                    {isSharedMode ? 'Publish to Shared Library' : 'Save to Library'}
                  </button>
                  {!isScheduled && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50"
                    >
                      Save &amp; Start Exam
                    </button>
                  )}
                </div>
              )}
            </div>

            {report.metadata && (
              <div className="bg-white rounded-xl border border-slate-200 p-4 grid sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <MetaItem label="Exam ID" value={report.metadata.examId || '—'} />
                <MetaItem label="Sunday Date" value={report.metadata.sundayDate || '—'} />
                <MetaItem label="Target Exam" value={report.metadata.targetExam || '—'} />
                <MetaItem label="Questions" value={String(report.metadata.totalQuestions)} />
                <MetaItem label="Total Marks" value={String(report.metadata.totalMarks)} />
                <MetaItem
                  label="Duration"
                  value={isTimed ? `${durationOverride || report.metadata.durationMinutes} min` : 'Untimed'}
                />
                <div className="sm:col-span-3 lg:col-span-6 pt-2 border-t border-slate-100">
                  <span className="text-slate-500 font-semibold uppercase tracking-wide">Syllabus: </span>
                  <span className="text-slate-800">{report.metadata.syllabus}</span>
                </div>
              </div>
            )}

            {report.errors.length > 0 && (
              <div className="bg-white rounded-xl border border-red-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  Blocking Errors ({report.errors.length})
                </h3>
                <ul className="space-y-1.5 text-xs text-red-800">
                  {report.errors.map((e, idx) => (
                    <li key={idx} className="px-3 py-2 rounded bg-red-50 border border-red-100 font-mono">
                      [{e.code}] {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {report.warnings.length > 0 && (
              <div className="bg-white rounded-xl border border-amber-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-amber-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Warnings ({report.warnings.length})
                </h3>
                <ul className="space-y-1.5 text-xs text-amber-900">
                  {report.warnings.map((w, idx) => (
                    <li key={idx} className="px-3 py-2 rounded bg-amber-50 border border-amber-100">
                      <span className="font-mono font-semibold">[{w.code}]</span> {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {report.duplicates.length > 0 ? (
              <div className="bg-white rounded-xl border border-orange-300 p-4 space-y-3">
                <h3 className="text-sm font-bold text-orange-800 flex items-center gap-2">
                  <CopyCheck className="w-4 h-4" />
                  Zero-Repeat Duplicate Detector Alerts ({report.duplicates.length})
                </h3>
                <div className="space-y-2">
                  {report.duplicates.map((dup, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-orange-50 border border-orange-200 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-orange-900">
                          New Q <code>{dup.newQuestionId}</code> matches{' '}
                          <code>{dup.matchedExamId}</code> → <code>{dup.matchedQuestionId}</code>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            dup.matchType === 'EXACT' ? 'bg-red-600 text-white' : 'bg-orange-500 text-white'
                          }`}
                        >
                          {dup.matchType} · {(dup.similarity * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-slate-600">
                        Jaccard: {(dup.jaccard * 100).toFixed(1)}% · Cosine: {(dup.cosine * 100).toFixed(1)}% · Scope:{' '}
                        {dup.scope === 'DATABASE' ? 'Previous Stored Paper' : 'Intra-Paper'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              report.questions.length > 0 && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
                  <CopyCheck className="w-4 h-4 text-emerald-600" />
                  Zero-Repeat Check Passed: 0 exact or near-duplicates (&gt;80% similarity) found across all stored papers.
                </div>
              )
            )}

            {/* Leak-free Parsed Paper Structure */}
            {report.questions.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-emerald-600" />
                    Parsed Paper Structure ({report.questions.length} Questions Verified)
                  </h3>
                  <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    Spoiler-Free: Questions, options, answers &amp; solutions hidden until review
                  </span>
                </div>
                <div className="overflow-x-auto -mx-2 px-2">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50/70 text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="text-left px-4 py-2.5">ID</th>
                        <th className="text-left px-3 py-2.5">Section</th>
                        <th className="text-center px-3 py-2.5">Type</th>
                        <th className="text-center px-3 py-2.5">Marks / Neg</th>
                        <th className="text-left px-3 py-2.5">Difficulty</th>
                        <th className="text-right px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.questions.map((q) => (
                        <tr key={q.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2 font-mono font-bold text-[#1e3a5f]">{q.id}</td>
                          <td className="px-3 py-2 text-slate-700">{q.section}</td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                q.type === 'MCQ'
                                  ? 'bg-blue-100 text-blue-800'
                                  : q.type === 'MSQ'
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {q.type}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-slate-700">
                            +{q.marks} / {q.negLabel}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{q.difficulty || '—'}</td>
                          <td className="px-4 py-2 text-right">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              Parsed &amp; Key Matched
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

      <PaperPromptModal open={promptOpen} onClose={() => setPromptOpen(false)} />
    </AppShell>
  );
};

const MetaItem: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
    <div className="text-sm font-bold text-slate-900 truncate">{value}</div>
  </div>
);
