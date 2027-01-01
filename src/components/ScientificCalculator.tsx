import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, Minimize2, X } from 'lucide-react';

interface ScientificCalculatorProps {
  open: boolean;
  onClose: () => void;
}

type AngleMode = 'DEG' | 'RAD';

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0) return NaN;
  if (n > 170) return Infinity;
  if (Math.abs(n - Math.round(n)) > 1e-12) return NaN;
  const k = Math.round(n);
  let res = 1;
  for (let i = 2; i <= k; i++) res *= i;
  return res;
}

function formatCalcResult(val: number): string {
  if (!Number.isFinite(val)) {
    return Number.isNaN(val) ? 'Error' : val > 0 ? 'Infinity' : '-Infinity';
  }
  if (Math.abs(val) < 1e-14) return '0';
  // Clean floating point noise like sin(30°) = 0.49999999999999994
  const rounded = Number(val.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) < 1e-7 && rounded !== 0)) {
    return rounded.toExponential(8).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}

/**
 * Safe recursive-descent math expression evaluator (NO eval/Function).
 */
function evaluateExpression(expr: string, angleMode: AngleMode): number {
  const toRad = (x: number) => (angleMode === 'DEG' ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (angleMode === 'DEG' ? (x * 180) / Math.PI : x);

  // Tokenize
  const tokens: Array<{ type: string; value: string }> = [];
  let i = 0;
  const src = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');

  while (i < src.length) {
    const ch = src[i];
    if (/\d|\./.test(ch)) {
      let num = ch;
      i++;
      while (i < src.length && (/\d|\./.test(src[i]) || ((src[i] === 'e' || src[i] === 'E') && /[+\-\d]/.test(src[i + 1] || '')))) {
        if ((src[i] === 'e' || src[i] === 'E') && (src[i + 1] === '+' || src[i + 1] === '-')) {
          num += src[i] + src[i + 1];
          i += 2;
        } else {
          num += src[i];
          i++;
        }
      }
      tokens.push({ type: 'NUM', value: num });
    } else if (/[a-zA-Zπ]/.test(ch)) {
      let id = ch;
      i++;
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) {
        id += src[i];
        i++;
      }
      tokens.push({ type: 'ID', value: id });
    } else if ('+-*/^()!%,'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
    } else {
      throw new Error('Invalid character');
    }
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek()?.type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek()?.type === 'OP' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
      const op = consume().value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? NaN : left / right;
      else left = left % right;
    }
    return left;
  };

  const parsePower = (): number => {
    let left = parseUnary();
    if (peek()?.type === 'OP' && peek().value === '^') {
      consume();
      const right = parsePower(); // right-associative
      left = Math.pow(left, right);
    }
    return left;
  };

  const parseUnary = (): number => {
    if (peek()?.type === 'OP' && peek().value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === 'OP' && peek().value === '+') {
      consume();
      return parseUnary();
    }
    return parsePostfix();
  };

  const parsePostfix = (): number => {
    let val = parsePrimary();
    while (peek()?.type === 'OP' && peek().value === '!') {
      consume();
      val = factorial(val);
    }
    return val;
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end');
    if (tok.type === 'NUM') {
      consume();
      return parseFloat(tok.value);
    }
    if (tok.type === 'ID') {
      consume();
      if (tok.value === 'pi' || tok.value === 'π') return Math.PI;
      if (tok.value === 'e') return Math.E;
      if (peek()?.type === 'OP' && peek().value === '(') {
        consume();
        const arg = parseExpr();
        let arg2: number | null = null;
        if (peek()?.type === 'OP' && peek().value === ',') {
          consume();
          arg2 = parseExpr();
        }
        if (peek()?.value === ')') consume();
        switch (tok.value) {
          case 'sin': return Math.sin(toRad(arg));
          case 'cos': return Math.cos(toRad(arg));
          case 'tan': {
            if (angleMode === 'DEG' && Math.abs(((arg % 180) + 180) % 180 - 90) < 1e-12) return NaN;
            return Math.tan(toRad(arg));
          }
          case 'asin': return fromRad(Math.asin(arg));
          case 'acos': return fromRad(Math.acos(arg));
          case 'atan': return fromRad(Math.atan(arg));
          case 'sinh': return Math.sinh(arg);
          case 'cosh': return Math.cosh(arg);
          case 'tanh': return Math.tanh(arg);
          case 'asinh': return Math.asinh(arg);
          case 'acosh': return Math.acosh(arg);
          case 'atanh': return Math.atanh(arg);
          case 'log': return arg <= 0 ? NaN : Math.log10(arg);
          case 'ln': return arg <= 0 ? NaN : Math.log(arg);
          case 'log2': return arg <= 0 ? NaN : Math.log2(arg);
          case 'sqrt': return arg < 0 ? NaN : Math.sqrt(arg);
          case 'cbrt': return Math.cbrt(arg);
          case 'yroot': return arg2 === null || arg === 0 ? NaN : Math.pow(arg2, 1 / arg);
          case 'exp': return Math.exp(arg);
          case 'abs': return Math.abs(arg);
          case 'fact': return factorial(arg);
          default: throw new Error(`Unknown fn ${tok.value}`);
        }
      }
      throw new Error(`Unexpected identifier ${tok.value}`);
    }
    if (tok.type === 'OP' && tok.value === '(') {
      consume();
      const val = parseExpr();
      if (peek()?.value === ')') consume();
      return val;
    }
    throw new Error('Syntax error');
  };

  const result = parseExpr();
  if (pos !== tokens.length) throw new Error('Trailing tokens');
  return result;
}

export const ScientificCalculator: React.FC<ScientificCalculatorProps> = ({ open, onClose }) => {
  const [expr, setExpr] = useState('');
  const [display, setDisplay] = useState('0');
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [memory, setMemory] = useState(0);
  const [hasMemory, setHasMemory] = useState(false);
  const [isInverse, setIsInverse] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [freshResult, setFreshResult] = useState(false);

  const [pos, setPos] = useState({ x: 80, y: 90 });
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!open) return null;

  const onHeaderPointerDown = (e: React.PointerEvent) => {
    if (isMobile) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
  };

  const onHeaderPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextX = Math.max(0, Math.min(window.innerWidth - 360, dragRef.current.origX + dx));
    const nextY = Math.max(0, Math.min(window.innerHeight - 60, dragRef.current.origY + dy));
    setPos({ x: nextX, y: nextY });
  };

  const onHeaderPointerUp = () => {
    dragRef.current = null;
  };

  const currentNumber = (): number => {
    const val = Number(display);
    return Number.isFinite(val) ? val : 0;
  };

  const appendDigit = (d: string) => {
    if (freshResult || display === 'Error' || display === 'Infinity' || display === '-Infinity') {
      setDisplay(d === '.' ? '0.' : d);
      setFreshResult(false);
      return;
    }
    if (d === '.' && display.includes('.')) return;
    setDisplay(display === '0' && d !== '.' ? d : display + d);
  };

  const appendOp = (op: string) => {
    if (display === 'Error') return;
    const base = freshResult ? display : expr ? `${expr}${display}` : display;
    setFreshResult(false);
    if (!freshResult && expr.endsWith('(') && display === '0' && op !== '-') return;
    setExpr(`${base}${op}`);
    setDisplay('0');
  };

  const applyUnary = (fn: (x: number) => number, label: string) => {
    const x = currentNumber();
    const res = fn(x);
    setExpr(`${label}(${display})`);
    setDisplay(formatCalcResult(res));
    setFreshResult(true);
  };

  const toRad = (x: number) => (angleMode === 'DEG' ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (angleMode === 'DEG' ? (x * 180) / Math.PI : x);

  const handleEquals = () => {
    if (freshResult) {
      setExpr('');
      return;
    }
    const full = `${expr}${display}`;
    if (!full.trim()) return;
    try {
      // Auto-balance open parentheses
      const openCount = (full.match(/\(/g) || []).length;
      const closeCount = (full.match(/\)/g) || []).length;
      const balanced = full + ')'.repeat(Math.max(0, openCount - closeCount));
      const val = evaluateExpression(balanced, angleMode);
      setDisplay(formatCalcResult(val));
      setExpr('');
      setFreshResult(true);
    } catch {
      setDisplay('Error');
      setExpr('');
      setFreshResult(true);
    }
  };

  const handleClear = () => {
    setExpr('');
    setDisplay('0');
    setFreshResult(false);
  };

  const handleBackspace = () => {
    if (freshResult || display === 'Error') {
      setDisplay('0');
      setFreshResult(false);
      return;
    }
    setDisplay(display.length <= 1 || (display.length === 2 && display.startsWith('-')) ? '0' : display.slice(0, -1));
  };

  const handleNegate = () => {
    if (display === '0' || display === 'Error') return;
    setDisplay(display.startsWith('-') ? display.slice(1) : `-${display}`);
  };

  const handleOpenParen = () => {
    setExpr((prev) => (freshResult ? '(' : `${prev}(`));
    setDisplay('0');
    setFreshResult(false);
  };

  const handleCloseParen = () => {
    setExpr((prev) => `${prev}${display})`);
    setDisplay('0');
    setFreshResult(false);
  };

  const btnBase =
    'h-10 md:h-8 rounded border text-xs font-medium select-none transition active:scale-[0.97] flex items-center justify-center';
  const btnFn = `${btnBase} bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800`;
  const btnNum = `${btnBase} bg-white hover:bg-sky-50 border-slate-300 text-slate-900 font-semibold`;
  const btnOp = `${btnBase} bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-900 font-semibold`;
  const btnMem = `${btnBase} bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900 font-semibold`;

  const calculatorBody = (
    <div
      style={isMobile ? undefined : { left: `${pos.x}px`, top: `${pos.y}px` }}
      onClick={(e) => e.stopPropagation()}
      className={
        isMobile
          ? 'w-[95vw] max-w-[400px] max-h-[88dvh] overflow-y-auto rounded-t-2xl md:rounded-lg shadow-2xl border border-slate-400 bg-[#eef2f6] select-none pb-[env(safe-area-inset-bottom)]'
          : 'fixed z-50 w-[356px] rounded-lg shadow-2xl border border-slate-400 bg-[#eef2f6] overflow-hidden select-none'
      }
    >
      {/* Draggable header bar (static on mobile) */}
      <div
        onPointerDown={onHeaderPointerDown}
        onPointerMove={onHeaderPointerMove}
        onPointerUp={onHeaderPointerUp}
        className={`flex items-center justify-between px-3 py-2.5 md:py-2 bg-[#1e3a5f] text-white ${
          isMobile ? '' : 'cursor-move'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide">
          {!isMobile && <GripHorizontal className="w-4 h-4 text-sky-300" />}
          <span>GATE Scientific Calculator</span>
        </div>
        <div className="flex items-center gap-1">
          {!isMobile && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setMinimized((m) => !m)}
              className="p-1 rounded hover:bg-white/15"
              title={minimized ? 'Expand' : 'Minimize'}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
            className="p-1.5 md:p-1 rounded hover:bg-red-500/80"
            title="Close calculator"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="p-2.5 space-y-2">
          {/* Display */}
          <div className="rounded border border-slate-400 bg-white px-2.5 py-2 shadow-inner">
            <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono min-h-[14px]">
              <div className="flex items-center gap-2">
                <span className="px-1.5 rounded bg-slate-100 text-slate-700 font-semibold">{angleMode}</span>
                {hasMemory && <span className="px-1.5 rounded bg-amber-100 text-amber-800 font-bold">M</span>}
                {isInverse && <span className="px-1.5 rounded bg-sky-100 text-sky-800 font-bold">INV</span>}
              </div>
              <span className="truncate max-w-[200px]" title={expr}>{expr}</span>
            </div>
            <div className="text-right font-mono tabular-nums text-2xl font-bold text-slate-900 truncate pt-0.5">
              {display}
            </div>
          </div>

          {/* Mode + Memory Row */}
          <div className="grid grid-cols-6 gap-1.5">
            <button
              type="button"
              onClick={() => setAngleMode((m) => (m === 'DEG' ? 'RAD' : 'DEG'))}
              className={`${btnBase} col-span-1 ${angleMode === 'DEG' ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-emerald-600 text-white border-emerald-700'}`}
              title="Toggle Degrees / Radians"
            >
              {angleMode}
            </button>
            <button
              type="button"
              onClick={() => { setMemory(0); setHasMemory(false); }}
              className={btnMem}
            >
              MC
            </button>
            <button
              type="button"
              onClick={() => { setDisplay(formatCalcResult(memory)); setFreshResult(true); }}
              className={btnMem}
            >
              MR
            </button>
            <button
              type="button"
              onClick={() => { setMemory(currentNumber()); setHasMemory(true); setFreshResult(true); }}
              className={btnMem}
            >
              MS
            </button>
            <button
              type="button"
              onClick={() => { setMemory((m) => m + currentNumber()); setHasMemory(true); setFreshResult(true); }}
              className={btnMem}
            >
              M+
            </button>
            <button
              type="button"
              onClick={() => { setMemory((m) => m - currentNumber()); setHasMemory(true); setFreshResult(true); }}
              className={btnMem}
            >
              M−
            </button>
          </div>

          {/* Scientific Functions Grid */}
          <div className="grid grid-cols-6 gap-1.5">
            <button
              type="button"
              onClick={() => setIsInverse((v) => !v)}
              className={`${btnBase} ${isInverse ? 'bg-sky-600 text-white border-sky-700' : 'bg-slate-200 text-slate-800 border-slate-300'}`}
            >
              Inv
            </button>
            <button
              type="button"
              onClick={() =>
                isInverse
                  ? applyUnary((x) => fromRad(Math.asin(x)), 'sin⁻¹')
                  : applyUnary((x) => Math.sin(toRad(x)), 'sin')
              }
              className={btnFn}
            >
              {isInverse ? 'sin⁻¹' : 'sin'}
            </button>
            <button
              type="button"
              onClick={() =>
                isInverse
                  ? applyUnary((x) => fromRad(Math.acos(x)), 'cos⁻¹')
                  : applyUnary((x) => Math.cos(toRad(x)), 'cos')
              }
              className={btnFn}
            >
              {isInverse ? 'cos⁻¹' : 'cos'}
            </button>
            <button
              type="button"
              onClick={() =>
                isInverse
                  ? applyUnary((x) => fromRad(Math.atan(x)), 'tan⁻¹')
                  : applyUnary((x) => {
                      if (angleMode === 'DEG' && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-12) return NaN;
                      return Math.tan(toRad(x));
                    }, 'tan')
              }
              className={btnFn}
            >
              {isInverse ? 'tan⁻¹' : 'tan'}
            </button>
            <button type="button" onClick={handleOpenParen} className={btnFn}>(</button>
            <button type="button" onClick={handleCloseParen} className={btnFn}>)</button>

            <button
              type="button"
              onClick={() =>
                isInverse
                  ? applyUnary((x) => Math.asinh(x), 'sinh⁻¹')
                  : applyUnary((x) => Math.sinh(x), 'sinh')
              }
              className={btnFn}
            >
              {isInverse ? 'sinh⁻¹' : 'sinh'}
            </button>
            <button
              type="button"
              onClick={() =>
                isInverse
                  ? applyUnary((x) => Math.acosh(x), 'cosh⁻¹')
                  : applyUnary((x) => Math.cosh(x), 'cosh')
              }
              className={btnFn}
            >
              {isInverse ? 'cosh⁻¹' : 'cosh'}
            </button>
            <button
              type="button"
              onClick={() =>
                isInverse
                  ? applyUnary((x) => Math.atanh(x), 'tanh⁻¹')
                  : applyUnary((x) => Math.tanh(x), 'tanh')
              }
              className={btnFn}
            >
              {isInverse ? 'tanh⁻¹' : 'tanh'}
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => Math.exp(x), 'eˣ')}
              className={btnFn}
            >
              eˣ
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => (x <= 0 ? NaN : Math.log(x)), 'ln')}
              className={btnFn}
            >
              ln
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => (x <= 0 ? NaN : Math.log10(x)), 'log')}
              className={btnFn}
            >
              log
            </button>

            <button
              type="button"
              onClick={() => applyUnary((x) => x * x, 'sqr')}
              className={btnFn}
            >
              x²
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => x * x * x, 'cube')}
              className={btnFn}
            >
              x³
            </button>
            <button
              type="button"
              onClick={() => appendOp('^')}
              className={btnFn}
            >
              xʸ
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => (x < 0 ? NaN : Math.sqrt(x)), '√')}
              className={btnFn}
            >
              √x
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => Math.cbrt(x), '∛')}
              className={btnFn}
            >
              ∛x
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => factorial(x), 'fact')}
              className={btnFn}
            >
              n!
            </button>

            <button
              type="button"
              onClick={() => { setDisplay(formatCalcResult(Math.PI)); setFreshResult(true); }}
              className={btnFn}
            >
              π
            </button>
            <button
              type="button"
              onClick={() => { setDisplay(formatCalcResult(Math.E)); setFreshResult(true); }}
              className={btnFn}
            >
              e
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => Math.pow(10, x), '10ˣ')}
              className={btnFn}
            >
              10ˣ
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => (x === 0 ? NaN : 1 / x), '1/')}
              className={btnFn}
            >
              1/x
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => Math.abs(x), 'abs')}
              className={btnFn}
            >
              |x|
            </button>
            <button
              type="button"
              onClick={() => applyUnary((x) => (x <= 0 ? NaN : Math.log2(x)), 'log₂')}
              className={btnFn}
            >
              log₂
            </button>
          </div>

          {/* Numeric Pad & Basic Ops */}
          <div className="grid grid-cols-5 gap-1.5">
            <button type="button" onClick={() => appendDigit('7')} className={btnNum}>7</button>
            <button type="button" onClick={() => appendDigit('8')} className={btnNum}>8</button>
            <button type="button" onClick={() => appendDigit('9')} className={btnNum}>9</button>
            <button type="button" onClick={handleBackspace} className={`${btnBase} bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-800 font-semibold`}>←</button>
            <button type="button" onClick={handleClear} className={`${btnBase} bg-rose-600 hover:bg-rose-700 border-rose-700 text-white font-bold`}>C</button>

            <button type="button" onClick={() => appendDigit('4')} className={btnNum}>4</button>
            <button type="button" onClick={() => appendDigit('5')} className={btnNum}>5</button>
            <button type="button" onClick={() => appendDigit('6')} className={btnNum}>6</button>
            <button type="button" onClick={() => appendOp('/')} className={btnOp}>÷</button>
            <button type="button" onClick={() => appendOp('*')} className={btnOp}>×</button>

            <button type="button" onClick={() => appendDigit('1')} className={btnNum}>1</button>
            <button type="button" onClick={() => appendDigit('2')} className={btnNum}>2</button>
            <button type="button" onClick={() => appendDigit('3')} className={btnNum}>3</button>
            <button type="button" onClick={() => appendOp('-')} className={btnOp}>−</button>
            <button type="button" onClick={() => appendOp('+')} className={btnOp}>+</button>

            <button type="button" onClick={() => appendDigit('0')} className={btnNum}>0</button>
            <button type="button" onClick={() => appendDigit('.')} className={btnNum}>.</button>
            <button type="button" onClick={handleNegate} className={btnFn}>±</button>
            <button
              type="button"
              onClick={handleEquals}
              className={`${btnBase} col-span-2 bg-emerald-600 hover:bg-emerald-700 border-emerald-700 text-white font-bold text-sm`}
            >
              =
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end justify-center p-2"
        onClick={onClose}
      >
        {calculatorBody}
      </div>
    );
  }

  return calculatorBody;
};
