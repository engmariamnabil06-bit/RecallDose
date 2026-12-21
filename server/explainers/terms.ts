/**
 * Latin medical terms -> the way an Egyptian doctor says them, in Arabic letters,
 * before the text reaches any voice. Every Arabic TTS we tested reads Latin script
 * as Arabic syllables ("الاس انهيبيترز" for "ACE inhibitors"), which is a large part
 * of why narration sounded machine-made.
 *
 * The word list is config/medical_terms.json: adding a term is one line there, no
 * code change. Longest phrase wins, a leading particle is kept (الـ / لـ / بـ), and
 * text with no Latin terms passes through untouched.
 */
import { readFileSync } from "node:fs";

export type TermMap = { terms: Record<string, string>; numerals?: Record<string, string>; numerals_after?: string[] };

const FILE = new URL("../../config/medical_terms.json", import.meta.url);
let cached: TermMap | null = null;

export function loadTerms(path: URL | string = FILE): TermMap {
    return JSON.parse(readFileSync(path, "utf8")) as TermMap;
}

const PARTICLES: Record<string, string> = { "الـ": "ال", "لـ": "لل", "بـ": "بال" };
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function speakTerms(text: string, mapping?: TermMap): string {
    const m = mapping || (cached ??= loadTerms());
    const terms = m.terms;
    const numerals = m.numerals || {};
    const after = (m.numerals_after || []).map((t) => t.toLowerCase());

    // longest phrase first so "ACE inhibitors" wins over "ACE inhibitor"
    for (const term of Object.keys(terms).sort((a, b) => b.length - a.length)) {
        const arabic = terms[term];
        const pat = new RegExp(`(?:(الـ|لـ|بـ)\\s*)?${escapeRe(term)}(?![A-Za-z])`, "gi");
        text = text.replace(pat, (_m, particle: string | undefined) => (particle ? PARTICLES[particle] + arabic : arabic));
    }

    // roman numerals right after a mapped term: "angiotensin II" -> "أنجيوتنسين تو"
    for (const term of after) {
        const arabic = terms[term] || terms[term.toUpperCase()] || "";
        if (!arabic) continue;
        for (const numeral of Object.keys(numerals).sort((a, b) => b.length - a.length)) {
            text = text.replace(new RegExp(`${escapeRe(arabic)}\\s*${escapeRe(numeral)}(?![A-Za-z])`, "g"), `${arabic} ${numerals[numeral]}`);
        }
    }
    return text;
}

/** Latin words in the text that the table does not cover, so the table can grow from real lectures. */
export function unmappedTerms(text: string, mapping?: TermMap): string[] {
    const m = mapping || (cached ??= loadTerms());
    const covered = new Set(Object.keys(m.terms).map((t) => t.toLowerCase()));
    const words = text.match(/[A-Za-z][A-Za-z0-9-]{2,}/g) || [];
    const out = new Set<string>();
    for (const w of words) {
        const low = w.toLowerCase();
        if (!covered.has(low) && ![...covered].some((t) => t.includes(low) || low.includes(t))) out.add(w);
    }
    return [...out];
}
