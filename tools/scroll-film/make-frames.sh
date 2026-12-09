#!/usr/bin/env bash
# make-frames.sh <video> <section> [frames]
#
# Cuts a video into scroll-film frames for the Sarvadhara home page.
#   desktop:  <site>/assets/scroll/<section>/frames/f001.webp ... (1140px wide, ~170 frames)
#   mobile:   <site>/assets/scroll/<section>/m/f001.webp ...      (540px wide, half as many frames)
# and records both counts in <site>/assets/scroll/config.json.
#
# Environment (all optional):
#   SITE=/path/to/site/repo   default /workspace/scroll-hero/site
#   CROP=w:h:x:y              default 1140:627:0:0  (removes the "Grok" watermark in the bottom-right
#                              of 1280x704 clips; use CROP=iw:ih:0:0 for a clean video)
#   TRIM_END=secs             only use the first <secs> of the video (e.g. to drop burned-in text at the end)
#   QD=72  QM=68              WebP quality for desktop / mobile frames
set -euo pipefail
[ $# -ge 2 ] || { echo "usage: $0 <video> <section> [frames]" >&2; exit 1; }
VIDEO="$1"; SECTION="$2"; N="${3:-170}"
SITE="${SITE:-/workspace/scroll-hero/site}"
CROP="${CROP:-1140:627:0:0}"
QD="${QD:-72}"; QM="${QM:-68}"
OUT="$SITE/assets/scroll/$SECTION"
[ -f "$VIDEO" ] || { echo "no such video: $VIDEO" >&2; exit 1; }
command -v ffmpeg >/dev/null || { echo "ffmpeg is required" >&2; exit 1; }

DUR=${TRIM_END:-$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$VIDEO")}
FPS_D=$(python3 -c "print($N/$DUR)")
NM=$(( N / 2 ))
FPS_M=$(python3 -c "print($NM/$DUR)")

rm -rf "$OUT"; mkdir -p "$OUT/frames" "$OUT/m"
ffmpeg -v error -y -t "$DUR" -i "$VIDEO" -an -vf "crop=$CROP,fps=$FPS_D,scale=1140:-2:flags=lanczos" \
  -c:v libwebp -quality "$QD" -compression_level 6 -start_number 1 "$OUT/frames/f%03d.webp"
ffmpeg -v error -y -t "$DUR" -i "$VIDEO" -an -vf "crop=$CROP,fps=$FPS_M,scale=540:-2:flags=lanczos" \
  -c:v libwebp -quality "$QM" -compression_level 6 -start_number 1 "$OUT/m/f%03d.webp"

CD=$(ls "$OUT/frames" | wc -l); CM=$(ls "$OUT/m" | wc -l)
python3 - "$SITE/assets/scroll/config.json" "$SECTION" "$CD" "$CM" <<'PY'
import json, sys, os
p, sec, cd, cm = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
cfg = json.load(open(p)) if os.path.exists(p) else {"ext": "webp", "sections": {}}
cfg.setdefault("sections", {})[sec] = {"frames": cd, "mobile": cm}
json.dump(cfg, open(p, "w"), indent=2); open(p, "a").write("\n")
PY
echo "$SECTION: $CD desktop frames ($(du -sh "$OUT/frames" | cut -f1)), $CM mobile frames ($(du -sh "$OUT/m" | cut -f1))"
echo "Panel order and text live in index.html; this script only handles frames and config.json."
