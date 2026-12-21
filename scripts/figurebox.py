"""Find the figure on a lecture page by ink density, crop it, caption it.

Text lines are thin horizontal bands; a figure is a tall block whose ink is
spread across the page's width. Nothing is invented: if no block qualifies,
the page is reported as having no figure.
usage: python3 scripts/figurebox.py <pdf> <page> <outDir>
"""
import base64, json, os, subprocess, sys, urllib.request

pdf, page, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
os.makedirs(out, exist_ok=True)
png = f"{out}/page-{page}.png"
subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-r", "110", "-png", "-singlefile", pdf, f"{out}/page-{page}"], check=True)
W, H = [int(v) for v in subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", png], capture_output=True, text=True).stdout.strip().split(",")]
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
px = raw
row_ink = [0] * H
for y in range(H):
    base = y * W
    row_ink[y] = sum(1 for x in range(0, W, 2) if px[base + x] < 160)

# bands of consecutive inked rows, gaps under 4px merged
bands, y = [], 0
while y < H:
    if row_ink[y] > 0:
        start = y
        gap = 0
        while y < H and gap < 4:
            gap = gap + 1 if row_ink[y] == 0 else 0
            y += 1
        bands.append((start, y - gap))
    else:
        y += 1

best = None
for (y0, y1) in bands:
    h = y1 - y0
    if h < 70:
        continue
    ink = sum(row_ink[y0:y1])
    ratio = ink / (h * (W / 2))
    cols = set()
    for y in range(y0, y1, 3):
        base = y * W
        for x in range(0, W, 2):
            if px[base + x] < 160:
                cols.add(x)
    spread = len(cols) / (W / 2)
    if ratio >= 0.035 and spread >= 0.45:
        if best is None or h > best[1] - best[0]:
            best = (y0, y1, round(ratio, 3), round(spread, 2))

if best is None:
    print(json.dumps({"page": page, "hasFigure": False}))
    sys.exit(0)

y0, y1, ratio, spread = best[0], best[1], best[2], best[3]
pad = 6
y0 = max(0, y0 - pad); y1 = min(H, y1 + pad)

# a figure is usually the only coloured thing on a text page; use colour first and
# fall back to ink when the page has none (x-rays, line drawings)
rgb = subprocess.run(["ffmpeg", "-v", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
def colourful(i):
    r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
    return max(r, g, b) - min(r, g, b) > 28
col_hits = [0] * W
row_hits = [0] * H
for y in range(0, H, 2):
    base = y * W
    for x in range(0, W, 2):
        if colourful(3 * (base + x)):
            col_hits[x] += 1
            row_hits[y] += 1
coloured_cols = [x for x in range(W) if col_hits[x] > 1]
coloured_rows = [y for y in range(H) if row_hits[y] > 1]
use_colour = len(coloured_cols) > 40 and len(coloured_rows) > 40
if use_colour:
    # a page can carry several figures; group the coloured rows into blocks and keep
    # the biggest one, so one board step shows one figure
    groups, g = [], None
    for y in range(H):
        if row_hits[y] > 1:
            g = [y, y] if g is None else [g[0], y]
        elif g is not None:
            if y - g[1] > 40:
                groups.append(tuple(g)); g = None
    if g is not None:
        groups.append(tuple(g))
    groups = [gr for gr in groups if gr[1] - gr[0] > 40]
    if groups:
        gy0, gy1 = max(groups, key=lambda gr: sum(row_hits[gr[0]:gr[1] + 1]))
        y0, y1 = max(0, gy0 - pad), min(H, gy1 + pad)
        # columns only within this block
        cols2 = [0] * W
        for y in range(gy0, gy1):
            base = y * W
            for x in range(0, W, 2):
                if colourful(3 * (base + x)):
                    cols2[x] += 1
        ccols = [x for x in range(W) if cols2[x] > 1]
        if len(ccols) > 30:
            coloured_cols = ccols
    best = (y0, y1, ratio, spread)

# a page that is one big inked block is a slide, and the slide itself is the visual
slide = ratio > 0.5 and (y1 - y0) > 0.75 * H
if slide:
    x0, x1 = 0, W
else:
    # inside the band, keep only the columns that carry the figure, so a text
    # column beside a figure is not dragged in
    col = [0] * W
    for y in range(y0, y1, 2):
        base = y * W
        for x in range(W):
            if px[base + x] < 160:
                col[x] += 1
    step = max(1, (y1 - y0) // 2)
    # group the inked columns into runs and keep the one that carries the most ink:
    # a text column beside the figure is a separate, thinner run
    runs, run = [], None
    for x in range(W):
        if col[x] / step > 0.06:
            run = [x, x] if run is None else [run[0], x]
        elif run is not None:
            runs.append(tuple(run)); run = None
    if run is not None:
        runs.append(tuple(run))
    # the figure's own white space splits it into several runs, so the safe box is
    # the span of every run that carries ink; a text column beside it is kept too,
    # which is a blemish, while cutting the figure would be a defect
    if use_colour and coloured_cols:
        x0, x1 = max(0, min(coloured_cols) - pad), min(W, max(coloured_cols) + pad)
    elif runs:
        x0, x1 = max(0, min(r[0] for r in runs) - pad), min(W, max(r[1] for r in runs) + pad)
    else:
        x0, x1 = 0, W

crop = f"{out}/figure-{page}.png"
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", png, "-vf", f"crop={x1-x0}:{y1-y0}:{x0}:{y0}", crop], check=True)

key = [l.split("=", 1)[1].strip() for l in open("/home/sandbox/rd/.env") if l.startswith("GEMINI_API_KEY=")][0]
b64 = base64.b64encode(open(crop, "rb").read()).decode()
prompt = ("This crop is a figure from page %d of a medical lecture. In ONE short Arabic line, say what the figure shows, "
          "using only what is visible in it. Answer as JSON: {\"caption_ar\": \"...\", \"kind\": \"anatomy|diagram|chart|table|photo\"}" % page)
req = urllib.request.Request(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=" + key,
    data=json.dumps({"contents": [{"parts": [{"text": prompt}, {"inlineData": {"mimeType": "image/png", "data": b64}}]}],
                     "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}).encode(),
    headers={"content-type": "application/json"})
try:
    body = json.load(urllib.request.urlopen(req, timeout=60))
    spec = json.loads(body["candidates"][0]["content"]["parts"][0]["text"])
except Exception as e:
    spec = {"caption_ar": "", "kind": "", "error": str(e)[:120]}
# the caption must describe the figure, never paraphrase the lecture's text:
# reject a caption that borrows a five-word run from the page itself
try:
    page_text = subprocess.run(["pdftotext", "-f", str(page), "-l", str(page), "-layout", pdf, "-"], capture_output=True, text=True).stdout
    words = [w.strip(".,;:()[]\"'").lower() for w in page_text.split()]
    cap_words = [w.strip(".,;:()[]\"'").lower() for w in (spec.get("caption_ar") or "").split()]
    grams = {tuple(words[i:i + 5]) for i in range(len(words) - 4)}
    borrowed = any(tuple(cap_words[i:i + 5]) in grams for i in range(max(0, len(cap_words) - 4)))
    if borrowed or len(cap_words) > 22:
        spec["caption_rejected"] = spec.get("caption_ar")
        spec["caption_ar"] = ""
except Exception as e:
    spec["caption_check_error"] = str(e)[:80]

result = {"page": page, "hasFigure": True, "box": [x0, y0, x1, y1], "inkRatio": ratio, "colSpread": spread, "slide": slide, "colour": use_colour, **spec}
json.dump(result, open(f"{out}/figure-{page}.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(result, ensure_ascii=False))
