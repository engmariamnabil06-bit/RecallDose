#!/bin/bash
# Music bed under a board video, ducked by the narration.
# usage: scripts/mixmusic.sh <in.mp4> <out.mp4> [track.mp3]
# The track and every mix setting live in config/music.json: swapping a bed is an edit there.
set -e
in=$1; out=$2; override=$3
C=/home/sandbox/rd/config/music.json
enabled=$(jq -r '.enabled // true' "$C")
track=${override:-$(jq -r .track "$C")}
if [ "$enabled" != "true" ] || [ -z "$track" ] || [ "$track" = "none" ]; then
  # no bed: keep the narration exactly as it is, only the encode is normalised
  ffmpeg -y -loglevel error -i "$in" -map 0:v -map 0:a -c:v copy -c:a aac -b:a 192k -ar 44100 -ac 2 "$out"
  echo "no music bed: passed through with narration only"
  exit 0
fi
dir=$(jq -r .trackDir "$C")
I=$(jq -r .loudnessLufs "$C"); TP=$(jq -r .truePeakDb "$C"); trim=$(jq -r .trim "$C")
fin=$(jq -r .fadeInMs "$C"); fout=$(jq -r .fadeOutMs "$C")
th=$(jq -r .ducking.threshold "$C"); ra=$(jq -r .ducking.ratio "$C")
at=$(jq -r .ducking.attack "$C"); re=$(jq -r .ducking.release "$C")
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
fo=$(awk -v d="$dur" -v f="$fout" 'BEGIN{printf "%.2f", d - f/1000}')
fis=$(awk -v f="$fin" 'BEGIN{printf "%.2f", f/1000}')
ffmpeg -y -loglevel error -i "$in" -stream_loop -1 -i "$dir/$track" -filter_complex \
"[1:a]atrim=0:${dur},loudnorm=I=${I}:TP=${TP}:LRA=7,aresample=44100,aformat=channel_layouts=stereo,volume=${trim},afade=t=in:st=0:d=${fis},afade=t=out:st=${fo}:d=${fis}[mus];\
[mus][0:a]sidechaincompress=threshold=${th}:ratio=${ra}:attack=${at}:release=${re}[duck];\
[0:a]aresample=44100,aformat=channel_layouts=stereo[nar];[nar][duck]amix=inputs=2:duration=first:normalize=0[a]" \
-map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -ar 44100 -ac 2 -shortest "$out"
echo "mixed $track | bed ${I} LUFS TP ${TP} | duck th=${th} ratio=${ra} attack=${at} release=${re} | fades ${fin}/${fout}ms"
