#!/usr/bin/env node
"use strict";

// Verifies a Playwright JSON report from the lifelike suite.
// Chaos-tagged tests (@flaky, @unstable) may fail or be flaky by design; anything
// else that does not pass, a missing test, or a reporter delivery error fails the run.

const fs = require("node:fs");

const CHAOS_TAGS = new Set(["flaky", "unstable"]);
const DELIVERY_ERROR = /Failed to report|Failed to create gRPC client|gRPC disabled|Error during gRPC client cleanup|Stanterprise Reporter: An error/;
const DELIVERY_DONE = /Stanterprise Reporter: Test run completed - Run ID:/;

const normalizeTag = tag => String(tag).replace(/^@/, "");

function collectTests(report) {
  const tests = [];
  const visit = (suite, titles) => {
    const path = suite.title && !suite.title.endsWith(".ts") ? [...titles, suite.title] : titles;
    for (const spec of suite.specs || []) {
      const tags = (spec.tags || []).map(normalizeTag);
      for (const test of spec.tests || []) {
        const resultAnnotations = (test.results || []).flatMap(r => r.annotations || []);
        const annotations = [...(test.annotations || []), ...resultAnnotations];
        tests.push({
          key: [test.projectName, spec.file, [...path, spec.title].join(" › ")].join(" | "),
          project: test.projectName,
          file: spec.file,
          title: [...path, spec.title].join(" › "),
          tags,
          annotations,
          status: test.status,
          attempts: (test.results || []).length,
          chaos: tags.some(tag => CHAOS_TAGS.has(tag)),
          injected: (resultAnnotations.length ? resultAnnotations : annotations).filter(a => a.type === "chaos" && a.description && /\(p=/.test(a.description)).map(a => a.description),
        });
      }
    }
    for (const child of suite.suites || []) visit(child, path);
  };
  for (const suite of report.suites || []) visit(suite, []);
  return tests;
}

function classify(test, strict) {
  const intentionalSkip = test.annotations.some(a => a.type === "skip" || a.type === "fixme");
  switch (test.status) {
    case "expected":
      return "passed";
    case "skipped":
      if (intentionalSkip) return "skipped";
      return test.chaos && !strict ? "chaos-skipped" : "problem";
    case "flaky":
      return test.chaos && !strict ? "chaos-flaky" : "problem";
    case "unexpected":
      return test.chaos && !strict ? "chaos-failed" : "problem";
    default:
      return "problem";
  }
}

function analyze(report, { strict = false, expected } = {}) {
  const tests = collectTests(report);
  const counts = { total: tests.length, passed: 0, skipped: 0, "chaos-flaky": 0, "chaos-failed": 0, "chaos-skipped": 0, problem: 0 };
  const problems = [];
  const chaosOutcomes = [];

  for (const test of tests) {
    const outcome = classify(test, strict);
    counts[outcome] += 1;
    if (outcome === "problem") problems.push(`${test.status}: ${test.key}`);
    if (outcome.startsWith("chaos-")) chaosOutcomes.push({ outcome, key: test.key, injected: test.injected });
  }

  for (const error of report.errors || []) problems.push(`run error: ${String(error.message || error).split("\n")[0]}`);

  if (expected) {
    const actual = new Set(tests.map(t => t.key));
    const planned = new Set(collectTests(expected).map(t => t.key));
    const missing = [...planned].filter(key => !actual.has(key));
    for (const key of missing) problems.push(`missing from results: ${key}`);
    counts.planned = planned.size;
    counts.missing = missing.length;
  }

  if (strict && counts.total === 0) problems.push("the report contains no tests");
  return { counts, problems, chaosOutcomes };
}

function scanLog(text) {
  return {
    errors: text.split(/\r?\n/).filter(line => DELIVERY_ERROR.test(line)),
    completed: DELIVERY_DONE.test(text),
  };
}

function renderMarkdown({ counts, problems, chaosOutcomes }, logProblems) {
  const lines = ["## Lifelike run verification", "", "| Outcome | Tests |", "| --- | ---: |"];
  for (const [name, value] of Object.entries(counts)) lines.push(`| ${name} | ${value} |`);
  if (chaosOutcomes.length) {
    lines.push("", "<details><summary>Intentional chaos outcomes</summary>", "");
    for (const { outcome, key, injected } of chaosOutcomes) lines.push(`- **${outcome}** ${key}${injected.length ? ` — ${injected.join("; ")}` : ""}`);
    lines.push("", "</details>");
  }
  const all = [...problems, ...logProblems];
  lines.push("", all.length ? `### ❌ ${all.length} problem(s)` : "### ✅ No harness problems");
  for (const problem of all.slice(0, 100)) lines.push(`- ${problem}`);
  return `${lines.join("\n")}\n`;
}

function parseArgs(argv) {
  const args = { report: "test-results/results.json", logs: [], strict: false, requireDelivery: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--strict") args.strict = true;
    else if (arg === "--require-delivery") args.requireDelivery = true;
    else if (arg === "--report") args.report = argv[++i];
    else if (arg === "--expected") args.expected = argv[++i];
    else if (arg === "--log") args.logs.push(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
  const result = analyze(readJson(args.report), {
    strict: args.strict,
    expected: args.expected ? readJson(args.expected) : undefined,
  });

  const logProblems = [];
  for (const file of args.logs) {
    const { errors, completed } = scanLog(fs.readFileSync(file, "utf8"));
    for (const line of errors) logProblems.push(`reporter error in ${file}: ${line.trim()}`);
    if (args.requireDelivery && !completed) logProblems.push(`Observer reporter did not complete in ${file}`);
  }

  const markdown = renderMarkdown(result, logProblems);
  process.stdout.write(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  process.exitCode = result.problems.length || logProblems.length ? 1 : 0;
}

if (require.main === module) main();

module.exports = { analyze, collectTests, classify, scanLog, parseArgs };
