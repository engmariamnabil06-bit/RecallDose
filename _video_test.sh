#!/bin/bash
cd /home/sandbox/work/recall || exit 1
export GEMINI_API_KEY="$(cat /home/sandbox/.vault/google-ai-studio-gemini-api-key-0008b7/password)"
mkdir -p study-data/videos
node server/video/explainer.mjs \
  --notes-file _notes_acs.txt \
  --topic "متلازمة الشريان التاجي الحادة" \
  --out study-data/videos/acs-ar.mp4 2>&1 | tail -6
