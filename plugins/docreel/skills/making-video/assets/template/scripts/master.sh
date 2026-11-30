#!/bin/sh
# 書き出した動画の音量を YouTube 向けにそろえる（映像はそのままコピー）。
#   npm run master -- <入力.mp4> <出力.mp4>（npm run render が、書き出したままの out/<slug>.render.mp4 から out/<slug>.mp4 を作るときに使う）
# 統合ラウドネスを測り（ebur128）、-15 LUFS になる一定の利得をかけ、ピークをリミッタで -2.5 dBFS に抑える。
# AAC にするとピークが少し持ち上がるので、仕上がりのトゥルーピークは -2 dBFS 前後（目標の -1.5 dBTP より下）。
# 読み上げだけの音声なので一定の利得で足りる。loudnorm の 2 パス（内部で 192kHz に上げる）より 3 倍ほど速い。
set -eu
IN="${1:?使い方: npm run master -- <入力.mp4> <出力.mp4>}"; OUT="${2:?使い方: npm run master -- <入力.mp4> <出力.mp4>}"
TARGET_I=-15
LIMIT_DB=-2.5
I=$(ffmpeg -hide_banner -nostats -i "$IN" -vn -af ebur128 -f null - 2>&1 | awk '/Summary:/{s=1} s && $1=="I:"{print $2; exit}')
case "$I" in
  ''|-inf|inf|nan) echo "音声の大きさを測れませんでした（無音か、音声がありません）: $IN" >&2; exit 1 ;;
esac
GAIN=$(awk -v t="$TARGET_I" -v i="$I" 'BEGIN{printf "%.2f", t - i}')
LIMIT=$(awk -v d="$LIMIT_DB" 'BEGIN{printf "%.5f", 10 ^ (d / 20)}')
ffmpeg -hide_banner -v error -y -i "$IN" -c:v copy \
  -af "volume=${GAIN}dB,alimiter=limit=${LIMIT}:level=disabled:attack=5:release=50:latency=1" \
  -ar 48000 -c:a aac -b:a 192k -movflags +faststart "$OUT"
echo "音量: 測った値 ${I} LUFS → 利得 ${GAIN} dB"
ffmpeg -hide_banner -nostats -i "$OUT" -vn -af ebur128=peak=true -f null - 2>&1 | grep -A20 'Summary:' | grep -E ' I:| Peak:'
