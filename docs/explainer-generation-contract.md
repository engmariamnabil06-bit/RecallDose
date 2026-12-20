# Interactive lesson generation contract

Status: draft for handoff. Nothing here is deployed. Written 2026-12-21.

The lesson player renders a lesson as: a board that shows the teaching visually, a source pane
beside it, a timeline with one or more prediction gates, and follow-up blocks (outline, summary,
quiz, flashcards, concept map). This contract says what the generator may produce on its own and
what must come from a reviewed asset or a human.

## 1. Inputs

- `lecture`: the source document (PDF text, or OCR text for scans). Required.
- `spans`: the lecture passages the lesson is allowed to teach from, each with page and character
  offsets so every claim can be traced back.
- `assets`: a registry of reviewed media (see 4). May be empty.
- `locale`: `ar` for now, with Latin technical terms kept in Latin.

## 2. Outputs

One lesson record:

```
{
  id, lectureId, locale,
  title, factLine,
  beats: [{ startMs, endMs, line, caption, board: {kind, assetId?, ...}, sourceSpan }],
  gates: [{ atMs, question, options: [{text, correct}], feedback: {right, wrong}, resumeAfterMs }],
  blocks: { outline[], summary[], quiz[], flashcards[], conceptMap },
  credits: [{ assetId, author, licence, sourceUrl, licenceUrl, modified }]
}
```

Every `beat` carries a `sourceSpan`. A beat without a resolvable span is not emitted.

## 3. Grounding rules

1. Narration and captions may state only what the cited span says. If the span does not say it,
   the beat does not exist.
2. Numbers, doses, thresholds and drug names are copied from the span, never paraphrased.
3. If the lecture does not contain the physiology a beat needs (for example a pharmacology
   lecture that never describes the cardiac cycle), the generator may not borrow it silently.
   It must either omit the beat or attach a separately cited external span, shown as external in
   the source pane with its own licence and link.
4. One prediction gate minimum per lesson, placed at the moment the board shows the event the
   question is about. The gate pauses the player; it is a player state, not a video cut.
5. Wrong answers get the reason, not just a mark.

## 4. Motion rules

Motion is a teaching primitive, not decoration.

- A beat gets motion only when (a) its span names a movement, a sequence, or a change of state,
  and (b) an asset in the registry shows that movement and is marked reviewed for it.
- Reviewed registry entries carry: `assetId`, `what_it_shows`, `author`, `licence` (exact version,
  e.g. CC BY-SA 4.0), `sourceUrl`, `licenceUrl`, `modified` (true when frames, speed or crop were
  changed), `review` (who checked it, against what).
- Allowed primitives for the current sample: contraction and relaxation of the heart, and the
  resulting change of chamber shape. Playback rate may be varied to teach rate, but the shape
  itself is never edited.
- Not allowed without a new reviewed asset: drawing blood paths, arrows or part labels on
  anatomy; any organ shape the generator synthesises itself; "generic animation" as a stand-in
  for a movement the span describes.
- If (a) or (b) fails, the beat is static: the board holds a still frame and the caption carries
  the teaching. The generator must not substitute a different animation.
- Licence duties: exact licence version, source and licence links in the lesson footer; a modified
  asset is published under the same licence and marked as modified.

## 5. Checks before publish

1. Span check: every beat resolves to a span in the lecture text; every gate answer is supported
   by the span its gate sits in.
2. Asset check: every asset has licence, source URL, licence URL and review status recorded; a
   missing licence blocks the lesson.
3. Accuracy review: anatomy or mechanism claims are only made where the registry entry was
   reviewed for exactly that claim.
4. Timing: gate placed on the frame showing the event; resume after feedback; total under the
   lesson budget; no gate before the first teaching beat.
5. Interaction: play, self-pause at the gate, both a correct and a wrong answer, resume, replay
   reset, outline seek. Verified by clicking the published link, not only by rendering.
6. Layout: desktop split (source beside board) and phone stacked, both inspected at 390 and 900.
7. Access: lessons are private unless the owner asks otherwise; no lecture PDF or page image is
   committed to the repo.

## 6. Generated vs reviewed

Generated: beat selection from spans, narration text, captions, gate question and options,
feedback wording, summary, quiz, flashcards, concept map, timing plan, layout.

Reviewed or supplied: the lecture itself, every motion asset and its licence, any claim the
generator cannot ground in a span, and the final accuracy sign-off.

## 7. Failure behaviour

If a check fails, publish nothing and report which beat, span or asset failed. Degrading a beat
to static with its caption is the only automatic fallback.
