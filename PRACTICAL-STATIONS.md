# Practical stations (OSCE)

A practical exam is not multiple choice, so it is not the question bank. Each
station gives the student one thing to answer, from their own material, in the
shape their faculty's practical takes.

## What a student sees

`/practical` in the app (rail, features menu, `Practical stations`).

1. Pick material (one of their notes, or a lecture section pasted in) and a
   faculty. The faculty defaults to the one on their profile.
2. The stations are written from that material. Each one carries a kind
   (`identify`, `sequence`, `next-step`, `spot`, `prescription`, `calculation`,
   `procedure`, depending on the faculty), a prompt, and the number of steps on
   the marker's checklist.
3. The student answers in words: typed, or spoken with the browser's speech
   recognition. One station at a time.
4. The station is marked out of 10, the checklist is ticked step by step, the
   model answer is shown, and the sentence from the student's own lecture that
   the station rests on is quoted under it. Anything the answer claimed that the
   material does not support is listed as "Not in your material".
5. The set ends with a mark, the checklist steps that were missed, and what to
   practise next.

An image comes from the student's own uploaded PDF figures (the existing
`Figure` pipeline) and is captioned with its page. No figure means no image.
There is no video in a station yet; a station does not pretend to have one.

## The rules it keeps

- **AI writes the stations.** There is no hand-written bank. A new faculty or
  subject with one uploaded lecture produces stations from that lecture.
- **Grounded or dropped.** A station survives only when its quote is found in
  the lecture word for word and the terms a correct answer must contain are the
  lecture's own terms. If nothing survives, the page says the material does not
  hold a practical station rather than inventing one.
- **Marked against the passage.** The model is given the passage, the answer key
  and the checklist, and is told to credit only what the passage supports. The
  deterministic grader (used when no model is available) scores the same terms
  and checklist steps.
- **No hand skills claimed.** Each faculty carries one sentence saying what this
  format cannot mark (the technique itself), and the page shows it.
- **No schema change.** A station, its answer key, its checklist and its passage
  are sealed into an AES-256-GCM token bound to the student (`server/osce/token.ts`),
  so nothing is stored and nothing has to be migrated.

## Code

- `server/osce/faculties.ts` — the shape per faculty, and what it cannot grade.
- `server/osce/stations.ts` — generation from the material, with the grounding guard.
- `server/osce/grade.ts` — model marking and the deterministic checklist grader.
- `server/osce/token.ts` — sealing and reading a station.
- `server/osce/routes.ts` — `/api/practical/{faculties,materials,start,answer,summary}`.
- `src/pages/PracticalStations.tsx`, `src/pages/practical-stations.css` — the page.

Two study surfaces were added for the model chain: `osce-stations` (generation)
and `osce-station` (marking), both defaulting to the Flash-Lite model so a class
fits in the free allowance.

## Verified

- Server module typechecks clean on its own (`tsc --ignoreConfig --strict` over
  `server/osce/*.ts`).
- `npm run test:osce` (scripts/practical-stations.selftest.ts) passes 19/19 with
  the model stubbed: an ungrounded station is dropped, a station of a kind the
  faculty does not use is dropped, a sealed station opens only for its own
  student and a tampered one is rejected, and a right / wrong / empty / Arabic
  answer is marked the way it should be.
- Deployed preview, 1 Jan 2027, real account, real model: a physiotherapy
  practical section that exists nowhere in the app produced four stations; a
  station was answered and marked 10/10 with its checklist ticked step by step,
  the model answer and the sentence from the material; the same flow was run in
  the Arabic interface, and a pharmacy section produced a prescription station
  marked 10/10 with a three-step checklist.
  https://recall-dose-git-probe-osc-61451a-engmariamnabil06-bits-projects.vercel.app/practical
  (that alias was built from a probe branch of the same commit; the feature
  branch is feat/practical-stations)
- Not yet verified: an uploaded lecture with figures (the image path), the spoken
  answer on a phone's own microphone, and the deterministic grader on a
  deployment with no model key.
