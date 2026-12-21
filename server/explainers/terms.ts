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

export type TermMap = { terms: Record<string, string>; display?: Record<string, string>; numerals?: Record<string, string>; numerals_after?: string[] };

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

/**
 * On-screen form of a mixed Arabic/Latin line.
 *
 * Applied to every string the board writes, never to one string by hand:
 *  - "ال" is never put in front of a Latin word; the article is dropped;
 *  - each Latin run, with the punctuation that follows it, is wrapped in a Unicode
 *    isolate (LRI ... PDI), so a full stop cannot jump to the front of an Arabic line
 *    and a numeral stays on the side of the word it counts.
 *
 * The term table is not used here: its values are phonetic spellings for the voice
 * ("إيه آر بيز"), not names a student should read on screen.
 */
const LRI = "\u2066", PDI = "\u2069";

export function displayTerms(text: string, mapping?: TermMap): string {
    const m = mapping || (cached ??= loadTerms());
    let out = text;
    // long names a student never says in full: the screen takes the short form, the voice keeps the long one
    for (const long of Object.keys(m.display || {}).sort((a, b) => b.length - a.length)) {
        const short = (m.display || {})[long];
        out = out.replace(new RegExp(`(?:الـ?\\s*)?${escapeRe(long)}(?![A-Za-z])`, "gi"), short);
    }
    // article glued to a Latin word, with or without tatweel and space
    out = out.replace(/الـ?\s*(?=[A-Za-z])/g, "");
    // a one-letter Arabic preposition does not glue straight onto a Latin word
    out = out.replace(/(?<![\u0621-\u064A])([بل])\s*(?=[A-Za-z])/g, "$1\u0640 ");
    // isolate every Latin run together with its own trailing punctuation
    out = out.replace(/([A-Za-z][A-Za-z0-9%+\-/]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*)([.,;:!?]?)/g, (_m, run: string, punct: string) => {
        // a short term never breaks across two lines (NBSP); a long one may wrap between its
        // words - each line then still reads in order - because forcing it whole overflows the board
        const words = run.split(/\s+/);
        const kept = words.length <= 3 && run.length <= 26 ? words.join("\u00A0") : words.join(" ");
        return `${LRI}${kept}${punct}${PDI}`;
    });
    return out.replace(/[ \t]{2,}/g, " ").trim();
}
