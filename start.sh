#!/bin/bash
set -eu
python -m uvicorn src.ml.service:app --host 127.0.0.1 --port 8000 --limit-concurrency 24 &
ml=$!
node src/server/server.js &
api=$!
trap 'kill "$api" "$ml" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
wait -n
exit 1
