#!/usr/bin/env bash
# Video tutorials: record them with Playwright, then convert each recording
# into docs/videos/<name>.mp4 (H.264) and a preview picture docs/videos/<name>.jpg
# (one frame with a play button, made by dev/docs-video-thumb.py).
#
#   bash dev/docs-videos.sh            record all, then convert
#   bash dev/docs-videos.sh v3-manual-route v6-phone   only these
#   NO_RECORD=1 bash dev/docs-videos.sh   convert the last recordings again
#
# Needs: npx playwright (with its ffmpeg: `npx playwright install ffmpeg`),
# ffmpeg and python3 on PATH. Each recording is trimmed to the marks the spec
# writes to test-results/docs-videos-clips/<name>.json.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLIPS="$ROOT/test-results/docs-videos-clips"   # marks + a copy of each recording
OUT="$ROOT/docs/videos"
MAX=$((3 * 1024 * 1024))   # 3 MB per file
cd "$ROOT"
mkdir -p "$OUT"

if [ -z "${NO_RECORD:-}" ]; then
  [ $# -gt 0 ] || rm -rf "$CLIPS"
  if [ $# -gt 0 ]; then
    grep="$(IFS='|'; echo "$*")"
    npx playwright test --config dev/docs-videos.config.js -g "$grep"
  else
    npx playwright test --config dev/docs-videos.config.js
  fi
  # keep each new recording next to its marks (the next run empties test-results/docs-videos)
  for f in "$CLIPS"/*.json; do
    v="$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["video"])' "$f")"
    if [ -f "$v" ]; then cp "$v" "${f%.json}.webm"; fi
  done
fi

names=("$@")
if [ ${#names[@]} -eq 0 ]; then
  for f in "$CLIPS"/*.json; do names+=("$(basename "$f" .json)"); done
fi

field() { python3 -I -c 'import json,sys; v=json.load(open(sys.argv[1]))[sys.argv[2]]; print("" if v is None else v)' "$1" "$2"; }
size() { stat -c %s "$1"; }

for name in "${names[@]}"; do
  meta="$CLIPS/$name.json"
  [ -f "$meta" ] || { echo "no recording for $name" >&2; exit 1; }
  video="${meta%.json}.webm"; start="$(field "$meta" start)"; end="$(field "$meta" end)"
  project="$(field "$meta" project)"; status="$(field "$meta" status)"
  [ "$status" = "passed" ] || { echo "$name: the test did not pass ($status)" >&2; exit 1; }
  # start a little after the mark (the video's clock starts just before the
  # test's), end a little after the last mark
  ss="$(python3 -I -c "print(round($start + 0.15, 2))")"
  to="$(python3 -I -c "print(round($end + 0.3, 2))")"
  if [ "$project" = "phone" ]; then width=390; else width=960; fi

  mp4="$OUT/$name.mp4"; jpg="$OUT/$name.jpg"
  for crf in 28 31 34; do
    ffmpeg -v error -y -ss "$ss" -to "$to" -i "$video" -an \
      -c:v libx264 -preset slow -crf "$crf" -pix_fmt yuv420p -movflags +faststart \
      -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" "$mp4"
    [ "$(size "$mp4")" -le $MAX ] && break
  done

  python3 -I "$ROOT/dev/docs-video-thumb.py" "$mp4" "$jpg" 0.7 "$width" >/dev/null

  dur="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$mp4")"
  printf '%-18s %6.1f s  mp4 %5d KB  jpg %4d KB\n' "$name" "$dur" $(( $(size "$mp4") / 1024 )) $(( $(size "$jpg") / 1024 ))
done
