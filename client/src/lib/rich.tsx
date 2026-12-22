import type { ReactNode } from 'react';

/**
 * Mini-markdown written by RichTextarea, rendered as React nodes (auto-escaped):
 *   **bold**            → <strong>
 *   *italic*            → <em>
 *   [text](https://…)   → <a target="_blank">
 *   {{#RRGGBB|text}}    → <span style="color:#RRGGBB">
 * Unknown markup is shown as-is (plain text stays safe).
 */
const TOKEN_RE =
  /(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)|(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(\{\{(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\|([^{}]+)\}\})/g;

export function renderRich(text: string | null | undefined): ReactNode[] {
  if (!text) return [];
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={key++}>{m[2]}</strong>);
    else if (m[3]) out.push(<em key={key++}>{m[4]}</em>);
    else if (m[5])
      out.push(
        <a key={key++} href={m[7]} target="_blank" rel="noreferrer noopener" className="rich-link">
          {m[6]}
        </a>,
      );
    else if (m[8]) out.push(<span key={key++} style={{ color: m[9] }}>{m[10]}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
