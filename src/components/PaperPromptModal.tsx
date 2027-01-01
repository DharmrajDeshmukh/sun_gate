import React, { useState } from 'react';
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
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(RAW_TEMPLATE);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = RAW_TEMPLATE;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-4xl w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden">
        <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-slate-100 text-[#1e3a5f] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <h2 className="font-semibold text-base text-slate-900 truncate">GATE Paper Generator Prompt</h2>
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

        <div className="p-5 overflow-y-auto space-y-4">
          <p className="text-xs leading-relaxed text-slate-500">
            Click <strong className="font-medium text-slate-700">Copy Prompt</strong> and paste it into any AI model to generate a ready-to-import Sunday paper.
          </p>

          {/* Prompt text */}
          <div className="relative">
            <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-[460px] whitespace-pre-wrap border border-slate-800">
              {RAW_TEMPLATE}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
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
