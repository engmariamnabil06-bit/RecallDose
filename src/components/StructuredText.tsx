import "./structured-text.css";

/**
 * Flashcards and notes sometimes arrive as one long string with a whole set of
 * numbered questions inside it, and printing that in one paragraph makes it
 * unreadable. This turns such a string back into blocks: one per question, the
 * number kept, each option on its own line. Anything without that shape is
 * printed as ordinary text.
 */
export type QuestionBlock = { number: string; stem: string; options: string[] };

export function parseQuestionBlob(text: string): QuestionBlock[] | null {
  const value = text.replace(/\r/g, "").replace(/\u00a0/g, " ");
  const chunks = value
    .split(/(?=(?:^|\s)\d{1,2}[.)]\s)/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  const numbered = chunks.filter((chunk) => /^\d{1,2}[.)]\s/.test(chunk));
  if (numbered.length < 2) return null;
  return numbered.map((chunk) => {
    const head = chunk.match(/^(\d{1,2})[.)]\s+([\s\S]*)$/);
    const body = head ? head[2] : chunk;
    const pieces = body
      .split(/(?=(?:^|\s)[A-D][)]\s)/)
      .map((piece) => piece.trim())
      .filter(Boolean);
    const stem = (pieces[0] ?? body).replace(/\s+/g, " ").trim();
    const options = pieces.slice(1).map((option) => option.replace(/^[A-D][)]\s*/, "").replace(/\s+/g, " ").trim());
    return { number: head ? head[1] : "", stem, options };
  });
}

export default function StructuredText({ text }: { text: string }) {
  const blocks = parseQuestionBlob(text);
  if (!blocks) return <>{text}</>;
  return (
    <ol className="qt-list">
      {blocks.map((block, index) => (
        <li className="qt-item" key={`${block.number}-${index}`}>
          <p className="qt-stem"><span className="qt-number">{block.number || index + 1}.</span> {block.stem}</p>
          {block.options.length > 0 && (
            <ul className="qt-options">
              {block.options.map((option, optionIndex) => (
                <li key={optionIndex}><span className="qt-letter">{String.fromCharCode(65 + optionIndex)})</span> {option}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
