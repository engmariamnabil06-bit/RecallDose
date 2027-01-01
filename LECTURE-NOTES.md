# Lecture → note (and map, PDF, practical)

What a student gets: they upload a recording (or a direct link), and the platform returns
the lecture as a map, a full note, a printable PDF and a practical exam. The map is the free
layer; the note, its terms and questions are the paid layer.

## Before deploying this branch

1. **Generate the client contract.** The two new models (`LectureNote`, `LectureAudio`) are in
   `src/prisma/contract.prisma`, but `src/prisma/contract.json` and `contract.d.ts` are
   generated and committed. Run the repo's usual generation step, then commit both files.
   Without it `db.orm.public.LectureNote` does not exist and the build fails.
2. **Create the tables.** `migrations/lecture-notes.sql` is the DDL. Run it against the
   database (or let the generated migration run it).
3. **Set the transcriber key.** `GEMINI_API_KEY` (the `gemini-transcribe-1` model). Without it
   the feature answers with an Arabic message instead of pretending.
4. **ffmpeg.** `ffmpeg-static` and `ffprobe-static` are now dependencies and `vercel.json`
   bundles both into the API function (`includeFiles`), so the binary ships with the deployment
   and nothing has to be installed on the host. `server/lecture-notes/ffmpeg.ts` resolves, in
   order: `FFMPEG_PATH`, the bundled static binary, then `ffmpeg` on the PATH. The API function
   is set to 3008 MB of memory because a lecture is a heavy job.

## What it costs

- Transcription: one request per lecture (the file is uploaded once, then transcribed in one
  call), about $0.19 per audio hour on `gemini-transcribe-1`.
- The note, map and practical: about $0.02–0.04 per lecture hour on a Flash-Lite model.
- Pictures: free and local; no model is called.
- Free tier: 300 requests/day on `gemini-transcribe-1`, which is 300 lectures a day because a
  lecture is one request.

## Free and paid

- Free: the lecture map, and any lecture already in the shared transcript cache costs nothing.
- Weekly minutes of *new* audio: 30 for the free plan, 240 Plus, 600 Pro, all overridable by
  `PLAN_*_AUDIO_MINUTES_PER_WEEK`.
- Paid: the full note, key terms, "اختبر نفسك" and the practical exam.

## Sharing rules

A recording is identified by its own audio fingerprint (duration + the decoded first two
minutes). The transcript is stored once per recording and holds no student id, so the second
student in a class gets the same note without spending their weekly minutes.

## Deploy checklist (one push)

1. `npm install` — pulls `ffmpeg-static` and `ffprobe-static` (about 70 MB in the bundle).
2. Prisma generation runs at build time: `build` and `build:api` both start with
   `prisma contract emit`, so `src/prisma/contract.json` is written before `tsc` reads it. Do
   not rely on a committed copy going stale.
3. Apply `migrations/lecture-notes.sql` to the database. **Done on production on 2026-12-29**:
   `LectureNote` and `LectureAudio` exist, with the `userId → User(id)` foreign key and the
   three indexes. The file is `CREATE ... IF NOT EXISTS`, so running it again is harmless.
4. Set `GEMINI_API_KEY` in the Vercel environment (the `gemini-transcribe-1` model is used).
5. Deploy the branch as a preview and open `/lecture-notes`: upload a short recording, then
   confirm the map appears, the note follows, and the PDF button prints.

If step 3 is skipped the page loads and the first upload fails on a missing table.

## Proving it, one command

`scripts/lecture-note-proof.mjs` drives the deployed HTTP surface exactly as the page does:

```
RECALLDOSE_EMAIL=... RECALLDOSE_PASSWORD=... \
node scripts/lecture-note-proof.mjs \
  --base https://<preview-host> \
  --file /path/to/lecture.mp3 \
  --title "Cardiology - the valves" \
  --out /tmp/lecture-note-proof
```

It signs in, uploads, calls `/run` until the job is ready, then prints the note in reading
order with each point's second, the terms, the figures, the gaps and the questions. It writes
`note.json`, `map.json`, `response.json`, the downloaded figures and, for a plan that includes
the full note, `note.html` and `map.html` rendered by the two scripts next to it.

- A refusal (a link that cannot be fetched, a weekly-minutes limit, a missing key) prints the
  Arabic sentence the student would see and exits 2.
- A free-plan account prints the map and says the sections are locked, which is the layer rule
  working, not a failure.
- `--link <url>` does the same through the pasted-link route instead of a file.
- `--every` (seconds between checks, default 8) and `--checks` (default 60) cover a long
  lecture on a host that stops the request early; every call to `/run` picks the job up where
  the last one left it.
