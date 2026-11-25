#!/usr/bin/env bash
# Video tutorials: record them with Playwright, then convert each recording
# into docs/videos/<name>.mp4 (H.264) and docs/videos/<name>.gif.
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
  if [ "$project" = "phone" ]; then width=300; else width=720; fi

  mp4="$OUT/$name.mp4"; gif="$OUT/$name.gif"
  for crf in 28 31 34; do
    ffmpeg -v error -y -ss "$ss" -to "$to" -i "$video" -an \
      -c:v libx264 -preset slow -crf "$crf" -pix_fmt yuv420p -movflags +faststart \
      -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" "$mp4"
    [ "$(size "$mp4")" -le $MAX ] && break
  done

  # smallest step down first: fewer colours, then fewer frames per second
  for try in 10:256 10:128 8:128 8:96 8:64 6:64 5:48; do
    fps="${try%:*}"; colors="${try#*:}"
    ffmpeg -v error -y -ss "$ss" -to "$to" -i "$video" \
      -vf "fps=$fps,scale=$width:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=$colors:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
      -loop 0 "$gif"
    [ "$(size "$gif")" -le $MAX ] && break
  done

  dur="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$mp4")"
  printf '%-18s %6.1f s  mp4 %5d KB  gif %5d KB (%s fps, %s colours)\n' "$name" "$dur" $(( $(size "$mp4") / 1024 )) $(( $(size "$gif") / 1024 )) "$fps" "$colors"
done
