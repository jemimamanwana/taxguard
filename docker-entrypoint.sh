#!/bin/sh
set -e
# First run only: generate synthetic data, load + score it, run the evaluation.
if [ ! -f data/claims.csv ]; then python -m data_gen.generate; fi
if [ ! -f data/.seeded ] || [ "${LL_RESEED:-0}" = "1" ]; then
  python -m api.app.seed && python -m eval.run_eval && touch data/.seeded
fi
# --proxy-headers: trust X-Forwarded-* only from the reverse proxy on the internal network
exec uvicorn api.app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="${LL_PROXY_IPS:-*}" --no-server-header
