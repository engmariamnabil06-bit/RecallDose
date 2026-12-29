/**
 * Where a lecture comes from, and what the student is told when it cannot come
 * from there.
 *
 * Two entry points, one pipeline: a file the student uploads, or a link they
 * paste. The link side is where the product has to be honest. Some links are
 * ordinary files behind an HTTP URL and can be fetched directly. Others are a
 * page that plays a video through a player, and pulling the media out of those
 * is against that service's terms - YouTube especially, and that is the exact
 * part of the "free lecture books" pipeline that must not be copied.
 *
 * So a link is accepted only when it is a media file the student can already
 * open, and every refusal is a sentence in Arabic at the moment of pasting,
 * saying what to do instead, rather than a job that fails silently later.
 */
import type { LectureSource } from "./types.js";

/** Extensions a lecture can arrive as. Anything else is not a recording. */
export const MEDIA_EXTENSIONS = [".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".flac", ".mp4", ".m4v", ".mov", ".webm", ".mkv"] as const;

export const MAX_LECTURE_BYTES = 700 * 1024 * 1024;

/**
 * Hosts whose player pages are refused, with the reason kept next to them so the
 * message the student sees is about their link and not a generic failure.
 */
const PLAYER_PAGES: Record<string, string> = {
  "youtube.com": "يوتيوب",
  "youtu.be": "يوتيوب",
  "m.youtube.com": "يوتيوب",
  "facebook.com": "فيسبوك",
  "fb.watch": "فيسبوك",
  "instagram.com": "إنستجرام",
  "tiktok.com": "تيك توك",
  "x.com": "تويتر",
  "twitter.com": "تويتر",
  "telegram.me": "تليجرام",
  "t.me": "تليجرام",
};

export type LinkRefusal = { ok: false; code: string; message: string };

export type LinkAccepted = {
  ok: true;
  source: LectureSource;
  /** What the fetch step should actually request. */
  fetchUrl: string;
};

const refusal = (code: string, message: string): LinkRefusal => ({ ok: false, code, message });

/**
 * The sentence a student reads when their link cannot be used.
 *
 * It names what to do next, because "unsupported link" leaves them with nothing
 * to try. It does not blame them, and it does not pretend the file was fine.
 */
export const LINK_REFUSAL_MESSAGE =
  "اللينك ده مش هينفع نجيبه منه. نزّلي المحاضرة عندك وارفعيها كملف، أو حطي لينك مباشر للملف نفسه.";

function extensionOf(value: string): string {
  const clean = value.split("?")[0].split("#")[0].toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot === -1 ? "" : clean.slice(dot);
}

function hostKey(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/**
 * Google Drive share links point at a viewer page, not at the bytes. A link the
 * student can already open is turned into the direct download form, which is
 * still their own file and still requires their link to work.
 */
function driveDirect(url: URL): string | null {
  const fileId = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/)?.[1] ?? url.searchParams.get("id");
  if (!fileId) return null;
  return `https://drive.usercontent.google.com/download?id=${fileId}&export=download`;
}

/**
 * Decides whether a pasted link can be fetched, and what to say when it cannot.
 *
 * This runs before any job is created: a student should not wait two minutes to
 * be told their link was never going to work.
 */
export function resolveLectureLink(rawUrl: string): LinkAccepted | LinkRefusal {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return refusal("invalid-url", "اللينك مش مظبوط. تأكدي إنه بيبدأ بـ https:// وجربيه تاني.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return refusal("invalid-scheme", LINK_REFUSAL_MESSAGE);
  }

  const host = hostKey(url.hostname);
  const blocked = Object.keys(PLAYER_PAGES).find((key) => host === key || host.endsWith(`.${key}`));
  if (blocked) {
    return refusal(
      "player-page",
      `لينك ${PLAYER_PAGES[blocked]} بيشتغل من صفحة مش من ملف، ومش مسموح لنا نسحب الصوت منه. نزّلي المحاضرة عندك وارفعيها كملف، وسيبقى نفس الناتج بالظبط.`,
    );
  }

  if (host === "drive.google.com" || host === "drive.usercontent.google.com") {
    const direct = host === "drive.google.com" ? driveDirect(url) : url.toString();
    if (!direct) {
      return refusal("drive-folder", "اللينك ده فولدر مش ملف. افتحي الملف نفسه واختاري «Copy link»، وبعدين الصقي اللينك هنا.");
    }
    return { ok: true, source: { kind: "link", url: direct, host: "drive.google.com" }, fetchUrl: direct };
  }

  const extension = extensionOf(url.pathname);
  if (!MEDIA_EXTENSIONS.includes(extension as (typeof MEDIA_EXTENSIONS)[number])) {
    return refusal("not-a-media-file", LINK_REFUSAL_MESSAGE);
  }
  return { ok: true, source: { kind: "link", url: url.toString(), host }, fetchUrl: url.toString() };
}

/** Whether an uploaded file is a recording we can process, by name and declared type. */
export function isLectureUpload(fileName: string, mimeType: string): boolean {
  const extension = extensionOf(fileName);
  if (!MEDIA_EXTENSIONS.includes(extension as (typeof MEDIA_EXTENSIONS)[number])) return false;
  if (!mimeType || mimeType === "application/octet-stream") return true;
  return mimeType.startsWith("audio/") || mimeType.startsWith("video/");
}

/**
 * Why a file was refused, in the student's words.
 *
 * The size cap is a real limit of the processing host, not a policy: saying so
 * lets a student split a long recording instead of retrying the same file.
 */
export function uploadRefusalMessage(fileName: string, bytes: number): string {
  if (!isLectureUpload(fileName, "")) {
    return "الملف ده مش تسجيل. ارفعي فيديو أو صوت للمحاضرة (mp4، mp3، m4a، wav، webm).";
  }
  if (bytes > MAX_LECTURE_BYTES) {
    return "الملف أكبر من الحد المسموح. ارفعي المحاضرة على أجزاء، أو استخدمي لينك مباشر للملف.";
  }
  return "";
}
