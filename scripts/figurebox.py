"""Find the figure on a lecture page by ink density, crop it, caption it.

Text lines are thin horizontal bands; a figure is a tall block whose ink is
spread across the page's width. Nothing is invented: if no block qualifies,
the page is reported as having no figure.
usage: python3 scripts/figurebox.py <pdf> <page> <outDir>
"""
import base64, json, os, subprocess, sys, urllib.request

if sys.argv[1] == "--test-caption":
    pdf_t, page_t, cap = sys.argv[2], int(sys.argv[3]), sys.argv[4]
    page_text = subprocess.run(["pdftotext", "-f", str(page_t), "-l", str(page_t), "-layout", pdf_t, "-"], capture_output=True, text=True).stdout
    words = [w.strip(".,;:()[]\"'").lower() for w in page_text.split()]
    cap_words = [w.strip(".,;:()[]\"'").lower() for w in cap.split()]
    grams = {tuple(words[i:i + 5]) for i in range(len(words) - 4)}
    borrowed = any(tuple(cap_words[i:i + 5]) in grams for i in range(max(0, len(cap_words) - 4)))
    verdict = "REJECTED (borrows the lecture's own words)" if borrowed else ("REJECTED (too long)" if len(cap_words) > 22 else "ACCEPTED")
    print(json.dumps({"caption": cap, "words": len(cap_words), "borrowed": borrowed, "verdict": verdict}, ensure_ascii=False))
    sys.exit(0)

def verify_caption(crop_path, caption, key):
    """A second, independent look: name every element the caption claims and say
    whether it is actually visible in this crop. The call that wrote the caption
    never judges it."""
    if not caption:
        return {"caption_ok": False, "reason": "no caption"}
    b64v = base64.b64encode(open(crop_path, "rb").read()).decode()
    pv = ("This is a figure cropped from a medical lecture page. A caption was written for it: "
          + json.dumps(caption, ensure_ascii=False) +
          ".\nList every element the caption mentions (a structure, a chamber, a vessel, a valve, an arrow, a direction of flow, a quantity). "
          "For each, say whether it is actually visible in this image. Then say whether the caption adds any claim the image does not show. "
          "Answer as JSON: {\"elements\":[{\"name\":\"...\",\"visible\":true}],\"adds_unsupported_claim\":false,\"verdict\":\"ok|mismatch\"}")
    reqv = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=" + key,
        data=json.dumps({"contents": [{"parts": [{"text": pv}, {"inlineData": {"mimeType": "image/png", "data": b64v}}]}],
                         "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}).encode(),
        headers={"content-type": "application/json"})
    specv = None
    last = ""
    for attempt in range(2):
        try:
            bodyv = json.load(urllib.request.urlopen(reqv, timeout=60))
            specv = json.loads(bodyv["candidates"][0]["content"]["parts"][0]["text"])
            break
        except Exception as e:
            last = str(e)[:80]
    if specv is None:
        return {"caption_ok": False, "reason": "verifier failed: " + last}
    elements = specv.get("elements") or []
    hidden = [e for e in elements if not e.get("visible", True)]
    ok = specv.get("verdict") == "ok" and not hidden and not specv.get("adds_unsupported_claim")
    return {"caption_ok": ok, "elements": elements, "hidden": hidden,
            "adds_unsupported_claim": specv.get("adds_unsupported_claim"), "verdict": specv.get("verdict")}

if sys.argv[1] == "--test-verify":
    key_v = [l.split("=", 1)[1].strip() for l in open("/home/sandbox/rd/.env") if l.startswith("GEMINI_API_KEY=")][0]
    print(json.dumps(verify_caption(sys.argv[2], sys.argv[3], key_v), ensure_ascii=False))
    sys.exit(0)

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

# where the page's text sits, so a paragraph is never mistaken for a picture
text_rows = set()
try:
    bb = subprocess.run(["pdftotext", "-f", str(page), "-l", str(page), "-bbox", pdf, "-"], capture_output=True, text=True).stdout
    import re as _re
    scale = W / (float(_re.search(r'width="([0-9.]+)"', bb).group(1)) if _re.search(r'width="([0-9.]+)"', bb) else W)
    for m in _re.finditer(r'<word xMin="([0-9.]+)" yMin="([0-9.]+)" xMax="([0-9.]+)" yMax="([0-9.]+)"', bb):
        y_a, y_b = float(m.group(2)) * scale, float(m.group(4)) * scale
        for yy in range(int(y_a), int(y_b) + 1):
            text_rows.add(yy)
except Exception:
    pass

cands = []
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
    # a paragraph is a stack of text lines; a picture is not
    rows = list(range(y0, y1))
    text_share = sum(1 for yy in rows if yy in text_rows) / max(1, len(rows))
    if text_share > 0.7:
        continue
    if ratio >= 0.02 and spread >= 0.45:
        cands.append((y0, y1, round(ratio, 3), round(spread, 2), ink))

# the largest block wins; any other figure on the page is left alone on purpose.
# KNOWN LIMIT, not a bug: figures that sit side by side in one band come out together
# (ECG handout page 3: the 12-lead illustration plus the small body beside it). Nothing is
# clipped and the pair reads as one picture, so this is accepted. Splitting on the white
# space between figures would be a separate piece of work; do not treat the combined crop
# as a defect until that exists.
best = max(cands, key=lambda c: (c[1] - c[0]) * c[4]) if cands else None
if len(cands) > 1:
    print("figures on page:", len(cands), "| chosen:", best[0], best[1], "| others left:", [ (c[0], c[1]) for c in cands if c is not best ], file=sys.stderr)

if best is None:
    print(json.dumps({"page": page, "hasFigure": False}))
    sys.exit(0)

y0, y1, ratio, spread = best[0], best[1], best[2], best[3]
pad = 12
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
        # start from the coloured art, then take in the black label layer that
        # belongs to it: ink columns that overlap or sit close to the art, and the
        # ink rows just above and below it. A paragraph of body text is a separate
        # block of columns and stays out.
        cx0, cx1 = min(coloured_cols), max(coloured_cols)
        colink = [0] * W
        for y in range(max(0, y0), min(H, y1), 2):
            base = y * W
            for x in range(W):
                if px[base + x] < 160:
                    colink[x] += 1
        runs2, r2 = [], None
        for x in range(W):
            if colink[x] > 0:
                r2 = [x, x] if r2 is None else [r2[0], x]
            elif r2 is not None:
                runs2.append(tuple(r2)); r2 = None
        if r2 is not None:
            runs2.append(tuple(r2))
        keep = [r for r in runs2 if not (r[1] < cx0 - 45 or r[0] > cx1 + 45)]
        x0 = max(0, (min(r[0] for r in keep) if keep else cx0) - pad)
        x1 = min(W, (max(r[1] for r in keep) if keep else cx1) + pad)
        # rows: extend up and down while the columns carry label ink
        def rowink(y):
            base = y * W
            return sum(1 for x in range(x0, x1, 2) if px[base + x] < 160)
        while y0 > 0 and y0 > best[0] - 90 and rowink(y0 - 1) > 0:
            y0 -= 1
        while y1 < H and y1 < best[1] + 90 and rowink(y1) > 0:
            y1 += 1
        y0 = max(0, y0 - pad); y1 = min(H, y1 + pad)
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

check = verify_caption(crop, spec.get("caption_ar") or "", key)
if not check.get("caption_ok") and str(check.get("reason", "")).startswith("verifier failed"):
    print("caption dropped: verifier unavailable (network), not a content verdict", file=sys.stderr)
if not check.get("caption_ok"):
    spec["caption_rejected_paraphrase"] = spec.get("caption_ar")
    spec["caption_ar"] = ""
spec["caption_check"] = check

result = {"page": page, "hasFigure": True, "box": [x0, y0, x1, y1], "inkRatio": ratio, "colSpread": spread, "slide": slide, "colour": use_colour, **spec}
json.dump(result, open(f"{out}/figure-{page}.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(result, ensure_ascii=False))
