const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { test } = require("node:test");
const { profile, cases, plan, batchesForJob, emitSteps } = require("../workloads/observer-load/model.cjs");
const { runChild } = require("./observer-load.cjs");
const { summarize } = require("./summarize-observer-load.cjs");

function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pw-observer-load-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("short profiles preserve case counts and balance four sender assignments", () => {
  for (const [name, count, steps, heavyCount] of [
    ["projected", 3000, 87450, 4], ["stress", 6000, 174900, 8],
  ]) {
    const jobs = profile(name).jobs;
    const workload = plan(name);
    const definitions = cases(name);
    assert.equal(jobs, 4);
    assert.equal(workload.tests, count);
    assert.equal(workload.userSteps, steps);
    assert.equal(new Set(definitions.map(item => item.title)).size, count);
    const heavy = definitions.filter(item => item.kind === "heavy");
    assert.equal(heavy.length, heavyCount);
    assert.deepEqual([...new Set(heavy.map(item => item.steps))].sort((a, b) => a - b), [5000, 10000, 15000, 20000]);
    assert.ok(definitions.filter(item => item.kind === "standard").every(item => item.steps >= 5 && item.steps <= 20));
    const assignments = Array.from({ length: jobs }, (_, index) => batchesForJob(workload.batches, index + 1, jobs)).flat();
    assert.equal(assignments.length, workload.batches);
    assert.deepEqual(assignments.sort((a, b) => a - b), Array.from({ length: workload.batches }, (_, i) => i + 1));
    for (let job = 1; job <= jobs; job += 1) {
      const batches = batchesForJob(workload.batches, job, jobs);
      const assigned = batches.flatMap(batch =>
        definitions.slice((batch - 1) * workload.testsPerBatch, batch * workload.testsPerBatch));
      const heavyCases = assigned.filter(item => item.kind === "heavy");
      assert.equal(heavyCases.length, heavyCount / jobs);
      if (name === "stress") assert.equal(heavyCases.reduce((sum, item) => sum + item.steps, 0), 25000);
      for (const batch of batches) {
        const batchSteps = definitions.slice((batch - 1) * workload.testsPerBatch, batch * workload.testsPerBatch)
          .reduce((sum, item) => sum + item.steps, 0);
        assert.ok(batchSteps <= 20500, "bound retained step/transport objects per process");
      }
    }
  }
  assert.throws(() => plan("unknown"), /Unknown/);
  assert.throws(() => batchesForJob(750, 0, 128), /integer/);
  assert.throws(() => batchesForJob(1, 1, 128), /integer/);
});

test("full-sized step trees have exact nodes, unique titles, depth and sequential lifecycles", async () => {
  const definitions = ["projected", "stress"].flatMap(name => [
    ...cases(name).filter(item => item.kind === "heavy"), ...cases(name).slice(1, 5),
  ]);
  for (const definition of definitions) {
    const seen = new Set();
    const stack = [];
    let maxDepth = 0;
    let ended = 0;
    const emitted = await emitSteps(definition, async (title, body) => {
      assert.ok(!seen.has(title), "step IDs must not collapse in the reporter");
      seen.add(title);
      stack.push(title);
      maxDepth = Math.max(maxDepth, stack.length);
      await body();
      assert.equal(stack.pop(), title);
      ended += 1;
    });
    assert.equal(emitted, definition.steps);
    assert.equal(seen.size, definition.steps);
    assert.equal(ended, definition.steps);
    assert.equal(maxDepth, definition.depth);
    assert.equal(stack.length, 0);
  }
});

test("runner waits for reporter drain beyond the former deadlines and records elapsed time", async t => {
  const directory = temporary(t);
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  const pending = runChild(["-e",
    'setTimeout(() => console.log("Stanterprise Reporter: Test run completed - Run ID: slow-drain"), 100)',
  ], process.env, directory);
  t.mock.timers.tick(46 * 60_000);
  const result = await pending;
  assert.equal(result.code, 0);
  assert.equal(result.completed, true);
  assert.equal(result.failure, undefined);
  assert.equal(result.elapsedMs, 46 * 60_000);
});

test("runner fails fast on swallowed reporter delivery errors", async t => {
  const directory = temporary(t);
  const failed = await runChild(["-e", 'console.error("Failed to report step end"); setInterval(() => {}, 1000)'],
    process.env, directory);
  assert.match(failed.failure, /delivery failure/);
});

test("runner still stops the child on cancellation", async t => {
  const directory = temporary(t);
  const pending = runChild(["-e", "setInterval(() => {}, 1000)"], process.env, directory);
  process.emit("SIGTERM");
  const result = await pending;
  assert.equal(result.failure, "Runner interrupted");
  assert.equal(result.completed, false);
  assert.notEqual(result.code, 0);
});

test("real reporter drains all smoke RPCs in order; auth errors cannot produce a green run", async t => {
  // Resolve the pinned reporter's own transport/protobuf dependencies, not unrelated globals.
  const reporterRequire = createRequire(require.resolve("@stanterprise/playwright-reporter"));
  const grpc = reporterRequire("@grpc/grpc-js");
  const events = reporterRequire("@stanterprise/protobuf/testsystem/v1/events");
  const directory = temporary(t);
  const server = new grpc.Server();
  t.after(() => server.forceShutdown());
  const requests = [];
  const definitions = {
    ReportRunStart: events.ReportRunStartEventRequest,
    ReportRunEnd: events.TestRunEndEventRequest,
    ReportTestBegin: events.TestBeginEventRequest,
    ReportTestEnd: events.TestEndEventRequest,
    ReportStepBegin: events.StepBeginEventRequest,
    ReportStepEnd: events.StepEndEventRequest,
  };
  let rejectAuth = false;
  server.addService(Object.fromEntries(Object.keys(definitions).map(method => [method, {
    path: `/testsystem.v1.observer.TestEventCollector/${method}`,
    requestStream: false, responseStream: false,
    requestDeserialize: bytes => definitions[method].deserializeBinary(bytes),
    responseSerialize: bytes => bytes,
  }])), Object.fromEntries(Object.keys(definitions).map(method => [method, (call, callback) => {
    if (rejectAuth) return callback({ code: grpc.status.UNAUTHENTICATED, details: "Test rejection" });
    requests.push({ method, value: call.request });
    // Asynchronous responses exercise the queue drain rather than just test completion.
    setTimeout(() => callback(null, Buffer.alloc(0)), 1);
  }])));
  const port = await new Promise((resolve, reject) => server.bindAsync("127.0.0.1:0",
    grpc.ServerCredentials.createInsecure(), (error, value) => error ? reject(error) : resolve(value)));
  const env = {
    ...process.env, STANTERPRISE_GRPC_ADDRESS: `127.0.0.1:${port}`, STANTERPRISE_GRPC_TLS: "false",
    STANTERPRISE_INGESTION_AUTH_KEY: "local-test-key-not-a-secret-00000000",
    STANTERPRISE_RUN_ID: "load-local-verification",
  };
  const result = await runChild([path.join(__dirname, "observer-load.cjs"), "--suite=smoke", "--report", `--out=${directory}`],
    env, directory);
  assert.equal(result.code, 0, fs.readFileSync(path.join(directory, "playwright.log"), "utf8"));
  assert.equal(requests[0].method, "ReportRunStart");
  assert.equal(requests.at(-1).method, "ReportRunEnd");
  const stacks = new Map();
  const stepIds = new Set();
  for (const { method, value } of requests) {
    if (method === "ReportTestBegin") stacks.set(value.test_case.id, []);
    if (method === "ReportStepBegin") {
      const stack = stacks.get(value.step.test_case_id);
      assert.ok(stack);
      assert.equal(value.step.parent_step_id, stack.at(-1) || "");
      assert.ok(!stepIds.has(value.step.id));
      stepIds.add(value.step.id);
      stack.push(value.step.id);
    }
    if (method === "ReportStepEnd") {
      assert.equal(stacks.get(value.step.test_case_id).pop(), value.step.id);
    }
    if (method === "ReportTestEnd") {
      assert.deepEqual(stacks.get(value.test_case.id), []);
      stacks.delete(value.test_case.id);
    }
  }
  assert.equal(stacks.size, 0);
  const campaign = summarize(directory, "smoke");
  assert.equal(campaign.observedUserSteps, 250);
  assert.equal(campaign.reporterEvents, requests.length);
  assert.equal(campaign.observedAllSteps, stepIds.size);
  const summaryPath = path.join(directory, "job-001", "summary.json");
  const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  summary.results[0].records.pop();
  fs.writeFileSync(summaryPath, JSON.stringify(summary));
  assert.throws(() => summarize(directory, "smoke"), /missing tests/);

  rejectAuth = true;
  const failedDirectory = path.join(directory, "rejected");
  fs.mkdirSync(failedDirectory);
  const failed = await runChild([path.join(__dirname, "observer-load.cjs"), "--suite=smoke", "--report", `--out=${failedDirectory}`],
    env, failedDirectory);
  assert.notEqual(failed.code, 0);
  assert.throws(() => summarize(failedDirectory, "smoke"), /Incomplete/);
});
