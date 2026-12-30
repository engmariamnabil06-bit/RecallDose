/**
 * Renders a note JSON into the page a student reads.
 *
 * The page is the product, so it is built for the two things a student actually
 * does with a lecture note: read it on a phone between two things, and print it
 * to revise from on paper. Arabic runs right to left with the English term kept
 * inside it, the pictures sit inside the section they belong to, and the
 * recording's own timestamps stay visible so any line can be checked against the
 * lecture in one tap.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const arg = (name, fallback = "") => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1] ?? fallback;
};

const noteFile = arg("note");
const outFile = arg("out");
const framesDir = arg("frames", path.join(path.dirname(noteFile), "frames"));

const note = JSON.parse(await readFile(noteFile, "utf8"));
const mmss = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
// A recording is referenced by its second, a document by its page.
const ref = (value) => (note.unit === "page" ? `صفحة ${value}` : mmss(value));
const esc = (value = "") => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Arabic text reads right to left and English reads left to right, and the same
// note holds both. Deciding per string beats trusting the browser's guess.
const dirOf = (text) => (/[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr');
const alignOf = (text) => (dirOf(text) === 'rtl' ? 'right' : 'left');

const caption = (section, at) => {
  const near = section.points.find((point) => Math.abs(point.at - at) <= 90) ?? section.points[0];
  if (!near) return "شكل من السبورة في اللحظة دي";
  const short = near.text.length > 64 ? near.text.slice(0, 64).trim() + "…" : near.text;
  return `السبورة عند شرح: ${short}`;
};

const sections = note.sections
  .map((section, index) => {
    const points = section.points
      .map(
        (point) => `<li><span class="t">${ref(point.at)}</span><p dir="${dirOf(point.text)}" style="text-align:${alignOf(point.text)}">${esc(point.text)}</p></li>`,
      )
      .join("");
    const terms = section.terms.length
      ? `<div class="terms"><h4>مصطلحات <span>Key terms</span></h4>${section.terms
          .map(
            (term) =>
              `<div class="term"><b>${esc(term.term)}</b><span class="ar">${esc(term.arabic)}</span><span class="en">${esc(term.meaning)}</span></div>`,
          )
          .join("")}</div>`
      : "";
    const figures = section.figures.length
      ? `<div class="figures">${section.figures
          .map(
            (figure) =>
              `<figure><img src="${path.join(framesDir, path.basename(figure.storageKey))}" alt=""><figcaption dir="${dirOf(caption(section, figure.at))}" style="text-align:${alignOf(caption(section, figure.at))}"><span class="t">${ref(figure.at)}</span> ${esc(caption(section, figure.at))}</figcaption></figure>`,
          )
          .join("")}</div>`
      : "";
    return `<section>
  <header><span class="num">${String(index + 1).padStart(2, "0")}</span>
    <div><h2 dir="${dirOf(section.arabicHeading || section.heading)}">${esc(section.arabicHeading || section.heading)}</h2><h3 dir="ltr" style="text-align:left">${esc(section.heading)}</h3></div>
    <span class="t big">${ref(section.at)}</span>
  </header>
  <div dir="${dirOf(section.points.map((point) => point.text).join(" "))}"><ol class="points">${points}</ol></div>
  ${terms}
  ${figures}
</section>`;
  })
  .join("\n");

const gaps = note.gaps.length
  ? `<div class="gaps"><h3 dir="rtl">حاجات مش واضحة في التسجيل</h3><ul>${note.gaps
      .map((gap) => `<li><span class="t" dir="ltr">${ref(gap.from)}–${ref(gap.to)}</span><p dir="${dirOf(gap.reason)}" style="text-align:${alignOf(gap.reason)}">${esc(gap.reason)}</p></li>`)
      .join("")}</ul></div>`
  : "";

const questions = note.questions.length
  ? `<div class="quiz"><h3 dir="rtl">اختبر نفسك</h3><ol>${note.questions
      .map(
        (question) =>
          `<li><p class="q" dir="${dirOf(question.stem)}" style="text-align:${alignOf(question.stem)}">${esc(question.stem)}</p><p class="a" dir="${dirOf(question.answer)}" style="text-align:${alignOf(question.answer)}">${esc(question.answer)}</p><span class="t">${ref(question.at)}</span></li>`,
      )
      .join("")}</ol></div>`
  : "";

const practical = (note.practical ?? []).length
  ? `<div class="practical"><h3 dir="rtl">امتحان العملي</h3><p class="practical-sub" dir="rtl">أسئلة الدكتور بيسألها كده في العملي، وإجابة كل سؤال اللي المفروض تسمعها.</p><ol>${note.practical
      .map(
        (item) =>
          `<li><p class="q" dir="${dirOf(item.prompt)}" style="text-align:${alignOf(item.prompt)}">${esc(item.prompt)}</p><p class="a" dir="${dirOf(item.answer)}" style="text-align:${alignOf(item.answer)}">${esc(item.answer)}</p><span class="t">${ref(item.at)}</span></li>`,
      )
      .join("")}</ol></div>`
  : "";

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(note.title)} — مذكرة RecallDose</title>
<style>
  :root { --ink:#12212b; --muted:#5b6b76; --line:#dfe6ea; --accent:#0f6b62; --soft:#f3f7f6; }
  * { box-sizing:border-box; }
  body { margin:0; background:#eef2f3; color:var(--ink);
    font-family:"Noto Sans Arabic","Segoe UI",system-ui,sans-serif; line-height:1.75; }
  .page { max-width:820px; margin:0 auto; background:#fff; padding:44px 48px 56px; }
  .brand { display:flex; align-items:center; gap:10px; color:var(--accent); font-weight:700; letter-spacing:.2px; }
  .brand .dot { width:10px; height:10px; border-radius:50%; background:var(--accent); }
  .brand small { color:var(--muted); font-weight:500; }
  h1 { font-size:30px; margin:14px 0 6px; line-height:1.35; }
  .meta { color:var(--muted); font-size:13px; display:flex; gap:14px; flex-wrap:wrap; border-bottom:2px solid var(--accent); padding-bottom:16px; }
  section { margin-top:34px; break-inside:avoid; }
  section > header { display:flex; align-items:baseline; gap:12px; border-bottom:1px solid var(--line); padding-bottom:8px; }
  .num { font-size:13px; color:#fff; background:var(--accent); border-radius:6px; padding:1px 8px; font-weight:700; }
  h2 { font-size:22px; margin:0; }
  h3 { font-size:14px; margin:2px 0 0; color:var(--muted); font-weight:600; }
  .t { font-variant-numeric:tabular-nums; font-size:12px; color:var(--accent); background:var(--soft);
       border:1px solid #d7e5e1; border-radius:999px; padding:1px 8px; white-space:nowrap; direction:ltr; display:inline-block; }
  .t.big { margin-inline-start:auto; }
  ol.points { list-style:none; padding:0; margin:14px 0 0; }
  ol.points li { display:flex; gap:12px; align-items:flex-start; padding:7px 0; }
  ol.points li p { margin:0; font-size:16.5px; text-align:start; }
  p:dir(ltr), figcaption:dir(ltr) { text-align:left; }
  p:dir(rtl), figcaption:dir(rtl) { text-align:right; }
  .terms { margin-top:16px; background:var(--soft); border:1px solid #dbe7e4; border-radius:12px; padding:14px 16px; }
  .terms h4 { margin:0 0 8px; font-size:14px; color:var(--accent); }
  .terms h4 span { color:var(--muted); font-weight:500; }
  .term { display:grid; grid-template-columns:1fr; gap:2px; padding:8px 0; border-top:1px dashed #cfdedb; }
  .term:first-of-type { border-top:0; }
  .term b { direction:ltr; text-align:left; font-size:15px; }
  .term .ar { font-size:15px; }
  .term .en { font-size:13px; color:var(--muted); direction:ltr; text-align:left; }
  .figures { display:flex; flex-direction:column; gap:14px; margin-top:16px; }
  figure { margin:0; border:1px solid var(--line); border-radius:12px; overflow:hidden; background:#fbfdfd; }
  figure img { width:100%; max-height:420px; object-fit:contain; background:#0e1518; display:block; }
  figcaption { font-size:12.5px; color:var(--muted); padding:8px 10px; }
  .gaps { margin-top:34px; border:1px solid #f0dcc4; background:#fdf7ef; border-radius:12px; padding:14px 18px; }
  .gaps h3 { color:#8a5a1b; font-size:16px; margin:0 0 8px; }
  .gaps ul { list-style:none; margin:0; padding:0; }
  .gaps li { display:flex; gap:10px; padding:5px 0; font-size:14px; align-items:flex-start; }
  .gaps p { margin:0; }
  .practical { margin-top:30px; border-top:2px solid #0e7490; padding-top:16px; }
  .practical h3 { font-size:20px; color:#0e7490; margin:0 0 2px; }
  .practical-sub { margin:0 0 10px; color:#6b7b84; font-size:12.5px; }
  .practical ol { padding-inline-start:20px; margin:0; }
  .practical li { margin-bottom:14px; }
  .practical .q { margin:0; font-weight:600; font-size:15.5px; }
  .practical .a { margin:3px 0 4px; color:#3f4d55; font-size:14px; background:#eef6f8; border-radius:8px; padding:8px 10px; }
  .quiz { margin-top:34px; border-top:2px solid var(--accent); padding-top:18px; }
  .quiz h3 { font-size:20px; color:var(--accent); margin:0 0 10px; }
  .quiz ol { padding-inline-start:20px; margin:0; }
  .quiz li { margin-bottom:14px; }
  .quiz .q { margin:0; font-weight:600; font-size:16px; }
  .quiz .a { margin:2px 0 4px; color:var(--muted); font-size:14.5px; }
  footer { margin-top:36px; padding-top:12px; border-top:1px solid var(--line); color:var(--muted); font-size:12px; }
  @media (max-width:640px){ .page{padding:24px 18px 40px} .figures{grid-template-columns:1fr} h1{font-size:24px} }
  /* Print: A4, white, real margins, and nothing split across two pages. */
  @page { size:A4; margin:16mm 14mm 20mm; }
  @media print {
    body { background:#fff; }
    .page { max-width:none; padding:0; box-shadow:none; }
    section, .terms, figure, .quiz li, .practical li, .gaps, .gaps li { break-inside:avoid; page-break-inside:avoid; }
    h1, h2, h3, h4 { break-after:avoid; page-break-after:avoid; }
    .figures { display:block; }
    figure { margin:0 0 10px; }
    figure img { max-height:105mm; width:auto; max-width:100%; margin:0 auto; }
    .quiz { break-before:auto; }
    a { color:inherit; text-decoration:none; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="brand"><span class="dot"></span>RecallDose <small>— مذكرة محاضرة</small></div>
  <h1 dir="${dirOf(note.title)}" style="text-align:${alignOf(note.title)}">${esc(note.title)}</h1>
  <div class="meta">
    <span>${note.unit === "page" ? `عدد الصفحات ${note.durationSeconds}` : `مدة التسجيل ${mmss(note.durationSeconds)}`}</span>
    <span>${note.sections.length} أقسام</span>
    <span>${note.sections.reduce((t, s) => t + s.points.length, 0)} نقطة</span>
    <span>${note.sections.reduce((t, s) => t + s.figures.length, 0)} شكل من السبورة</span>
    <span dir="ltr">ASR: ${esc(note.transcriber)}</span>
  </div>
  ${sections}
  ${gaps}
  ${questions}
  ${practical}
  <footer>المذكرة دي متولدة من تسجيل المحاضرة نفسه. كل نقطة جنبها التوقيت اللي قالها فيه الدكتور، والأشكال مقطوعة من السبورة في اللحظة اللي اتغيرت فيها. أي حاجة مش واضحة في التسجيل مكتوبة في قسم «حاجات مش واضحة في التسجيل» بدل ما تتخمن.</footer>
</div>
</body>
</html>`;

await writeFile(outFile, html, "utf8");
console.log(`rendered ${outFile}`);
