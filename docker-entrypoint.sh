#!/bin/sh
set -e
# Synthetic data files (deterministic, fixed seed): regenerated if the container's disk was wiped.
if [ ! -f data/claims.csv ]; then python -m data_gen.generate; fi
# Load + score into the database only when it is empty, so a hosted database (e.g. Supabase) survives restarts.
# Set LL_RESEED=1 to rebuild it from scratch.
if [ "${LL_RESEED:-0}" = "1" ]; then
  python -m api.app.seed
else
  python -m api.app.seed --if-empty
fi
# Evaluation charts and metrics for the Evidence & evaluation page (local files, rebuilt if missing).
if [ ! -f eval/output/results.json ]; then python -m eval.run_eval || echo "evaluation skipped"; fi
# --proxy-headers: trust X-Forwarded-* from the reverse proxy in front of the app.
# PORT lets hosts such as Hugging Face Spaces choose the port (default 8000).
exec uvicorn api.app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="${LL_PROXY_IPS:-*}" --no-server-header
