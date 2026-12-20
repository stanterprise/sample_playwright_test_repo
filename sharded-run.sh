#!/usr/bin/env bash
# Runs 12 shards in parallel against a local Observer; each shard serves its own Acme Shop.

set -euo pipefail

export STANTERPRISE_GRPC_ENABLED=true
export STANTERPRISE_RUN_ID="${STANTERPRISE_RUN_ID:-$(uuidgen)}"
export STANTERPRISE_INGESTION_AUTH_KEY="${STANTERPRISE_INGESTION_AUTH_KEY:-test-test-test-test-test-test-test}"
export STANTERPRISE_TEST_RUN_NAME="${STANTERPRISE_TEST_RUN_NAME:-Sharded Test: $(date)}"
export STANTERPRISE_META_MARKER="${STANTERPRISE_META_MARKER:-test}"
playwright_args=(test "$@")

for i in $(seq 1 12); do
    ACME_PORT=$((3200 + i)) \
    STANTERPRISE_GRPC_HOST=localhost \
    STANTERPRISE_GRPC_TLS=false \
    npx playwright "${playwright_args[@]}" --shard="$i/12" > "sharded_test_output_${i}.log" 2>&1 &
done

wait
