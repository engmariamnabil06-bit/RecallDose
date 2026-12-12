import { Fragment, type ReactNode } from "react";
import "./formatted-message.css";

type InlinePart = { key: string; content: string; kind: "plain" | "strong" | "em" | "code" | "math" | "link" };

function normalizeMarkdown(value: string): string {
  return value
    .replace(/\\([*_`])/g, "$1")
    .replace(/\\\(/g, "$")
    .replace(/\\\)/g, "$")
    .replace(/\\\[/g, () => "$$\n")
    .replace(/\\\]/g, () => "\n$$")
    .replace(/&#x20;|&#32;|&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function inlineParts(value: string): InlinePart[] {
  const token = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`|\$[^$\n]+\$|https?:\/\/[^\s<]+)/g;
  const parts: InlinePart[] = [];
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = token.exec(value))) {
    if (match.index > start) parts.push({ key: `p-${start}`, content: value.slice(start, match.index), kind: "plain" });
    const raw = match[0];
    if (raw.startsWith("**") || raw.startsWith("__")) parts.push({ key: `b-${match.index}`, content: raw.slice(2, -2), kind: "strong" });
    else if (raw.startsWith("*") || raw.startsWith("_")) parts.push({ key: `e-${match.index}`, content: raw.slice(1, -1), kind: "em" });
    else if (raw.startsWith("`")) parts.push({ key: `c-${match.index}`, content: raw.slice(1, -1), kind: "code" });
    else if (raw.startsWith("$") ) parts.push({ key: `m-${match.index}`, content: raw.slice(1, -1), kind: "math" });
    else parts.push({ key: `l-${match.index}`, content: raw, kind: "link" });
    start = token.lastIndex;
  }
  if (start < value.length) parts.push({ key: `p-${start}`, content: value.slice(start), kind: "plain" });
  return parts;
}

function mathText(expression: string): ReactNode[] {
  const cleaned = expression
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, "$1")
    .replace(/\\(?:left|right)/g, "")
    .replace(/\\cdot/g, "·")
    .replace(/\\times/g, "×")
    .replace(/\\rightarrow|\\to/g, "→")
    .replace(/\\Rightarrow/g, "⇒")
    .replace(/\\leftrightarrow/g, "↔")
    .replace(/\\uparrow/g, "↑")
    .replace(/\\downarrow/g, "↓")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\gamma/g, "γ")
    .replace(/\\mu/g, "μ")
    .replace(/\\pi/g, "π")
    .replace(/\\pm/g, "±")
    .replace(/\\approx/g, "≈")
    .replace(/\\neq/g, "≠")
    .replace(/\\leq/g, "≤")
    .replace(/\\geq/g, "≥")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\%/g, "%")
    .trim();
  const scriptToken = /(\^\{[^{}]+\}|\^[^\s_^]+|_\{[^{}]+\}|_[^\s^_]+)/g;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = scriptToken.exec(cleaned))) {
    if (match.index > cursor) nodes.push(cleaned.slice(cursor, match.index));
    const raw = match[0];
    const content = raw[1] === "{" ? raw.slice(2, -1) : raw.slice(1);
    nodes.push(raw[0] === "^" ? <sup key={`sup-${match.index}`}>{content}</sup> : <sub key={`sub-${match.index}`}>{content}</sub>);
    cursor = scriptToken.lastIndex;
  }
  if (cursor < cleaned.length) nodes.push(cleaned.slice(cursor));
  return nodes.length ? nodes : [cleaned];
}

function renderInline(value: string): ReactNode[] {
  return inlineParts(value).map((part) => {
    switch (part.kind) {
      case "strong": return <strong key={part.key}>{part.content}</strong>;
      case "em": return <em key={part.key}>{part.content}</em>;
      case "code": return <code key={part.key}>{part.content}</code>;
      case "math": return <span className="fm-math" key={part.key}>{mathText(part.content)}</span>;
      case "link": return <a key={part.key} href={part.content} target="_blank" rel="noreferrer noopener">{part.content}</a>;
      default: return <Fragment key={part.key}>{part.content}</Fragment>;
    }
  });
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

export default function FormattedMessage({ content }: { content: string }) {
  const lines = normalizeMarkdown(content).split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(<p key={`p-${index++}`}>{renderInline(paragraph.join(" "))}</p>);
    paragraph = [];
  };

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) { flushParagraph(); index += 1; continue; }

    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      flushParagraph();
      const fence = trimmed.slice(0, 3);
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith(fence)) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      blocks.push(<pre key={`code-${index}`}><code>{code.join("\n")}</code></pre>);
      continue;
    }

    if (trimmed.startsWith("$$")) {
      flushParagraph();
      const expression: string[] = [trimmed.slice(2).replace(/\$\$$/, "")];
      if (!trimmed.endsWith("$$") || trimmed.length === 2) {
        index += 1;
        while (index < lines.length && !lines[index].includes("$$")) expression.push(lines[index++]);
        if (index < lines.length) { expression.push(lines[index].split("$$")[0]); index += 1; }
      }
      blocks.push(<div className="fm-math-block" key={`math-${index}`}>{mathText(expression.join(" "))}</div>);
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      const children = renderInline(heading[2]);
      if (level === 1) blocks.push(<h2 key={`h-${index}`}>{children}</h2>);
      else if (level === 2) blocks.push(<h3 key={`h-${index}`}>{children}</h3>);
      else blocks.push(<h4 key={`h-${index}`}>{children}</h4>);
      index += 1;
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      flushParagraph(); blocks.push(<hr key={`hr-${index++}`} />); continue;
    }

    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) quote.push(lines[index++].trim().replace(/^>\s?/, ""));
      blocks.push(<blockquote key={`q-${index}`}>{quote.map((entry, quoteIndex) => <p key={quoteIndex}>{renderInline(entry)}</p>)}</blockquote>);
      continue;
    }

    const isTable = trimmed.includes("|") && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[index + 1]);
    if (isTable) {
      flushParagraph();
      const headers = splitTableRow(lines[index]);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().includes("|")) rows.push(splitTableRow(lines[index++]));
      blocks.push(<div className="fm-table-wrap" key={`table-${index}`}><table><thead><tr>{headers.map((cell, cellIndex) => <th key={cellIndex}>{renderInline(cell)}</th>)}</tr></thead><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] || "")}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }

    const unordered = /^[-*+]\s+(.+)$/.exec(trimmed);
    const ordered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (unordered || ordered) {
      flushParagraph();
      const items: string[] = [];
      const orderedList = Boolean(ordered);
      while (index < lines.length) {
        const current = lines[index].trim();
        const found = orderedList ? /^\d+[.)]\s+(.+)$/.exec(current) : /^[-*+]\s+(.+)$/.exec(current);
        if (!found) break;
        items.push(found[1]); index += 1;
      }
      const children = items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>);
      blocks.push(orderedList ? <ol key={`ol-${index}`}>{children}</ol> : <ul key={`ul-${index}`}>{children}</ul>);
      continue;
    }

    paragraph.push(trimmed);
    index += 1;
  }
  flushParagraph();
  return <div className="formatted-message">{blocks}</div>;
}
