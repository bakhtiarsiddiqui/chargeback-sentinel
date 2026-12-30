#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
work="${1:-$PWD/build/tom}"
mkdir -p "$work"
work="$(cd "$work" && pwd -P)"
unset TOM_MERCHANT_ORIGIN
TOM_QA=1 desktop/build.sh "$work" "$work/Test.app"
i=0
for phrase in 'Hey Tom' 'Hey Tom give me a monthly summary of my transactions' \
    'Hey Tom give me this weeks transaction summary' 'Hey Tom what evidence am I missing' \
    'Hey Tom stop listening' 'What is the weather today' 'Hey Tom why was this payment disputed'; do
  i=$((i+1))
  say -v Samantha -r 148 -o "$work/test$i.aiff" "$phrase"
  afconvert -f WAVE -d LEI16@48000 "$work/test$i.aiff" "$work/test$i.wav"
done
"$work/Test.app/Contents/MacOS/Tom" "$work"
