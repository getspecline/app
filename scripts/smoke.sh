#!/usr/bin/env bash
# Checks a running specline at $1 (default http://localhost:3000): healthy, serves the web app,
# signs a person up and knows them.
set -euo pipefail
base="${1:-http://localhost:3000}"
for _ in $(seq 60); do curl -fs "$base/healthz" >/dev/null && break; sleep 1; done
curl -fs "$base/healthz" | grep -q ok
# The app is served for client routes only to requests that accept HTML, as browsers do.
curl -fs -H "accept: text/html" "$base/some/client/route" | grep -qi "<!doctype html>"
jar="$(mktemp)"
trap 'rm -f "$jar"' EXIT
curl -fs -c "$jar" -H "content-type: application/json" -H "origin: $base" \
  -d '{"email":"smoke@example.com","password":"correct horse battery","name":"Smoke"}' \
  "$base/api/auth/sign-up/email" >/dev/null
curl -fs -b "$jar" "$base/api/me" | grep -q smoke@example.com
echo "smoke ok: $base"
