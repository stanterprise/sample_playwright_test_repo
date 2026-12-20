#!/usr/bin/env bash
# Runs 4 shards with verbose reporter logging, using the configured Observer address (grpc.observer.rocks by default).

set -euo pipefail

export STANTERPRISE_GRPC_ENABLED=true
export STANTERPRISE_RUN_ID="${STANTERPRISE_RUN_ID:-$(uuidgen)}"
export STANTERPRISE_TEST_RUN_NAME="${STANTERPRISE_TEST_RUN_NAME:-Sharded Test: $(date)}"
export STANTERPRISE_META_MARKER="${STANTERPRISE_META_MARKER:-test}"
playwright_args=(test "$@")

for i in 1 2 3 4; do
  ACME_PORT=$((3300 + i)) \
  STANTERPRISE_VERBOSE=true \
  npx playwright "${playwright_args[@]}" --shard="$i/4" > "sharded_test_output_${i}.log" 2>&1 &
done

wait
