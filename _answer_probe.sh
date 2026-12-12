#!/bin/bash
B=https://recall-dose-e9im.vercel.app
SID=$(python3 -c "import json;d=json.load(open('/tmp/rd2_session.json'));print(d['session']['id'])")
QID=$(python3 -c "import json;d=json.load(open('/tmp/rd2_session.json'));print(d['questions'][0]['id'])")
OID=$(python3 -c "import json;d=json.load(open('/tmp/rd2_session.json'));print(d['questions'][0]['options'][0]['id'])")
echo "session=$SID"
curl -s -b /tmp/rd2.txt -X POST "$B/api/recall/session/$SID/answer" \
  -H "Content-Type: application/json" \
  -H "Origin: $B" \
  -d "{\"sessionId\":\"$SID\",\"questionId\":\"$QID\",\"selectedOptionId\":\"$OID\"}" | head -c 600
echo
