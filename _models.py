import json, os, subprocess

key_path = "/home/sandbox/.vault/google-ai-studio-gemini-api-key-0008b7/password"
key = open(key_path).read().strip()

models = ["gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3-flash-preview"]
body = json.dumps({"contents": [{"parts": [{"text": "Reply with exactly: OK"}]}]})

for model in models:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    out = subprocess.run(
        ["curl", "-s", "-X", "POST", url, "-H", "Content-Type: application/json",
         "-H", f"x-goog-api-key: {key}", "-d", body],
        capture_output=True, text=True,
    ).stdout
    try:
        data = json.loads(out)
        text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text", "")
        err = data.get("error", {}).get("message", "")
        print(f"{model}: {text.strip()[:40] or err[:80]}")
    except Exception as exc:
        print(f"{model}: parse error {exc}")
