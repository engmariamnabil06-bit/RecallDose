#!/bin/bash
B=https://recall-dose-e9im.vercel.app
J=/tmp/rd2.txt
rm -f $J
EMAIL="recall.$(date +%s)@recalldose-test.com"
curl -s -c $J -b $J -X POST "$B/api/auth/register" -H "Content-Type: application/json" \
  -d "{\"firstName\":\"Sara\",\"lastName\":\"Hassan\",\"email\":\"$EMAIL\",\"password\":\"TestPass12345\",\"university\":\"Cairo University\",\"faculty\":\"Medicine\",\"year\":\"4\",\"specialization\":\"Internal medicine\"}" | head -c 160
echo
echo "== start session"
SESSION=$(curl -s -b $J -X POST "$B/api/recall/session" -H "Content-Type: application/json" -d '{"limit":1}')
echo "$SESSION" | head -c 700
echo
echo "$EMAIL" > /tmp/rd2_email.txt
echo "$SESSION" > /tmp/rd2_session.json
