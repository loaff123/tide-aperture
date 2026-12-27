#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export CAPTURE="${CAPTURE:-preview}"
export OPENBLAS_NUM_THREADS=1
mkdir -p "$CAPTURE"
py="${PYTHON:-python3}"
node cli.mjs
node cli.mjs --json > "$CAPTURE/report.json"
node cli.mjs --verify "$CAPTURE/report.json"
node tests/check.mjs
node tests/bench.mjs > "$CAPTURE/bench.json"
cat "$CAPTURE/bench.json"
node cli.mjs --grid tests/grid.json > "$CAPTURE/grid.json"
"$py" -B tests/reference.py "$CAPTURE/grid.json" > "$CAPTURE/reference.json"
cat "$CAPTURE/reference.json"
"$py" -B tests/replay.py
if [ "${FULL:-0}" = 1 ]; then
 node tests/study.mjs > "$CAPTURE/study.json"
 cmp study.json "$CAPTURE/study.json"
 node tests/hourly.mjs > "$CAPTURE/hourly.json"
 cmp hourly.json "$CAPTURE/hourly.json"
 echo 'Aligned, intact and hourly grid summaries matched.'
fi
if [ "${BROWSER_TESTS:-0}" = 1 ]; then node tests/browser.cjs; fi
