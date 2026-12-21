#!/bin/bash
# Renders a board project to MP4. Music is opt-in: no bed unless asked for.
# usage: scripts/makeboard.sh <projectDir> <out.mp4> [--noaudio | --music [track.mp3]]
set -e
dir=$1; out=$2; mode=$3; track=$4
cd "$dir"
python3 mkrender.py
rm -rf /tmp/frames; mkdir -p /tmp/frames
node /home/sandbox/rd/scripts/boardvideo-capture.mjs "$dir"
if [ "$mode" = "--noaudio" ]; then
  ffmpeg -y -loglevel error -framerate 20 -i /tmp/frames/f%05d.png -c:v libx264 -pix_fmt yuv420p -crf 20 -c:a aac -b:a 192k -ar 44100 -ac 2 "$out"
else
  ffmpeg -y -loglevel error -framerate 20 -i /tmp/frames/f%05d.png -i src/assets/narration-1.mp3 -i src/assets/narration-2.mp3 \
    -filter_complex "[1:a][2:a]concat=n=2:v=0:a=1[a]" -map 0:v -map "[a]" -c:v libx264 -pix_fmt yuv420p -crf 20 -c:a aac -b:a 192k -ar 44100 -ac 2 -shortest "$out"
  if [ "$mode" = "--music" ]; then
    bash /home/sandbox/rd/scripts/mixmusic.sh "$out" "${out%.mp4}-music.mp4" "$track"
  fi
fi
ls -l "$out"
