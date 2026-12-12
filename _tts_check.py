import json, base64, subprocess, os, sys

key = open("/home/sandbox/.vault/google-ai-studio-gemini-api-key-0008b7/password").read().strip()
text = "في حالة احتشاء عضلة القلب السفلي مع انخفاض ضغط الدم، نتجنب النترات ونعطي سوائل."
body = json.dumps({
    "contents": [{"parts": [{"text": text}]}],
    "generationConfig": {
        "responseModalities": ["AUDIO"],
        "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Kore"}}},
    },
})
for model in ["gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    out = subprocess.run(
        ["curl", "-s", "-X", "POST", url, "-H", "Content-Type: application/json",
         "-H", f"x-goog-api-key: {key}", "-d", body],
        capture_output=True, text=True).stdout
    try:
        data = json.loads(out)
        if "error" in data:
            print(model, "ERROR", data["error"].get("message", "")[:120])
            continue
        part = data["candidates"][0]["content"]["parts"][0]
        inline = part.get("inlineData") or part.get("inline_data")
        if not inline:
            print(model, "no audio", list(part.keys()))
            continue
        mime = inline.get("mimeType") or inline.get("mime_type")
        pcm = base64.b64decode(inline["data"])
        raw = f"/tmp/tts_{model}.pcm"
        open(raw, "wb").write(pcm)
        wav = f"/tmp/tts_{model}.wav"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1",
                        "-i", raw, wav], check=True)
        dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of",
                              "csv=p=0", wav], capture_output=True, text=True).stdout.strip()
        print(model, "OK", mime, "bytes", len(pcm), "seconds", dur)
    except Exception as exc:
        print(model, "parse fail", exc, out[:200])
