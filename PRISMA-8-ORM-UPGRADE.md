# Moving RecallDose to the Prisma 8 ORM (8.0.1) — what it takes

Written 31 Dec 2026 while proving the lecture-to-note feature on branch
`finish/lecture-note`. That branch needs two new models (`LectureNote`,
`LectureAudio`). They are declared in `src/prisma/contract.prisma` but are absent
from the committed `contract.json`, so the API does not type-check. Regenerating
the contract is what forces this upgrade, because the generator refuses to run
against the project's current versions.

## Why the current tree cannot generate a contract

`prisma contract emit` answers:

```
[CLI.SECOND_PACKAGE_COPY] prisma contract emit cannot run here:
the project uses @prisma/orm-toolchain 8.0.0-rc.14, and this prisma uses 8.0.1
```

The lockfile pins `@prisma/orm-*` at `8.0.0-rc.14` at the root and `8.0.1` nested
under the `prisma` CLI: two copies, and a command may only use the project's own
copy. `8.0.0-rc.14` is no longer published (the registry only carries `rc.9-dev.*`
and `8.0.x`), so the CLI cannot be brought back to the old copy either.

## What works (verified on 31 Dec 2026)

Pin every Prisma package to one version and regenerate the lock:

```json
"dependencies":    { "@prisma/orm-postgres": "8.0.1", "@prisma/orm-framework": "8.0.1", "@prisma/orm-toolchain": "8.0.1" },
"devDependencies": { "prisma": "8.0.1" },
"overrides":       { "@prisma/orm-postgres": "8.0.1", "@prisma/orm-framework": "8.0.1", "@prisma/orm-toolchain": "8.0.1", "prisma": "8.0.1" }
```

Then delete `package-lock.json` and run `npm install --package-lock-only`. Without
deleting the lock the old rc.14 tree wins and npm fails with ERESOLVE. The fresh
resolve also floats a few unrelated packages: react/react-dom 19.3.0 to 19.3.1,
express 5.2.1 to 5.3.0, lucide-react 1.52.0 to 1.98.0. vite, typescript,
pdfjs-dist, @napi-rs/canvas, tesseract.js, react-router-dom and multer stay put.

## Schema migrations the generator requires

1. `@default(uuid())` is no longer a valid default (40 fields): write `@onCreate(uuid())`.
2. The `temporal.updatedAt()` field preset was removed in Prisma 8 (24 fields):
   write `DateTime(as: temporal) @onCreate(now()) @onUpdate(now())`. The
   `as: temporal` part matters: without it those columns type as `Date` and the
   existing code that passes `Temporal.Instant` (e.g. `server/security/throttle.ts`)
   stops compiling.
3. Add a capabilities block at the top of the schema:
   `capabilities { +postgres18 +postgresDriver }`. `+postgres18` is correct for
   this database: Neon answers `PostgreSQL 18.7`.

With those, `prisma contract emit` succeeds and the generated contract carries
`LectureNote` and `LectureAudio`.

## What still breaks: 18 call sites in existing code

`.where(...).update()` and `.where(...).delete()` on a filtered collection are no
longer exposed by the 8.0.1 client (TS2339/TS2769). Files and lines:

- `server/study-tools/routes.ts`: 102, 195, 460, 696, 716, 879, 975, 1051, 1058, 1076, 1113
- `server/weakspots/service.ts`: 96, 118, 130
- `server/security/throttle.ts`: 206, 221
- `server/study-tools/file-store.ts`: 61
- `server/study-tools/teacher.ts`: 108

These are login throttling, study tools, weakness analysis and the file store —
production data paths. Nothing in `server/lecture-notes/` errors.

The client half is unaffected: `tsc -b` and `vite build` pass on the bumped tree
and nothing in `src/` imports `@prisma`.

## Next step for whoever does the upgrade

Establish the 8.0.1 replacement for the filtered `.update()` / `.delete()` shapes
(the client exposes `sql`, `raw` and `orm` lanes) and convert the 18 sites, then
prove login throttling, study tools and the file store still work before shipping.
Until then the lecture-to-note feature writes its two tables with raw SQL and the
project stays on its current ORM.
