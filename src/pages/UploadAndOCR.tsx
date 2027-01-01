import { useEffect, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { ArrowLeft, CheckCircle2, FileText, Image as ImageIcon, LoaderCircle, ScanText, Send, UploadCloud } from "lucide-react";
import { apiUrl, postLectureFile, extractUpload } from "../lib/api";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import "./upload-ocr.css";
import { apiMessage } from "../lib/apiMessage";

type Uploaded = { id: string; originalName: string; status: string; uploadedAt?: string; sizeBytes?: string; hasOriginal?: boolean };
type PracticeQuestion = { stem: string; answer: string; why: string; quote: string };
// A photo is shrunk in the browser before it leaves, so the file that reaches the
// server is small. Documents are not shrunk, so their ceiling has to be the one
// the host will actually accept rather than a number the app cannot honour.
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const PHOTO_LONG_EDGE = 1600;
const PHOTO_QUALITY = 0.82;

/** Draw the photo down to a readable page and export it as a small JPEG. */
async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser could not prepare this photo.");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY));
  if (!blob) throw new Error("The browser could not prepare this photo.");
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes === 0) return "0 bytes";
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
/**
 * The words a student reads for a file's state.
 *
 * These were printed raw, so an Arabic page showed "PROCESSING" and "READY" in
 * the middle of the list, at the exact moment a student is wondering whether
 * their upload worked. One place decides the wording so every status is covered,
 * including the failure one.
 */
function statusLabel(status: string, t: (key: string) => string): string {
  switch ((status || "").toUpperCase()) {
    case "READY": return t("Ready");
    case "PROCESSING": return t("Reading the text…");
    case "UPLOADING": return t("Uploading…");
    case "FAILED": return t("Could not read this file");
    case "DELETED": return t("Removed");
    default: return status;
  }
}

/**
 * A refusal from the upload endpoint, in the student's language.
 *
 * The server sends these in English; a student on the Arabic page should not
 * meet English at the moment their upload is refused. Anything not recognised
 * falls back to the server's own sentence rather than a generic one.
 */
function uploadRefusalMessage(status: number, data: { message?: unknown; planRequired?: unknown }, t: (key: string) => string): string {
  if (status === 429) return t("You have used today's uploads on your plan. It resets tomorrow, and your saved material stays where it is.");
  if (status === 413) return apiMessage(data as { code?: string; message?: string }, t, "This file is larger than your plan allows.");
  return apiMessage(data as { code?: string; message?: string }, t, "Upload or text extraction failed.");
}

export default function UploadAndOCR() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = typeof location.state?.returnTo === "string" ? location.state.returnTo : "/ai-tutor";
  const returnMode = typeof location.state?.mode === "string" ? location.state.mode : "tutor";
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [extracted, setExtracted] = useState("");
  const [method, setMethod] = useState("");
  const [ocrLanguage, setOcrLanguage] = useState<"eng" | "ara" | "eng+ara">("eng");
  const [uploads, setUploads] = useState<Uploaded[]>([]);

  /**
   * Deleting one uploaded lecture for good: the stored original, the extracted
   * text and anything built from it. A student who uploaded the wrong file, or
   * one with a name in it, can take it back without closing the account.
   */
  async function deleteUpload(id: string, name: string) {
    if (!window.confirm(t(`Delete "${name}" and everything built from it? This cannot be undone.`))) return;
    try {
      const response = await fetch(apiUrl(`/api/study-tools/uploads/${encodeURIComponent(id)}`), { method: "DELETE", credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data, t, "Could not delete that file."));
      setUploads(current => current.filter(item => item.id !== id));
      // The text on screen may be the file that was just removed.
      setExtracted(""); setMethod(""); setQuestions([]); setQuestionsFor("");
      setNotice(t("That file is deleted."));
    } catch (error) {
      setError(error instanceof Error ? error.message : t("Could not delete that file."));
    }
  }
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [questionsFor, setQuestionsFor] = useState("");
  const [questionsBusy, setQuestionsBusy] = useState(false);
  const [questionsNote, setQuestionsNote] = useState("");
  useEffect(() => {
    fetch(apiUrl("/api/study-tools/uploads"), { credentials: "include" }).then(async r => { const data = await r.json().catch(() => ({})); if (r.ok) setUploads(data.uploads || []); }).catch(() => undefined);
  }, []);
  async function openExisting(item: Uploaded) {
    setError(""); setNotice(""); setExtracted("");
    try {
      const response = await fetch(apiUrl(`/api/study-tools/uploads/${item.id}/text`), { credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data, t, "Could not open extracted text."));
      setExtracted(data.extractedText || ""); setMethod("saved extraction");
      setNotice(data.hasText ? t("Loaded previously extracted text.") : t("No extracted text is saved for this file. Upload it again after checking the scan quality."));
    } catch (cause) { setError(cause instanceof Error ? cause.message : t("Could not open this file.")); }
  }
  // One generation per upload, capped at eight, and it stays with this student:
  // nothing here is written to the shared question bank or to any exam.
  async function buildPracticeQuestions(fileId: string, fileName: string) {
    setQuestionsBusy(true); setQuestions([]); setQuestionsFor(fileName); setQuestionsNote("");
    try {
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/questions`), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: 8 }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.code === "SHORT_TEXT" ? t("This lecture does not have enough readable text to build practice questions.") : (apiMessage(data, t, "Practice questions could not be built from this file.")));
      setQuestions(Array.isArray(data.questions) ? data.questions.slice(0, 8) : []);
      setQuestionsNote(data.questions?.length ? "" : (data.code === "SHORT_TEXT" ? t("This lecture does not have enough readable text to build practice questions.") : (apiMessage(data, t, "No question could be built from this file without inventing material."))));
    } catch (cause) {
      setQuestionsNote(cause instanceof Error ? cause.message : t("Practice questions could not be built from this file."));
    } finally {
      setQuestionsBusy(false);
    }
  }

  // A lecture is read a few pages at a time after the upload has already been
  // answered, so a long PDF never has to finish inside one request.
  async function pullPageImages(fileId: string) {
    let fromPage = 1;
    for (let pass = 0; pass < 30; pass += 1) {
      try {
        const response = await fetch(apiUrl(`/api/study-tools/uploads/${fileId}/figures`), {
          method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fromPage }),
        });
        if (!response.ok) return;
        const data = await response.json().catch(() => ({}));
        if (data.done || !data.nextPage) return;
        fromPage = Number(data.nextPage) || fromPage + 6;
      } catch { return; }
    }
  }
  // A failed request is not proof the upload failed: the text and the lecture may
  // already be saved when the host cuts the connection. Check before telling the
  // student something went wrong.
  async function findSavedUpload(name: string) {
    try {
      const response = await fetch(apiUrl("/api/study-tools/uploads"), { credentials: "include" });
      if (!response.ok) return null;
      const data = await response.json().catch(() => ({}));
      const list: Uploaded[] = Array.isArray(data.uploads) ? data.uploads : [];
      const match = list.find((item) => item.originalName === name);
      if (!match) return null;
      const textResponse = await fetch(apiUrl(`/api/study-tools/uploads/${match.id}/text`), { credentials: "include" });
      const textData = textResponse.ok ? await textResponse.json().catch(() => ({})) : {};
      return { upload: match, text: String(textData.extractedText || "") };
    } catch { return null; }
  }
  async function processFile() {
    if (!file || busy) return;
    if (file.size <= 0) { setError(t("The selected file is empty (0 bytes). Download or re-export it, then choose it again.")); return; }
    const isPhoto = file.type.startsWith("image/");
    const ceiling = isPhoto ? MAX_PHOTO_BYTES : MAX_UPLOAD_BYTES;
    if (file.size > ceiling) {
      setError(isPhoto
        ? t("This photo is larger than 20 MB. Choose a smaller one.")
        : t("This file is larger than the 4 MB limit for documents. Choose a smaller file, or export it as a photo."));
      return;
    }
    setBusy(true); setError(""); setNotice(""); setExtracted("");
    try {
      let outgoing = file;
      let shrunk = false;
      if (isPhoto) {
        try {
          outgoing = await shrinkPhoto(file);
          shrunk = true;
        } catch {
          // Some formats cannot be drawn by the browser. Send the original only if
          // it is small enough for the host to accept.
          if (file.size > MAX_UPLOAD_BYTES) throw new Error("This photo could not be prepared for upload. Try taking it again with the camera, or upload the PDF.");
          outgoing = file;
        }
      }
      // Large files go straight to the store from here; small ones take the
      // ordinary multipart route. Either way the answer has the same shape.
      let sent: { ok: boolean; status: number; data: Record<string, any> };
      try {
        sent = await postLectureFile(outgoing, ocrLanguage);
      } catch (cause) {
        throw new Error(cause instanceof Error && /timed out|too long/i.test(cause.message)
          ? "This upload was taking too long and was stopped. If it is a photographed page, try a clearer, smaller photo, or upload the PDF."
          : cause instanceof Error ? cause.message : "That upload did not go through. Try again.");
      }
      const response = { ok: sent.ok, status: sent.status } as Response;
      const data = sent.data;
      if (!response.ok) {
        // The server answered and refused. That is not a dropped connection, so
        // it must never fall through to the "your lecture is saved" message: a
        // rate-limited upload was being reported as a saved one.
        const refusal = new Error(uploadRefusalMessage(response.status, data, t)) as Error & { answered?: boolean };
        refusal.answered = true;
        throw refusal;
      }
      // The upload only stores the file; the text is read in its own request so a
      // long PDF cannot spend the whole serverless budget and fail an upload that
      // already worked. The row stays saved either way.
      if (data.upload?.extractionPending) {
        const read = await extractUpload(data.upload.id, ocrLanguage);
        if (read.upload) data.upload = read.upload;
        else {
          setUploads(old => [{ id: data.upload.id, originalName: data.upload.originalName, status: "PROCESSING", hasOriginal: Boolean(data.upload.originalKept) }, ...old.filter(item => item.id !== data.upload.id)]);
          throw new Error(apiMessage(read, t, "Your file is saved, but its text could not be read yet."));
        }
      }
      setExtracted(data.upload?.extractedText || ""); setMethod(data.upload?.extractionMethod || ""); setNotice((shrunk ? `Photo prepared in the browser (${formatBytes(outgoing.size)}). ` : "") + (data.upload?.hasText ? t("File uploaded and text extracted. Review the extracted text before using it.") : t("File uploaded, but no readable text was found. Try a clearer scan or a text-based PDF.")) + (data.upload?.originalNoteCode === "SAVED"
        ? ` ${t("Your file is saved with your notes, and you can download it again from this page.")}`
        : data.upload?.originalNoteCode === "NOT_KEPT"
          ? ` ${t("We read the text from your file, and that text is what your studying uses. The file itself is not stored, so keep your own copy if you need it.")}`
          : typeof data.upload?.originalNote === "string" ? ` ${data.upload.originalNote}` : ""));
      setUploads(old => [{ id: data.upload.id, originalName: data.upload.originalName, status: data.upload.status, hasOriginal: Boolean(data.upload.originalKept) }, ...old.filter(item => item.id !== data.upload.id)]); setFile(null); if (data.upload?.figuresPending) void pullPageImages(data.upload.id); if (data.upload?.hasText) void buildPracticeQuestions(data.upload.id, data.upload.originalName);
    } catch (cause) {
      if ((cause as { answered?: boolean })?.answered) {
        setError(cause instanceof Error ? cause.message : t("Something went wrong."));
        setBusy(false);
        return;
      }
      const saved = file ? await findSavedUpload(file.name) : null;
      if (saved?.upload) {
        setExtracted(saved.text); setMethod("saved earlier");
        setNotice(t("Your lecture is saved on your account. Its text may still be reading; if it opens empty, use Read the text now on the study page."));
        setUploads(old => [{ id: saved.upload.id, originalName: saved.upload.originalName, status: saved.upload.status, hasOriginal: Boolean(saved.upload.hasOriginal) }, ...old.filter(item => item.id !== saved.upload.id)]);
        setFile(null);
        void pullPageImages(saved.upload.id);
        if (saved.text) void buildPracticeQuestions(saved.upload.id, saved.upload.originalName);
      } else {
        setError(cause instanceof Error ? cause.message : t("Something went wrong."));
      }
    }
    finally { setBusy(false); }
  }
  return <main className="uo-page ed-shell"><><AppMast /><AppRail /></><header className="uo-top"><Link to="/study-tools"><ArrowLeft size={16}/> {t("Study workspace")}</Link><span className="uo-brand"><span>R</span> RECALLDOSE</span><LanguageToggle /></header><section className="uo-shell"><div className="uo-heading"><span className="uo-kicker"><ScanText size={15}/> {t("LECTURE IMPORT")}</span><h1>{t("Turn your notes into")} <em>{t("understanding.")}</em></h1><p>{t("Upload a lecture PDF, a photo of your notes, or a text file, review the extracted text, then send the material to an AI learning mode.")}</p></div><section className="uo-panel"><div className="uo-file-icons"><span><FileText size={22}/></span><span><ImageIcon size={22}/></span><span><ScanText size={22}/></span></div><h2>{t("Upload a lecture file")}</h2><p>{t("Supported: PDF, TXT and MD up to 12 MB, and photos up to 20 MB. A photo is shrunk in your browser before it is sent, so a phone picture is fine. If your PDF is a scan with no text layer, upload a photo of the page instead: that is the route that works for scanned notes.")}</p><label className="uo-drop"><UploadCloud size={28}/><strong>{file ? file.name : t("Tap to choose a file")}</strong><span>{file ? `${formatBytes(file.size)}${file.size === 0 ? t(" · empty file") : file.type.startsWith("image/") ? t(" · photo, shrunk before upload") : ""}` : t("PDF, text or a photo of the page")}</span><span className="uo-drop-cta">{file ? t("Choose another file") : t("Choose a file")}</span><input type="file" accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/markdown,image/*" onChange={e => { const selected = e.target.files?.[0] || null; setFile(selected); const photo = Boolean(selected && selected.type.startsWith("image/")); const ceiling = photo ? MAX_PHOTO_BYTES : MAX_UPLOAD_BYTES; setError(selected && selected.size === 0 ? t("This file is empty (0 bytes). Download or re-export the original before uploading.") : selected && selected.size > ceiling ? (photo ? t("This photo is larger than 20 MB.") : t("This file is larger than the 12 MB limit for documents.")) : ""); setNotice(""); }} /></label><button className="uo-primary" disabled={!file || file.size <= 0 || file.size > (file.type.startsWith("image/") ? MAX_PHOTO_BYTES : MAX_UPLOAD_BYTES) || busy} onClick={() => void processFile()}>{busy ? <><LoaderCircle className="uo-spin" size={18}/> {t("Uploading and extracting…")}</> : <><ScanText size={18}/> {t("Upload and extract text")}</>}</button>{notice && <div className="uo-notice"><CheckCircle2 size={18}/>{notice}</div>}{error && <div className="uo-error" role="alert">{error}</div>}</section>{extracted && <section className="uo-panel"><div className="uo-result-head"><div><h2>{t("Extracted text")}</h2><p>Method: {method}. Check names, numbers, symbols and drug details against the original.</p></div><button className="uo-primary" onClick={() => navigate(returnTo, { state: { mode: returnMode, context: `Extracted lecture content (${method}). Verify the source before relying on it:\n\n${extracted.slice(0, 60000)}` } })}><Send size={16}/> Study with AI</button><Link className="uo-open" to="/lecture-exams">{t("Sit an exam on your lectures")}</Link></div><textarea className="uo-extracted" value={extracted} onChange={e => setExtracted(e.target.value)} maxLength={100000} rows={12} aria-label={t("Review extracted text")} /></section>}{(questionsBusy || questions.length > 0 || questionsNote) && <section className="uo-panel"><div className="uo-result-head"><div><h2>{t("Practice questions from this file")}</h2><p>{questionsFor ? `Built from ${questionsFor}. ` : ""}These are yours only: they are not added to the question bank and never appear in an exam.</p></div>{questions.length > 0 && <span className="uo-count">{questions.length} question{questions.length === 1 ? "" : "s"}</span>}</div>{questionsBusy && <div className="uo-notice"><LoaderCircle className="uo-spin" size={18}/> {t("Reading the file and writing questions…")}</div>}{questionsNote && <div className="uo-error" role="alert">{questionsNote}</div>}{questions.length > 0 && <div className="uo-questions">{questions.map((item, index) => <article key={`${index}-${item.stem.slice(0, 20)}`} className="uo-question"><strong>{index + 1}. {item.stem}</strong><p className="uo-answer"><span>{t("Answer")}</span>{item.answer}</p>{item.why && <p className="uo-why">{item.why}</p>}{item.quote && <p className="uo-quote">From your file: “{item.quote}”</p>}</article>)}</div>}</section>}<section className="uo-panel"><h2>{t("Your uploaded files")}</h2><p>{t("Only files belonging to your signed-in account should appear here.")}</p>{uploads.length ? <div className="uo-list">{uploads.map(item => <article key={item.id}><FileText size={18}/><div><strong>{item.originalName}</strong><small>{statusLabel(item.status, t)}</small></div><button className="uo-open" onClick={() => void openExisting(item)}>{t("Open text")}</button>{item.hasOriginal && <a className="uo-open" href={apiUrl(`/api/study-tools/uploads/${item.id}/file`)}>{t("Download original")}</a>}<button className="uo-open uo-delete" aria-label={`Delete ${item.originalName}`} onClick={() => void deleteUpload(item.id, item.originalName)}>{t("Delete")}</button></article>)}</div> : <div className="uo-empty">{t("Your uploaded lecture files will appear here after a successful upload.")}</div>}</section><p className="uo-privacy"><strong>{t("Privacy and accuracy:")}</strong> {t("do not upload patient-identifiable information. Text extraction can misread medical terms, formulas, and drug names; always verify extracted text with the original lecture. Whether we keep your original file depends on this site's storage, so the line under your upload tells you which happened, and a download link appears only when the file is really there.")}</p></section></main>;}

