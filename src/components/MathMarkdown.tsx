import React, { useMemo, useState } from 'react';
import katex from 'katex';
import { Check, Copy } from 'lucide-react';

interface MathMarkdownProps {
  content: string;
  className?: string;
  inline?: boolean;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightCode(code: string, lang: string): string {
  const normalized = (lang || '').toLowerCase().trim();
  const lines = code.split('\n');

  const pyKeywords =
    /\b(import|from|as|def|class|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|try|except|finally|with|lambda|yield|pass|break|continue|raise|global|nonlocal|assert|del|print|range|len|sum|min|max|round|float|int|str|list|dict|set|tuple)\b/g;
  const cKeywords =
    /\b(int|float|double|char|void|long|short|unsigned|signed|struct|union|enum|typedef|const|static|extern|return|if|else|for|while|do|switch|case|default|break|continue|sizeof|NULL|printf|scanf|malloc|free|calloc|realloc|main)\b/g;
  const sqlKeywords =
    /\b(SELECT|FROM|WHERE|JOIN|INNER|LEFT|RIGHT|FULL|OUTER|ON|GROUP|BY|ORDER|HAVING|LIMIT|OFFSET|AS|AND|OR|NOT|IN|IS|NULL|EXISTS|DISTINCT|COUNT|SUM|AVG|MIN|MAX|UNION|ALL|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|PRIMARY|KEY|FOREIGN|REFERENCES|CASE|WHEN|THEN|ELSE|END|ASC|DESC|LIKE|BETWEEN)\b/gi;

  return lines
    .map((rawLine) => {
      // Split comments cleanly for python / c / sql
      let codePart = rawLine;
      let commentPart = '';

      if (normalized === 'python' || normalized === 'py') {
        const idx = findCommentStart(rawLine, '#');
        if (idx !== -1) {
          codePart = rawLine.slice(0, idx);
          commentPart = rawLine.slice(idx);
        }
      } else if (normalized === 'sql') {
        const idx = findCommentStart(rawLine, '--');
        if (idx !== -1) {
          codePart = rawLine.slice(0, idx);
          commentPart = rawLine.slice(idx);
        }
      } else if (['c', 'cpp', 'c++', 'js', 'javascript', 'ts', 'typescript', 'java'].includes(normalized)) {
        const idx = findCommentStart(rawLine, '//');
        if (idx !== -1) {
          codePart = rawLine.slice(0, idx);
          commentPart = rawLine.slice(idx);
        }
      }

      // Check C preprocessor directive
      if (['c', 'cpp', 'c++'].includes(normalized) && /^\s*#\w+/.test(codePart)) {
        const escaped = escapeHtml(codePart);
        const escapedCmt = commentPart ? `<span class="tok-cmt">${escapeHtml(commentPart)}</span>` : '';
        return `<span class="tok-pre">${escaped}</span>${escapedCmt}`;
      }

      // Tokenize strings so keywords inside strings are not highlighted
      const segments: Array<{ type: 'code' | 'str'; text: string }> = [];
      const strRegex = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
      let lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = strRegex.exec(codePart)) !== null) {
        if (m.index > lastIndex) {
          segments.push({ type: 'code', text: codePart.slice(lastIndex, m.index) });
        }
        segments.push({ type: 'str', text: m[0] });
        lastIndex = m.index + m[0].length;
      }
      if (lastIndex < codePart.length) {
        segments.push({ type: 'code', text: codePart.slice(lastIndex) });
      }

      const highlighted = segments
        .map((seg) => {
          if (seg.type === 'str') {
            return `<span class="tok-str">${escapeHtml(seg.text)}</span>`;
          }
          let out = escapeHtml(seg.text);
          // Numbers
          out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
          // Function calls
          out = out.replace(/\b([a-zA-Z_]\w*)(?=\s*\()/g, '<span class="tok-fn">$1</span>');
          // Language keywords
          if (normalized === 'python' || normalized === 'py') {
            out = out.replace(pyKeywords, (kw) => `<span class="tok-kw">${kw}</span>`);
          } else if (normalized === 'sql') {
            out = out.replace(sqlKeywords, (kw) => `<span class="tok-kw">${kw}</span>`);
          } else if (['c', 'cpp', 'c++', 'js', 'javascript', 'ts', 'typescript', 'java'].includes(normalized)) {
            out = out.replace(cKeywords, (kw) => `<span class="tok-kw">${kw}</span>`);
          }
          return out;
        })
        .join('');

      const cmtHtml = commentPart ? `<span class="tok-cmt">${escapeHtml(commentPart)}</span>` : '';
      return highlighted + cmtHtml;
    })
    .join('\n');
}

function findCommentStart(line: string, token: string): number {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble && line.startsWith(token, i)) {
      return i;
    }
  }
  return -1;
}

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return `<code class="text-red-600">${escapeHtml(expr)}</code>`;
  }
}

function renderInline(text: string): string {
  // Extract inline math ($...$ and \(...\)) and inline code (`...`) first as placeholders
  const placeholders: string[] = [];
  const push = (html: string) => {
    const idx = placeholders.length;
    placeholders.push(html);
    return `\u0000PH${idx}\u0000`;
  };

  let s = text;

  // Inline code
  s = s.replace(/`([^`]+)`/g, (_m, code) =>
    push(`<code class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[0.88em] border border-slate-200">${escapeHtml(code)}</code>`),
  );

  // Display math accidentally placed inline
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => push(renderLatex(expr, true)));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr) => push(renderLatex(expr, true)));

  // Inline math \(...\)
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_m, expr) => push(renderLatex(expr, false)));

  // Inline math $...$ (avoid matching escaped \$ or empty $$)
  s = s.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_m, expr) => push(renderLatex(expr, false)));

  // Escape remaining raw HTML
  s = escapeHtml(s);

  // Bold, italic, strikethrough
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');
  s = s.replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, '<em>$1</em>');
  s = s.replace(/~~(.+?)~~/g, '<del>$1</del>');

  // Unescape \$
  s = s.replace(/\\\$/g, '$');

  // Restore placeholders
  s = s.replace(/\u0000PH(\d+)\u0000/g, (_m, i) => placeholders[Number(i)] || '');
  return s;
}

type Block =
  | { type: 'code'; lang: string; content: string }
  | { type: 'math'; content: string }
  | { type: 'table'; headers: string[]; alignments: string[]; rows: string[][] }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'heading'; level: number; content: string }
  | { type: 'blockquote'; content: string }
  | { type: 'hr' }
  | { type: 'paragraph'; content: string };

function parseBlocks(markdown: string): Block[] {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_+#-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, content: buf.join('\n') });
      continue;
    }

    // Display math block $$ ... $$
    if (trimmed.startsWith('$$')) {
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        blocks.push({ type: 'math', content: trimmed.slice(2, -2) });
        i++;
        continue;
      }
      const buf: string[] = [trimmed.slice(2)];
      i++;
      while (i < lines.length) {
        const l = lines[i];
        if (l.trim().endsWith('$$')) {
          buf.push(l.trim().slice(0, -2));
          i++;
          break;
        }
        buf.push(l);
        i++;
      }
      blocks.push({ type: 'math', content: buf.join('\n') });
      continue;
    }

    // Display math block \[ ... \]
    if (trimmed.startsWith('\\[')) {
      if (trimmed.endsWith('\\]') && trimmed.length > 4) {
        blocks.push({ type: 'math', content: trimmed.slice(2, -2) });
        i++;
        continue;
      }
      const buf: string[] = [trimmed.slice(2)];
      i++;
      while (i < lines.length) {
        const l = lines[i];
        if (l.trim().endsWith('\\]')) {
          buf.push(l.trim().slice(0, -2));
          i++;
          break;
        }
        buf.push(l);
        i++;
      }
      blocks.push({ type: 'math', content: buf.join('\n') });
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:\-]+\|[\s:\-|]*\|?\s*$/.test(lines[i + 1])
    ) {
      const splitRow = (rowStr: string) => {
        const clean = rowStr.trim().replace(/^\|/, '').replace(/\|$/, '');
        return clean.split('|').map((c) => c.trim());
      };
      const headers = splitRow(line);
      const alignRow = splitRow(lines[i + 1]);
      const alignments = alignRow.map((cell) => {
        if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
        if (cell.endsWith(':')) return 'right';
        return 'left';
      });
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, alignments, rows });
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, content: headingMatch[2] });
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        buf.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', content: buf.join('\n') });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (collect until blank line or block start)
    const para: string[] = [line];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('```') ||
        next.startsWith('$$') ||
        next.startsWith('\\[') ||
        /^#{1,4}\s+/.test(next) ||
        /^[-*+]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        next.startsWith('>') ||
        (next.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:\-]+\|[\s:\-|]*\|?\s*$/.test(lines[i + 1]))
      ) {
        break;
      }
      para.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', content: para.join('\n') });
  }

  return blocks;
}

const CodeBlock: React.FC<{ lang: string; content: string }> = ({ lang, content }) => {
  const [copied, setCopied] = useState(false);
  const highlighted = useMemo(() => highlightCode(content, lang), [content, lang]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-slate-700 bg-[#0f172a] shadow-sm max-w-full">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-800/90 border-b border-slate-700 text-[11px] font-mono text-slate-300">
        <span className="uppercase tracking-wider">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-700 text-slate-300 transition"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-slate-100">
        <code dangerouslySetInnerHTML={{ __html: highlighted }} />
      </pre>
    </div>
  );
};

export const MathMarkdown: React.FC<MathMarkdownProps> = ({ content, className = '', inline = false }) => {
  const inlineHtml = useMemo(() => (inline ? renderInline(content) : ''), [content, inline]);
  const blocks = useMemo(() => (inline ? [] : parseBlocks(content)), [content, inline]);

  if (inline) {
    return (
      <span
        className={`math-content ${className}`}
        dangerouslySetInnerHTML={{ __html: inlineHtml }}
      />
    );
  }

  return (
    <div className={`math-content space-y-2.5 leading-relaxed ${className}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code':
            return <CodeBlock key={idx} lang={block.lang} content={block.content} />;
          case 'math':
            return (
              <div
                key={idx}
                className="overflow-x-auto max-w-full py-1"
                dangerouslySetInnerHTML={{ __html: renderLatex(block.content, true) }}
              />
            );
          case 'table':
            return (
              <div key={idx} className="overflow-x-auto max-w-full">
                <table className="w-auto min-w-[260px]">
                  <thead>
                    <tr>
                      {block.headers.map((h, ci) => (
                        <th
                          key={ci}
                          style={{ textAlign: (block.alignments[ci] as any) || 'left' }}
                          dangerouslySetInnerHTML={{ __html: renderInline(h) }}
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            style={{ textAlign: (block.alignments[ci] as any) || 'left' }}
                            dangerouslySetInnerHTML={{ __html: renderInline(cell) }}
                          />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag
                key={idx}
                className={`${block.ordered ? 'list-decimal' : 'list-disc'} pl-5 space-y-1.5`}
              >
                {block.items.map((item, ii) => (
                  <li key={ii} dangerouslySetInnerHTML={{ __html: renderInline(item) }} />
                ))}
              </ListTag>
            );
          }
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-lg font-bold'
                : block.level === 2
                  ? 'text-base font-bold'
                  : 'text-sm font-semibold';
            return (
              <div
                key={idx}
                className={`${cls} text-slate-900 pt-1`}
                dangerouslySetInnerHTML={{ __html: renderInline(block.content) }}
              />
            );
          }
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-4 border-sky-500 bg-sky-50/70 pl-3.5 py-2 pr-3 text-slate-700 rounded-r"
                dangerouslySetInnerHTML={{ __html: renderInline(block.content).replace(/\n/g, '<br/>') }}
              />
            );
          case 'hr':
            return <hr key={idx} className="border-slate-200 my-3" />;
          case 'paragraph':
          default:
            return (
              <p
                key={idx}
                dangerouslySetInnerHTML={{ __html: renderInline(block.content).replace(/\n/g, '<br/>') }}
              />
            );
        }
      })}
    </div>
  );
};
