import React, { useMemo, useState } from 'react';
import { Check, Copy, Sparkles, X } from 'lucide-react';

interface PaperPromptModalProps {
  open: boolean;
  onClose: () => void;
}

const RAW_TEMPLATE = `You are a GATE exam paper setter (IISc / IIT professor level). Create a fresh, zero-repeat, exam-grade Sunday mock question paper formatted STRICTLY for direct import into my \`sun_gate\` software.

INPUT DETAILS (Fill before pasting):
- EXAM_ID: [e.g., SUN_2027_W01]
- SUNDAY_DATE: [e.g., 2027-01-03]
- TARGET_EXAM: [e.g., GATE DA / GATE CSE]
- SYLLABUS_FOR_THIS_SUNDAY: [Paste exact chapters/topics here]
- TOTAL_QUESTIONS: [e.g., 30]
- TOTAL_MARKS: [e.g., 50]
- DURATION_MINUTES: [e.g., 90]
- DIFFICULTY_TARGET: GATE-level or harder (high probability conceptual & multi-concept questions)
- AVOID_REPEATING_THESE_PAST_TOPICS_OR_QUESTIONS: [Optional: paste previous concepts/question summaries or leave "None"]

STRICT QUESTION QUALITY RULES:
1. ZERO REPETITION: Every single question inside this paper must test a distinct concept or edge case. Do NOT repeat templates, formulas, or reworded versions of the same question.
2. GATE-LEVEL OR HARDER: At least 70% of questions must match real GATE difficulty or slightly harder (IISc/old-IIT level). Prioritize high-probability exam traps, boundary cases, multi-concept synthesis, and PYQ-inspired variants.
3. MIXED QUESTION TYPES: Include a balanced mix of \`MCQ\`, \`MSQ\`, and \`NAT\` across \`1\`-mark and \`2\`-mark questions. (Total marks must exactly equal TOTAL_MARKS.)
4. NO AMBIGUITY: Every \`NAT\` question must specify rounding precision inside the question text (e.g., "rounded off to 2 decimal places") and provide an appropriate \`TOLERANCE\` in the key.
5. VERIFIED MATH & CODE: Double-check every calculation, probability value, matrix op, and code trace before outputting the answer key.
6. STRUCTURE: Put ALL questions first (without any answers or hints inside the question blocks), then put ALL answers and concise step-by-step derivations/shortcuts inside the \`KEY\` section at the bottom.
7. FORMATTING: Output the ENTIRE paper inside ONE plain Markdown/text code block using the EXACT delimiter tags below so \`sun_gate\`'s parser reads it with zero errors. Do NOT add extra commentary inside the block.

EXACT OUTPUT SCHEMA (Follow verbatim):

<<<SUN_GATE_PAPER>>>
EXAM_ID: [same as input]
SUNDAY_DATE: [YYYY-MM-DD]
TARGET_EXAM: [GATE DA / GATE CSE]
SYLLABUS: [comma-separated topics]
TOTAL_QUESTIONS: [integer]
TOTAL_MARKS: [integer]
DURATION_MINUTES: [integer]

=== QUESTIONS ===

---Q---
ID: Q01
SECTION: Core Subject
TYPE: MCQ
MARKS: 1
NEG: 0.3333
TOPIC: [Exact Subtopic Name]
DIFFICULTY: Hard
TAG: [High-Prob Concept / PYQ-Variant / Trap]
QUESTION:
[Write question text here using LaTeX \`$...$\` / \`$$...$$\` and triple-backtick code blocks if needed.]
OPTIONS:
A) [Option A]
B) [Option B]
C) [Option C]
D) [Option D]

---Q---
ID: Q02
SECTION: Core Subject
TYPE: MSQ
MARKS: 2
NEG: 0
TOPIC: [Exact Subtopic Name]
DIFFICULTY: Hard
TAG: [High-Prob Concept]
QUESTION:
[Write MSQ question text here.]
OPTIONS:
A) [Option A]
B) [Option B]
C) [Option C]
D) [Option D]

---Q---
ID: Q03
SECTION: Core Subject
TYPE: NAT
MARKS: 2
NEG: 0
TOPIC: [Exact Subtopic Name]
DIFFICULTY: GATE+
TAG: [Boundary Case]
QUESTION:
[Write NAT question text here, explicitly stating rounding if decimal.]
OPTIONS:
NONE

=== ANSWER_KEY ===

---KEY---
ID: Q01
ANS: B
TOLERANCE: 0
EXPLANATION: [Concise step-by-step derivation + fast exam shortcut.]

---KEY---
ID: Q02
ANS: A,C
TOLERANCE: 0
EXPLANATION: [Why A and C are correct and why B and D are false.]

---KEY---
ID: Q03
ANS: 0.42
TOLERANCE: 0.01
EXPLANATION: [Exact calculation steps + final rounded value.]

<<<END_PAPER>>>`;

export const PaperPromptModal: React.FC<PaperPromptModalProps> = ({ open, onClose }) => {
  const [examId, setExamId] = useState('');
  const [sundayDate, setSundayDate] = useState('');
  const [targetExam, setTargetExam] = useState('');
  const [syllabus, setSyllabus] = useState('');
  const [totalQuestions, setTotalQuestions] = useState('');
  const [totalMarks, setTotalMarks] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [copied, setCopied] = useState(false);

  const filledPrompt = useMemo(() => {
    let out = RAW_TEMPLATE;
    if (examId.trim()) {
      out = out.replace('[e.g., SUN_2027_W01]', examId.trim());
      out = out.replace('EXAM_ID: [same as input]', `EXAM_ID: ${examId.trim()}`);
    }
    if (sundayDate.trim()) {
      out = out.replace('[e.g., 2027-01-03]', sundayDate.trim());
      out = out.replace('SUNDAY_DATE: [YYYY-MM-DD]', `SUNDAY_DATE: ${sundayDate.trim()}`);
    }
    if (targetExam.trim()) {
      out = out.replace('[e.g., GATE DA / GATE CSE]', targetExam.trim());
      out = out.replace('TARGET_EXAM: [GATE DA / GATE CSE]', `TARGET_EXAM: ${targetExam.trim()}`);
    }
    if (syllabus.trim()) {
      out = out.replace('[Paste exact chapters/topics here]', syllabus.trim());
      out = out.replace('SYLLABUS: [comma-separated topics]', `SYLLABUS: ${syllabus.trim()}`);
    }
    if (totalQuestions.trim()) {
      out = out.replace('[e.g., 30]', totalQuestions.trim());
      out = out.replace('TOTAL_QUESTIONS: [integer]', `TOTAL_QUESTIONS: ${totalQuestions.trim()}`);
    }
    if (totalMarks.trim()) {
      out = out.replace('[e.g., 50]', totalMarks.trim());
      out = out.replace('TOTAL_MARKS: [integer]', `TOTAL_MARKS: ${totalMarks.trim()}`);
    }
    if (durationMinutes.trim()) {
      out = out.replace('[e.g., 90]', durationMinutes.trim());
      out = out.replace('DURATION_MINUTES: [integer]', `DURATION_MINUTES: ${durationMinutes.trim()}`);
    }
    return out;
  }, [examId, sundayDate, targetExam, syllabus, totalQuestions, totalMarks, durationMinutes]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(filledPrompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = filledPrompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-[#1e3a5f] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-bold">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>GATE Paper Generator Prompt</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/15">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="text-xs text-slate-600">
            Optionally fill in the details below to live-substitute them into the prompt, then click <strong>Copy Prompt</strong> and paste it into any AI model to generate a ready-to-import Sunday paper.
          </div>

          {/* Quick-fill inputs */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">EXAM_ID</label>
              <input
                type="text"
                value={examId}
                onChange={(e) => setExamId(e.target.value)}
                placeholder="SUN_2027_W02"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">SUNDAY_DATE</label>
              <input
                type="date"
                value={sundayDate}
                onChange={(e) => setSundayDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">TARGET_EXAM</label>
              <input
                type="text"
                value={targetExam}
                onChange={(e) => setTargetExam(e.target.value)}
                placeholder="GATE DA"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">TOTAL_QUESTIONS</label>
              <input
                type="number"
                value={totalQuestions}
                onChange={(e) => setTotalQuestions(e.target.value)}
                placeholder="30"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">TOTAL_MARKS</label>
              <input
                type="number"
                value={totalMarks}
                onChange={(e) => setTotalMarks(e.target.value)}
                placeholder="50"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">DURATION_MINUTES</label>
              <input
                type="number"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="90"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">SYLLABUS</label>
              <input
                type="text"
                value={syllabus}
                onChange={(e) => setSyllabus(e.target.value)}
                placeholder="Linear Algebra, Probability, Calculus"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
              />
            </div>
          </div>

          {/* Prompt text */}
          <div className="relative">
            <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-[380px] whitespace-pre-wrap border border-slate-700">
              {filledPrompt}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold transition shadow-sm ${
              copied
                ? 'bg-emerald-600 text-white'
                : 'bg-[#1e3a5f] hover:bg-[#162d4b] text-white'
            }`}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Prompt'}
          </button>
        </div>
      </div>
    </div>
  );
};
