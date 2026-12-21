# Observer ingestion workloads

These are real Playwright tests using the published Stanterprise reporter, not
direct synthetic gRPC calls. They require **no browser**, external website, or
application actions: the target is Observer's ingestion, persistence and eventual
API/UI representation of large step trees. Normal `playwright.config.ts` and the
existing workflow do not discover this directory.

## Suites

| Suite | Tests | Ordinary steps/test | Heavy tests | Maximum heavy depth | Total user steps | Step begin/end events |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| `smoke` | 4 | 25 / 50 / 75 / 100 | 0 | 30 (smoke) | 250 | 500 |
| `projected` | 3,000 | 5 / 10 / 15 / 20 | 4 | 30 | 87,450 | 174,900 |
| `stress` | 6,000 | 5 / 10 / 15 / 20 | 8 | 60 | 174,900 | 349,800 |

These are **short mixed workloads**, replacing the earlier all-heavy soak suites.
Test cardinality is preserved for API/UI scale testing, but **not every test has
5,000-20,000 steps anymore**. Projected has one heavy case at each of 5,000,
10,000, 15,000 and 20,000 steps; stress has two of each. Heavy depths are
1 / 5 / 15 / 30 for projected and 1 / 10 / 30 / 60 for stress. Ordinary depths
are 1 / 2 / 3 / 5 and 1 / 3 / 5 / 10, respectively.

Heavy cases are spread through the campaign, one per default projected job and
two per stress job. Each stress job gets 25,000 heavy steps in total. Use the
`@heavy` tag or `load.kind=heavy` annotation to find them in the inventory/UI.

Parent steps count toward the budget; all `test.step` begin/end callbacks are
counted independently. Playwright's automatic hook steps are additional and
recorded separately. Including lifecycle events but excluding automatic hooks,
the profiles send at least **181,140 / 362,280 reporter events**, down from
75 / 150 million step events alone. There are no retries, intentional failures,
attachments, screenshots, traces, HTML reports or full step-tree JSON artifacts.

Spec registration is deterministic and compact: no thousands of generated source
files are needed. Titles/tags identify the profile, case, step budget and depth;
annotations carry the expected values. Steps have unique ordinal titles and are
awaited sequentially, forming repeated nested chains (with a shorter final chain
when necessary). Depth 1 stresses wide lists; deeper tiers stress ancestry.

## Run through GitHub Actions

1. Commit and push these changes to `stanterprise/sample_test_repo`. GitHub must
   know the **Observer workload** workflow on the default branch before it can be
   dispatched through the UI/CLI; select the desired ref once it is registered.
2. Set the existing repository secret `STANTERPRISE_INGESTION_AUTH_KEY`.
   The workflow targets `grpc.observer.rocks:443` using TLS, for the test instance
   at <https://observer.rocks>. It never prints the key.
3. Dispatch **Observer workload** with `suite=smoke` first. This exercises the
   entire reporter/transport path, unlike an offline validation.
4. Dispatch `projected`, then `stress` separately, selecting
   `confirm_large_load=true`. `jobs=auto` creates **four jobs** for either suite
   (one for smoke), and `parallel_jobs=4` starts all four together, subject to
   your account's runner quota. `workers=2` controls
   local test generation (allowed: 1, 2, 4).

Example (these commands **launch real load**, not a dry run):

```bash
gh workflow run observer-load.yml --repo stanterprise/sample_test_repo \
  --ref <branch> -f suite=smoke

gh workflow run observer-load.yml --repo stanterprise/sample_test_repo \
  --ref <branch> -f suite=projected -f jobs=auto \
  -f parallel_jobs=4 -f workers=2 -f confirm_large_load=true

gh workflow run observer-load.yml --repo stanterprise/sample_test_repo \
  --ref <branch> -f suite=stress -f jobs=auto \
  -f parallel_jobs=4 -f workers=2 -f confirm_large_load=true
```

The workflow is manual-only, serialized against other runs of this workflow,
and does not cancel an active campaign when another is dispatched. Other
workflows/users can still send traffic. Matrix jobs do not cancel each other on
failure, so partial evidence is retained. Cancel the workflow explicitly if the
instance is being overwhelmed.

### Completion and measured duration

The runner has **no elapsed-time deadline for a batch or job**. It waits for
each batch's reporter queue to drain before starting the next batch, rather
than truncating delivery to meet a one-hour target. Batch artifacts retain
`startedAt`, `finishedAt` and `elapsedMs`, including reporter drain; compare
these with `generationDurationMs` to assess actual reporting time.

GitHub-hosted load jobs use the platform's **six-hour maximum** (`360` minutes),
not an unlimited execution time. Preparation and summary jobs retain their
five-minute limits. For longer runs, increase the job count to split work or
run the batch runner outside GitHub-hosted Actions. Runner availability, RPC
latency and downstream processing determine completion time; there is no
one-hour guarantee.

The three-minute Playwright timeout per test and 30-second deadline per gRPC
attempt remain: these detect stuck test generation or transport failures, not
the duration of draining a healthy reporter queue. Delivery errors and explicit
cancellation still stop the child process; forced shutdown follows after
10 seconds if necessary. Failure, cancellation or the platform limit means
**incomplete**, never a successful truncated workload.

The suites still create 3,000/6,000 tests and substantial step trees; ensure
storage/retention is provisioned. These scripts never delete Observer data.

Reporter 1.2.0 sends **one RPC at a time per Playwright process** and its queue
has no backpressure. Increasing Playwright workers does not increase its RPC
concurrency. Approximate source capacity is concurrent jobs / RPC round-trip
seconds. For example, four jobs at 20 ms can only offer about 200 events/s; such a
run cannot demonstrate 1,000 events/s processor capacity. Monitor actual
ingestion/processing rates and increase simultaneous jobs if needed.

## Why 25-test batches?

One long reporter process retains both Playwright's step objects and queued
protobuf messages. Each process now runs **25 tests** (four for smoke), with at
most one heavy case and **20,500 user steps**. This reduces process startup
overhead while retaining a smaller memory bound than the old all-heavy batches.
It fully drains the reporter before the next process starts; no cases are
discarded or sampled at runtime.

- Playwright `--shard` identifies **logical batches**, not GHA jobs: projected
  has 120 shards, stress 240. The four GHA jobs run 30/60 batches each, with
  disjoint round-robin assignments.
- All jobs/batches share `load-<suite>-<repository id>-<workflow run id>`, which
  stays the same across GHA re-runs. Each batch has its own execution ID
  (`<run id>-attempt-<n>-batch-<b>`) and sends normal `run.start`/`run.end`
  events with the correct total logical-shard count.
- Workflow markers include `language=typescript` and `framework=playwright`.
- Observer should show **one logical run** with 3,000 or 6,000 tests and many
  executions/shards, not hundreds of unrelated runs.
- Re-runs report into the same Observer run as new executions. **Re-run failed
  jobs** completes a partially delivered run, but the GHA completeness check only
  counts the current attempt's artifacts, so it will fail. **Re-run all jobs**
  passes that check but sends every test a second time.
- This tests repeated shard finalization while other shards are active. It
  **does not** benchmark one enormous 3,000-test `run.start` payload or one
  uninterrupted reporter process. Do not compare its wall rate directly to a
  processor-only benchmark.

## Artifacts and later analysis

Artifacts are retained for seven days:

- `load-manifest-*`: exact case inventory, budgets, depths, total tests/steps.
- `load-job-*`: `job-NNN/summary.json` with batch timings (including queue drain),
  execution IDs and per-test results; `batch-NNNN/counts.json` with actual
  Playwright IDs, begin/end counts, maximum depth, status and generation duration;
  `playwright.log` with transport diagnostics.
- `load-campaign-*`: `campaign.json`, written only after all jobs, logical batches,
  cases and counts are present exactly once. The GHA summary includes the run ID
  and an average **source** event rate, including startup and queued job gaps.

Known reporter delivery errors cause a nonzero job result, even though the
published reporter itself can swallow them. Missing counts, empty shards,
duplicate cases, wrong depth/count, test failure, cancellation or incomplete
reporter shutdown also fail validation. This checking is tied to the pinned reporter
1.2.0; `npm run load:verify` exercises successful drain and authentication failure
using an isolated loopback gRPC server.

A green workflow establishes complete generation and reporting without detected
transport errors, **not** durable processing correctness. After ingestion ends:

1. Wait for the Observer processor backlog to drain; record ingestion/processor
   event rates, pending messages, retries/DLQ, CPU/RSS and database pool/load.
2. Find the run by its ID or the `observer-load-projected` / `observer-load-stress`
   marker (also `suite=load`, `profile=<suite>`); `WORKFLOW_URL` links back to GHA.
3. Use the API's pagination to compare every test/attempt against the manifest
   and actual Playwright IDs. Expect 3,000/6,000 passing tests, retry index 0,
   matching step counts/depth, no stuck running executions and coherent stats.
   Account for automatic hook steps using `begins`/`ends`, not only `userEnds`.
4. In the web UI inspect shallow/wide, medium and deepest cases, expand nested
   branches and verify titles, parent links, completion state, pagination and
   responsiveness. This suite produces that data; it does not automate UI checks.

## Local/offline verification

Node.js 24 and `npm ci` are sufficient; no browser install is needed.

```bash
npm run load:plan -- --suite=projected
npm run load:plan -- --suite=stress --out=load-results/stress-plan
npm run load:verify
npm run load:run -- --suite=smoke --out=load-results/local-smoke

# Execute batches containing the largest/deepest cases WITHOUT reporting:
npm run load:run -- --suite=projected --batch=94 --out=load-results/projected-check
npm run load:run -- --suite=stress --batch=94 --out=load-results/stress-check

# Enumerate all test definitions without generating steps or sending events:
OBSERVER_LOAD_SUITE=projected npx playwright test -c playwright.load.config.ts --list --reporter=list
```

Reporting is **off by default**, even if normal reporter environment variables
are present. Only `load:run -- --report` enables it; live execution additionally
requires explicit gRPC address and auth key. Offline `--batch` cannot be combined
with `--report`. Use fresh output directories to avoid mixing campaigns.
