/**
 * Plain characters instead of LaTeX in student-facing answers.
 *
 * The tutor sometimes writes "$\beta$-receptors" or "\alpha", and in a paragraph
 * of Arabic that reads as a dollar sign and a stray backslash. A student revising
 * from a phone should never have to decode markup, so the symbols are turned into
 * the characters they stand for before the answer leaves the server. Only known
 * command names are touched: anything unrecognised is left exactly as it came.
 */
const SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", Theta: "Θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ",
  nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", Sigma: "Σ", tau: "τ", upsilon: "υ",
  phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Omega: "Ω",
  times: "×", div: "÷", cdot: "·", pm: "±", mp: "∓", approx: "≈", equiv: "≡", neq: "≠",
  leq: "≤", geq: "≥", propto: "∝", infty: "∞", partial: "∂",
  rightarrow: "→", to: "→", leftarrow: "←", uparrow: "↑", downarrow: "↓", leftrightarrow: "↔",
  Rightarrow: "⇒", degree: "°", circ: "°",
};

const COMMAND = new RegExp(`\\\\(${Object.keys(SYMBOLS).join("|")})(?![A-Za-z])`, "g");

export function plainSymbols(value: string): string {
  if (!value || !value.includes("\\")) return value;
  // A lone command wrapped in math delimiters: "$\beta$", "\( \beta \)".
  const wrapped = /\$\s*(\\[A-Za-z]+(?:_\{?[A-Za-z0-9]+\}?)?)\s*\$|\\\(\s*(\\[A-Za-z]+(?:_\{?[A-Za-z0-9]+\}?)?)\s*\\\)/g;
  const out = value.replace(wrapped, (whole, first, second) => {
    const body = String(first ?? second ?? "");
    const match = /^\\([A-Za-z]+)(?:_\{?([A-Za-z0-9]+)\}?)?$/.exec(body);
    if (!match) return whole;
    const symbol = SYMBOLS[match[1]];
    if (!symbol) return whole;
    return match[2] ? `${symbol}${match[2]}` : symbol;
  });
  // Bare commands anywhere else in running text, with the braces dropped.
  return out
    .replace(COMMAND, (_, name: string) => SYMBOLS[name] ?? name)
    .replace(/\\\(|\\\)/g, "")
    .replace(/([α-ωΑ-Ω])_\{?([A-Za-z0-9]+)\}?/g, "$1$2");
}
