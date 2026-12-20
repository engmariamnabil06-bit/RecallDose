/**
 * Figures out of a lecture PDF, and pages turned into pixels for OCR.
 *
 * The upload path until now could only read text: pdf-parse returns the words
 * and nothing else, and tesseract.js can only look at an image somebody already
 * handed it. That is why a scanned PDF was refused with "OCR is not available
 * in this deployment". Two capabilities fix both gaps:
 *
 * 1. extractFigures() walks a PDF's pages and pulls the raster images it already
 *    contains (most textbook and lecture figures), skipping logos, rules and
 *    anything too small to be a plate.
 * 2. renderPagePng() draws a page to a real canvas, which is what OCR needs for
 *    a page that has no selectable text.
 *
 * Neither one is allowed to invent anything: a figure keeps its page number, and
 * the caller decides whether it is good enough to show a student.
 */
import { createCanvas } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

export type Figure = {
  page: number;
  index: number;
  width: number;
  height: number;
  png: Buffer;
};

const MIN_SIDE = 120;

type PdfImage = {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8ClampedArray | Uint8Array;
  bitmap?: unknown;
};

/**
 * pdfjs loads its worker as a separate module. In the serverless bundle the
 * worker sits where the traced package was copied, not beside the compiled
 * file, so the default resolution misses it and every PDF fails to open. Point
 * the worker at the first candidate path that exists.
 */
export async function pdfjs() {
  const lib: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!lib.GlobalWorkerOptions.workerSrc) {
    const candidates = [
      "../../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
    ];
    try {
      const resolved = (import.meta as any).resolve?.("pdfjs-dist/legacy/build/pdf.worker.mjs");
      if (resolved) candidates.unshift(resolved);
    } catch {
      // Older runtimes have no import.meta.resolve; the paths above still work.
    }
    for (const candidate of candidates) {
      try {
        const path = candidate.startsWith("file:") ? fileURLToPath(candidate) : fileURLToPath(new URL(candidate, import.meta.url));
        if (existsSync(path)) {
          lib.GlobalWorkerOptions.workerSrc = path;
          break;
        }
      } catch {
        // Try the next candidate.
      }
    }
  }
  return lib;
}

/** Turns one decoded PDF image into a PNG, or null when the data is not usable. */
function toPng(image: PdfImage): Buffer | null {
  const { width, height, data, kind } = image;
  if (!width || !height || !data) return null;
  const png = new PNG({ width, height });
  const channels = kind === 3 ? 4 : kind === 2 ? 3 : 1;
  const expected = width * height * channels;
  if (data.length < expected) return null;
  for (let i = 0, p = 0; i < width * height; i += 1) {
    const source = i * channels;
    if (channels === 1) {
      const value = data[source];
      png.data[p++] = value;
      png.data[p++] = value;
      png.data[p++] = value;
      png.data[p++] = 255;
    } else {
      png.data[p++] = data[source];
      png.data[p++] = data[source + 1];
      png.data[p++] = data[source + 2];
      png.data[p++] = channels === 4 ? data[source + 3] : 255;
    }
  }
  return PNG.sync.write(png);
}

/**
 * Every image on every page that is big enough to be a figure.
 * `maxPages` keeps a 400-page book from being walked on a serverless function.
 */
export async function extractFigures(
  buffer: Buffer,
  options: { maxPages?: number; maxFigures?: number; minSide?: number; fromPage?: number; toPage?: number } = {},
): Promise<Figure[]> {
  const maxPages = options.maxPages ?? 40;
  const maxFigures = options.maxFigures ?? 60;
  const minSide = options.minSide ?? MIN_SIDE;
  // A page window lets a long lecture be walked a few pages at a time, so no single
  // request has to finish a whole document before the host cuts it off.
  const fromPage = Math.max(1, Math.floor(options.fromPage ?? 1));
  const toPageOption = Number.isFinite(options.toPage) ? Math.floor(options.toPage as number) : null;
  const lib = await pdfjs();
  const task = lib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const doc = await task.promise;

  const figures: Figure[] = [];
  const lastPage = toPageOption ?? Math.min(doc.numPages, fromPage + maxPages - 1);
  const pageCount = Math.min(doc.numPages, lastPage);
  (figures as Figure[] & { totalPages?: number; lastPage?: number }).totalPages = doc.numPages;
  (figures as Figure[] & { totalPages?: number; lastPage?: number }).lastPage = pageCount;
  for (let pageNumber = fromPage; pageNumber <= pageCount; pageNumber += 1) {
    if (figures.length >= maxFigures) break;
    const page = await doc.getPage(pageNumber);
    const operators = await page.getOperatorList();
    let index = 0;
    for (let op = 0; op < operators.fnArray.length; op += 1) {
      const fn = operators.fnArray[op];
      if (fn !== lib.OPS.paintImageXObject) continue;
      const name = operators.argsArray[op]?.[0];
      if (typeof name !== "string") continue;
      const image = await new Promise<PdfImage | null>((resolve) => {
        try {
          page.objs.get(name, (value: PdfImage) => resolve(value ?? null));
        } catch {
          resolve(null);
        }
      });
      if (!image || !image.width || !image.height) continue;
      if (image.width < minSide || image.height < minSide) continue;
      const png = toPng(image);
      if (!png) continue;
      index += 1;
      figures.push({ page: pageNumber, index, width: image.width, height: image.height, png });
      if (figures.length >= maxFigures) break;
    }
    page.cleanup();
  }
  await task.destroy();
  return figures;
}

/** One page as a PNG, for OCR of a page that has no selectable text. */
export async function renderPagePng(buffer: Buffer, pageNumber: number, scale = 2): Promise<Buffer | null> {
  const lib = await pdfjs();
  const task = lib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const doc = await task.promise;
  try {
    if (pageNumber < 1 || pageNumber > doc.numPages) return null;
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    await page.render({ canvasContext: context, viewport } as never).promise;
    const png = canvas.toBuffer("image/png");
    page.cleanup();
    return png;
  } finally {
    await task.destroy();
  }
}

/** How many pages a PDF has, so a caller can decide what to OCR. */
export async function pdfPageCount(buffer: Buffer): Promise<number> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
  const doc = await task.promise;
  const count = doc.numPages;
  await task.destroy();
  return count;
}
