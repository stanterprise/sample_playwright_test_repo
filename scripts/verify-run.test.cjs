"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { analyze, scanLog, parseArgs } = require("./verify-run.cjs");

const result = (status, annotations = []) => ({ status, annotations });
const spec = (title, tags, status, { annotations = [], results = [result(status === "flaky" ? "passed" : "passed")] } = {}) => ({
  title,
  file: "e2e/demo.spec.ts",
  tags,
  tests: [{ projectName: "chromium", status, annotations, results }],
});
const report = (...specs) => ({ suites: [{ title: "e2e/demo.spec.ts", specs, suites: [] }], errors: [] });

test("passes clean runs", () => {
  const { counts, problems } = analyze(report(spec("a", [], "expected")), { strict: true });
  assert.equal(counts.passed, 1);
  assert.deepEqual(problems, []);
});

test("tolerates chaos failures by default and rejects them in strict mode", () => {
  const run = report(
    spec("flaky one", ["flaky"], "flaky"),
    spec("unstable one", ["@unstable"], "unexpected", { results: [result("failed", [{ type: "chaos", description: "boom (p=0.10)" }])] }),
  );
  const relaxed = analyze(run);
  assert.deepEqual(relaxed.problems, []);
  assert.equal(relaxed.counts["chaos-flaky"], 1);
  assert.equal(relaxed.counts["chaos-failed"], 1);
  assert.deepEqual(relaxed.chaosOutcomes[1].injected, ["boom (p=0.10)"]);

  assert.equal(analyze(run, { strict: true }).problems.length, 2);
});

test("flags failures and flakiness outside chaos-tagged tests", () => {
  const { problems } = analyze(report(spec("real bug", ["checkout"], "unexpected"), spec("wobbly", [], "flaky")));
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^unexpected: chromium \| e2e\/demo.spec.ts \| real bug$/);
});

test("accepts annotated skips only", () => {
  const run = report(
    spec("fixme", [], "skipped", { annotations: [{ type: "fixme" }] }),
    spec("runtime skip", [], "skipped", { results: [result("skipped", [{ type: "skip", description: "webkit only" }])] }),
    spec("lost", [], "skipped"),
  );
  const { counts, problems } = analyze(run, { strict: true });
  assert.equal(counts.skipped, 2);
  assert.deepEqual(problems, ["skipped: chromium | e2e/demo.spec.ts | lost"]);
});

test("reports planned tests missing from the results", () => {
  const planned = report(spec("a", [], "expected"), spec("b", [], "expected"));
  const { counts, problems } = analyze(report(spec("a", [], "expected")), { expected: planned });
  assert.equal(counts.missing, 1);
  assert.deepEqual(problems, ["missing from results: chromium | e2e/demo.spec.ts | b"]);
});

test("includes describe titles in test keys and surfaces run errors", () => {
  const run = { suites: [{ title: "e2e/demo.spec.ts", specs: [], suites: [{ title: "Cart", specs: [spec("adds", [], "expected")] }] }], errors: [{ message: "webServer exited\nstack" }] };
  const { problems } = analyze(run);
  assert.deepEqual(problems, ["run error: webServer exited"]);
});

test("detects reporter delivery errors and completion", () => {
  assert.deepEqual(scanLog("ok\nStanterprise Reporter: Test run completed - Run ID: x"), { errors: [], completed: true });
  const { errors, completed } = scanLog("Stanterprise Reporter: Failed to report test end: UNAVAILABLE");
  assert.equal(errors.length, 1);
  assert.equal(completed, false);
});

test("parses arguments", () => {
  assert.deepEqual(parseArgs(["--strict", "--report", "r.json", "--log", "a.log", "--log", "b.log", "--expected", "e.json"]), {
    report: "r.json", logs: ["a.log", "b.log"], strict: true, requireDelivery: false, expected: "e.json",
  });
  assert.throws(() => parseArgs(["--nope"]), /Unknown argument/);
});
