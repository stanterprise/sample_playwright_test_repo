# Observer sample test repository

A Playwright TypeScript project that shows how to report to
[Observer](https://observer.rocks) with `@stanterprise/playwright-reporter`. It has three uses:

| Purpose | What runs | When | Pass criteria |
| --- | --- | --- | --- |
| **Demo data** | Lifelike suite with chaos, reported to `grpc.observer.rocks` | [Lifelike suite](.github/workflows/lifelike.yml) at 06:17 and 18:17 UTC | No problems outside chaos-tagged tests, every planned test reported, reporter delivered |
| **Lifelike testbed** | The same suite, on demand, with or without chaos | Manual dispatch or locally | Same as above; with chaos off, every test must pass |
| **Performance** | [Observer workload suites](workloads/observer-load/README.md) (up to 6,000 tests / 349,800 step events) | [Observer workload](.github/workflows/observer-load.yml), manual dispatch only | Every planned test and step was delivered |

Pull requests run [CI](.github/workflows/ci.yml): type checks, the verifier and
workload unit tests, and the lifelike suite with chaos off (no Observer reporting).

## Quick start

Use Node.js 24.

```bash
npm ci
npx playwright install --with-deps chromium firefox webkit
npm test                 # lifelike suite with chaos (results stay local)
npm run test:stable      # chaos off: everything should pass
npm run test:report      # open the HTML report
npm run app              # browse the app under test at http://localhost:3100
```

Local runs never contact Observer unless you opt in (see [Reporting to Observer](#reporting-to-observer)).

## The app under test: Acme Shop

[app/server.mjs](app/server.mjs) is a dependency-free outdoor gear shop with a REST API, served
automatically by Playwright's `webServer` (port `ACME_PORT`, default 3100). Its state lives in
memory, so every run starts from the same seed. It provides sign-in, catalog search and filters,
cart, checkout with shipping rules, asynchronously confirmed orders, refunds, CSV exports,
profile photos, an admin console and an API with bearer tokens.

| Seeded account | Password | Role |
| --- | --- | --- |
| `casey@acme.test` | `demo-pass` | shopper |
| `ada@acme.test` | `admin-pass` | admin |

Tests create their own shoppers with a per-run e-mail suffix; the `cleanup` teardown project
deletes them. Requests with `x-simulate-fault: 1` or `x-simulate-latency: <ms>` make the API fail or slow down.

ACME-142 is a deliberate bug: partial refunds are rounded down to whole dollars. Tests that
cover it are marked `test.fail()` and stay green until it is fixed.

## Lifelike suite

```
tests/
  setup/        app.setup.ts (health check, admin sign-in → .auth/admin.json), cleanup.teardown.ts
  e2e/          auth, catalog, cart, checkout, orders, profile, admin, network,
                accessibility, mobile, showcase, chaos/flaky, chaos/unstable
  api/          catalog, auth, orders, resilience
  support/      fixtures, custom matchers, page objects, chaos helpers, test data
```

Projects: `setup` → `chromium` (all e2e except `@mobile`), `firefox` and `webkit` (`@cross-browser`),
`mobile-chrome` (Pixel 7, `@mobile`), `api` (request-only), then `cleanup`.

### Scenario coverage

- **Organization:** nested `describe`, `describe.serial`, `describe.configure`, tags on
  describes and tests, annotations (owner, issue), `test.step` with nesting, `box`, `timeout` and `test.step.skip`.
- **Outcomes:** pass, retry-then-pass (flaky), fail, `test.fail` (expected failure and
  unexpected pass), `test.skip` (static, conditional, runtime), `test.fixme`, `test.slow`.
- **Fixtures:** worker-scoped accounts, auto fixtures, option fixtures with `test.use`, overridden
  `storageState`, setup/teardown projects with saved authentication, page objects.
- **Assertions:** web-first assertions, `expect.soft`, `expect.poll`, `toPass`, custom
  matchers (`toBeOrderId`, `toShowAmount`), ARIA snapshots, `toBeOK`.
- **Browser features:** dialogs, popups and new tabs, downloads, file uploads, iframes, keyboard and
  mouse input, the `page.clock` API, geolocation and permissions, clipboard, locale and timezone,
  `addInitScript`, `evaluate`, console and page-error capture, mobile emulation and touch.
- **Network:** `page.route` mocking (`fulfill`), live response patching (`route.fetch`), header rewriting
  (`continue`), offline mode, request tracking, waiting for responses, API testing with `request` contexts.
- **Observer reporting:** `@observer_demo` marks the catalog API smoke test as a representative
  marker-reporting check; it is the counterpart to `pytest.mark.observer_demo` in the pytest sample.
- **Attachments:** JSON, text, screenshots, CSV downloads, traces, videos and screenshots on failure, and
  artifacts of 100 KiB or more (a 3.6 MB PNG and a 128 KiB log) that Observer stores in object storage.

### Chaos: flaky and randomly failing tests

Random faults are injected only into tests tagged `@flaky` or `@unstable` (in
`tests/e2e/chaos/` and `tests/api/resilience.api.spec.ts`). Each attempt re-rolls, so results vary from run to run.

| Tag | Retries | Typical faults | Typical Observer outcome |
| --- | --- | --- | --- |
| `@flaky` | default (2 on CI) | slow API, payment 503, failing `beforeAll`/`afterEach` hooks | flaky, sometimes failed |
| `@unstable` | none | recommendations 500, slow export download, search latency spike, a canary that unexpectedly passes | sometimes failed |

Every injected fault is recorded as a `chaos` annotation on the test. Controls:

- `CHAOS=off` disables all faults.
- `CHAOS_RATE=<n>` multiplies the fault probabilities (default `1`; `3` makes most chaos tests fail).

### Verifying a run

Playwright exits non-zero whenever chaos strikes, so automation uses
[scripts/verify-run.cjs](scripts/verify-run.cjs) to tell intentional chaos from real breakage:

```bash
npx playwright test --list --reporter=json > planned.json   # optional: plan
npx playwright test > run.log                                # run
npm run verify:run -- --report test-results/results.json --expected planned.json --log run.log
```

It fails when a test outside the chaos tags fails, is flaky or is skipped without a skip/fixme
annotation; when a planned test is missing; or when the reporter logged a delivery error. Options:

- `--strict`: also rejects chaos outcomes (use with `CHAOS=off`).
- `--require-delivery`: requires the reporter's completion line in every log.

A Markdown summary is written to `GITHUB_STEP_SUMMARY` when that variable is set.

## Reporting to Observer

Reporting is opt-in: [playwright.config.ts](playwright.config.ts) adds the Stanterprise reporter only
when `STANTERPRISE_GRPC_ENABLED=true`, and never for `--list`. Having an ingestion key in your
environment is not enough.

```bash
STANTERPRISE_GRPC_ENABLED=true \
STANTERPRISE_INGESTION_AUTH_KEY=... \
STANTERPRISE_META_MARKER=my-experiment \
npx playwright test
```

| Variable | Purpose |
| --- | --- |
| `STANTERPRISE_GRPC_ENABLED` | `true` to report |
| `STANTERPRISE_INGESTION_AUTH_KEY` | Ingestion key (32+ printable ASCII characters); never commit it |
| `STANTERPRISE_GRPC_ADDRESS` or `STANTERPRISE_GRPC_HOST` / `STANTERPRISE_GRPC_PORT` | Target (default `grpc.observer.rocks:443`) |
| `STANTERPRISE_GRPC_TLS` | `false` for a plaintext local Observer |
| `STANTERPRISE_RUN_ID` | Share one ID across shards to combine them into one run |
| `STANTERPRISE_TEST_RUN_NAME` | Run display name |
| `STANTERPRISE_META_MARKER` | Observer run markers: comma-separated `key=value` pairs or standalone names, e.g. `nightly,suite=lifelike` |
| `STANTERPRISE_META_<KEY>` | Run metadata (`<KEY>=value`) |
| `STANTERPRISE_DEBUG` | `true` for verbose reporter logging |

The reporter uses a 30-second gRPC deadline, because large suites upload their whole test tree at run start.

Helper scripts forward extra Playwright arguments and give each shard its own app port:

- `./unsharded-run.sh`, `./sharded-run.sh` (12 shards), `./sharded-run-with-attempts.sh` (4 shards run twice into one run):
  report to a local Observer at `localhost` without TLS.
- `./verbose-run.sh`: 4 shards to the configured address with verbose logging.

## GitHub Actions

Set the repository secret `STANTERPRISE_INGESTION_AUTH_KEY` to the demo instance's ingestion key.

- **Lifelike suite** ([lifelike.yml](.github/workflows/lifelike.yml)): scheduled runs use 3 shards with
  chaos on and report to Observer with `COMMIT` and `WORKFLOW_URL` metadata. Manual dispatch can change the
  shard count, chaos, chaos rate, Playwright arguments and whether to report. Shards share one run ID derived from the
  workflow run ID, so **Re-run failed jobs** adds the re-run shards to the same Observer run. The
  verify job merges the shard reports, uploads the HTML report and runs the verifier. Schedules run only
  from the default branch.
- **Observer workload** ([observer-load.yml](.github/workflows/observer-load.yml)): the performance suites; see
  [workloads/observer-load/README.md](workloads/observer-load/README.md). Start with `smoke`.
- **CI** ([ci.yml](.github/workflows/ci.yml)): pull requests and pushes to `master`.

### Observer markers

Workflow runs are classified with markers, so you can filter them in Observer. All shards of a run send
the same markers, because only the first run start sets them.

| Workflow | Markers |
| --- | --- |
| Lifelike suite | `demo-lifelike`, `observer_demo`, `suite=lifelike`, `language=typescript`, `framework=playwright`, `source=github-actions`, `trigger=schedule` or `workflow_dispatch`, `branch=<name>`, `chaos=on` or `off`, `chaos-rate=<n>` |
| Observer workload | `observer-load-<profile>`, `suite=load`, `profile=smoke`/`projected`/`stress`, `language=typescript`, `framework=playwright`, `source=github-actions`, `trigger=workflow_dispatch`, `branch=<name>` |

The local helper scripts use `STANTERPRISE_META_MARKER` if set, otherwise `test`.

## Useful commands

| Command | Does |
| --- | --- |
| `npm test` | Lifelike suite |
| `npm run test:stable` | Lifelike suite with chaos off |
| `npm run test:smoke` | `@smoke` tests only |
| `npm run typecheck` | Type-check the suite and the load workloads |
| `npm run verify:run:test` | Unit tests for the run verifier |
| `npm run load:plan` / `load:run` / `load:verify` | Performance workload plan, run and unit tests |
