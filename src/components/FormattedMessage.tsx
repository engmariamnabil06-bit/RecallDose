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
  const token = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`|\$\$[^$\n]+\$\$|\$[^$\n]+\$|https?:\/\/[^\s<]+)/g;
  const parts: InlinePart[] = [];
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = token.exec(value))) {
    if (match.index > start) parts.push({ key: `p-${start}`, content: value.slice(start, match.index), kind: "plain" });
    const raw = match[0];
    if (raw.startsWith("**") || raw.startsWith("__")) parts.push({ key: `b-${match.index}`, content: raw.slice(2, -2), kind: "strong" });
    else if (raw.startsWith("*") || raw.startsWith("_")) parts.push({ key: `e-${match.index}`, content: raw.slice(1, -1), kind: "em" });
    else if (raw.startsWith("`")) parts.push({ key: `c-${match.index}`, content: raw.slice(1, -1), kind: "code" });
    else if (raw.startsWith("$$")) parts.push({ key: `m-${match.index}`, content: raw.slice(2, -2), kind: "math" });
    else if (raw.startsWith("$")) {
      // A price is not a formula: only treat it as math when it contains LaTeX or a script.
      const body = raw.slice(1, -1);
      parts.push(/[\\^_]/.test(body)
        ? { key: `m-${match.index}`, content: body, kind: "math" }
        : { key: `p-${match.index}`, content: body, kind: "plain" });
    }
    else parts.push({ key: `l-${match.index}`, content: raw, kind: "link" });
    start = token.lastIndex;
  }
  if (start < value.length) parts.push({ key: `p-${start}`, content: value.slice(start), kind: "plain" });
  return parts;
}

const MATH_SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ",
  eta: "η", theta: "θ", Theta: "Θ", kappa: "κ", lambda: "λ", Lambda: "Λ", mu: "μ", nu: "ν", xi: "ξ",
  pi: "π", Pi: "Π", rho: "ρ", sigma: "σ", Sigma: "Σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ",
  Phi: "Φ", chi: "χ", psi: "ψ", Psi: "Ψ", omega: "ω", Omega: "Ω",
  times: "×", div: "÷", cdot: "·", pm: "±", mp: "∓", ast: "∗", star: "⋆", circ: "°", degree: "°",
  approx: "≈", sim: "~", simeq: "≃", cong: "≅", equiv: "≡", neq: "≠", ne: "≠", leq: "≤", le: "≤",
  geq: "≥", ge: "≥", ll: "≪", gg: "≫", propto: "∝", infty: "∞", partial: "∂", nabla: "∇",
  sum: "Σ", prod: "∏", int: "∫", oint: "∮", sqrt: "√",
  rightarrow: "→", to: "→", leftarrow: "←", gets: "←", leftrightarrow: "↔", Rightarrow: "⇒",
  Leftarrow: "⇐", Leftrightarrow: "⇔", uparrow: "↑", downarrow: "↓", mapsto: "↦",
  in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", supset: "⊃", supseteq: "⊇", cup: "∪", cap: "∩",
  emptyset: "∅", varnothing: "∅", forall: "∀", exists: "∃", neg: "¬", land: "∧", lor: "∨",
  perp: "⊥", angle: "∠", triangle: "△", bullet: "•", prime: "′", ldots: "…", dots: "…", cdots: "⋯",
  quad: " ", qquad: "  ", colon: ":", vert: "|", Vert: "‖", lvert: "|", rvert: "|", langle: "⟨", rangle: "⟩",
  percent: "%", degree_sign: "°",
};

const SPACING_COMMANDS = new Set([",", ";", ":", "!", " ", "\\"]);
const ESCAPED_CHARACTERS = new Set(["%", "$", "&", "#", "_", "{", "}", "^", "~"]);
const PASSTHROUGH_WRAPPERS = new Set(["text", "textrm", "textbf", "textit", "mathrm", "mathbf", "mathit", "mathsf", "mathtt", "operatorname", "boxed", "overline", "underline", "hat", "bar", "vec", "widehat", "widetilde", "ce", "unit"]);
const FRACTION_COMMANDS = new Set(["frac", "dfrac", "tfrac", "cfrac"]);

/** Reads a balanced {group} starting at or after index, and returns its inside plus the next index. */
function readGroup(value: string, from: number): { content: string; next: number } {
  let index = from;
  while (index < value.length && /\s/.test(value[index])) index += 1;
  if (value[index] !== "{") {
    // A command used without braces, like \frac12: take one character.
    if (index < value.length) return { content: value[index], next: index + 1 };
    return { content: "", next: index };
  }
  let depth = 0;
  let start = index + 1;
  for (let cursor = index; cursor < value.length; cursor += 1) {
    if (value[cursor] === "{") depth += 1;
    else if (value[cursor] === "}") {
      depth -= 1;
      if (depth === 0) return { content: value.slice(start, cursor), next: cursor + 1 };
    }
  }
  return { content: value.slice(start), next: value.length };
}

/**
 * Turns a LaTeX expression into readable text. Nothing LaTeX-shaped is allowed
 * to reach the screen: unknown commands lose their backslash, grouping braces are
 * dropped, and the pieces that mean something in medicine become real symbols.
 */
function latexToText(value: string): string {
  let out = "";
  let index = 0;
  while (index < value.length) {
    const character = value[index];
    if (character === "\\") {
      const letters = /^[A-Za-z]+/.exec(value.slice(index + 1));
      if (letters) {
        const command = letters[0];
        index += 1 + command.length;
        if (FRACTION_COMMANDS.has(command)) {
          const numerator = readGroup(value, index);
          const denominator = readGroup(value, numerator.next);
          index = denominator.next;
          const top = latexToText(numerator.content);
          const bottom = latexToText(denominator.content);
          out += bottom.length > 1 ? `(${top})/(${bottom})` : `${top}/${bottom}`;
          continue;
        }
        if (command === "sqrt") {
          let degree = "";
          let cursor = index;
          while (cursor < value.length && /\s/.test(value[cursor])) cursor += 1;
          if (value[cursor] === "[") {
            const close = value.indexOf("]", cursor);
            if (close !== -1) { degree = value.slice(cursor + 1, close); cursor = close + 1; }
          }
          const group = readGroup(value, cursor);
          index = group.next;
          const inside = latexToText(group.content);
          out += (degree ? `${latexToText(degree)}√` : "√") + (inside.length > 1 ? `(${inside})` : inside);
          continue;
        }
        if (command === "begin" || command === "end") {
          const group = readGroup(value, index);
          index = group.next;
          out += command === "begin" ? "\n" : "\n";
          continue;
        }
        if (PASSTHROUGH_WRAPPERS.has(command)) {
          const group = readGroup(value, index);
          index = group.next;
          out += latexToText(group.content);
          continue;
        }
        if (MATH_SYMBOLS[command]) { out += MATH_SYMBOLS[command]; continue; }
        if (SPACING_COMMANDS.has(command)) { out += " "; continue; }
        // Unknown command: keep the word, never the backslash.
        out += command;
        continue;
      }
      const escaped = value[index + 1] ?? "";
      if (ESCAPED_CHARACTERS.has(escaped)) { out += escaped; index += 2; continue; }
      if (escaped === "\\") { out += "\n"; index += 2; continue; }
      if (SPACING_COMMANDS.has(escaped)) { out += " "; index += 2; continue; }
      if (escaped === "(" || escaped === ")" || escaped === "[" || escaped === "]") { index += 2; continue; }
      index += 1;
      continue;
    }
    if (character === "{" || character === "}") { index += 1; continue; }
    if (character === "&") { out += " "; index += 1; continue; }
    if (character === "~") { out += " "; index += 1; continue; }
    out += character;
    index += 1;
  }
  return out;
}

function mathText(expression: string): ReactNode[] {
  const cleaned = latexToText(expression).replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  const scriptToken = /(\^\{[^{}]*\}|\^[\p{L}\p{N}.+-]+|_\{[^{}]*\}|_[\p{L}\p{N}.+-]+)/gu;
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

/** Last line of defence for plain text: no leftover LaTeX, no stray markdown marks. */
function stripResidue(value: string): string {
  const decoded = /\\[A-Za-z]/.test(value) ? latexToText(value) : value;
  return decoded
    .replace(/\\([A-Za-z]+)/g, "$1")
    .replace(/\\(.)/g, "$1")
    .replace(/\*\*|__|~~/g, "")
    .replace(/\$(?=\s|$)/g, "")
    .replace(/[{}]/g, "");
}

function renderInline(value: string): ReactNode[] {
  return inlineParts(value).map((part) => {
    switch (part.kind) {
      case "strong": return <strong key={part.key}>{part.content}</strong>;
      case "em": return <em key={part.key}>{part.content}</em>;
      case "code": return <code key={part.key}>{part.content}</code>;
      case "math": return <span className="fm-math" key={part.key}>{mathText(part.content)}</span>;
      case "link": return <a key={part.key} href={part.content} target="_blank" rel="noreferrer noopener">{part.content}</a>;
      default: return /\\[A-Za-z]|\^|_\{/.test(part.content)
        ? <Fragment key={part.key}>{mathText(part.content)}</Fragment>
        : <Fragment key={part.key}>{stripResidue(part.content)}</Fragment>;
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
  // Keys come from their own counter. Using the loop index here advanced it as a
  // side effect, which silently swallowed the line after every paragraph.
  let blockKey = 0;
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(<p key={`p-${blockKey++}`}>{renderInline(paragraph.join(" "))}</p>);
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
      blocks.push(<div className="fm-math-block" key={`math-${blockKey++}`}>{mathText(expression.join(" "))}</div>);
      index += 1;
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
      flushParagraph(); blocks.push(<hr key={`hr-${blockKey++}`} />); index += 1; continue;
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
