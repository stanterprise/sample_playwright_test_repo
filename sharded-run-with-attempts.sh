#!/usr/bin/env bash
# Reports two concurrent executions of the same 4 shards into one Observer run (local Observer).

set -euo pipefail

export STANTERPRISE_GRPC_ENABLED=true
export STANTERPRISE_RUN_ID="${STANTERPRISE_RUN_ID:-$(uuidgen)}"
export STANTERPRISE_TEST_RUN_NAME="${STANTERPRISE_TEST_RUN_NAME:-Sharded Test: $(date)}"
export STANTERPRISE_META_MARKER="${STANTERPRISE_META_MARKER:-test}"
playwright_args=(test "$@")

for attempt in 1 2; do
    for i in 1 2 3 4; do
        ACME_PORT=$((3100 + attempt * 100 + i)) \
        STANTERPRISE_GRPC_HOST=localhost \
        STANTERPRISE_GRPC_TLS=false \
        npx playwright "${playwright_args[@]}" --shard="$i/4" > "sharded_test_output_${attempt}_${i}.log" 2>&1 &
    done
done

wait
