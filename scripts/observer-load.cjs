const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { parseArgs } = require("node:util");
const { profile, cases, plan, positiveInteger, batchesForJob } = require("../workloads/observer-load/model.cjs");

const root = path.resolve(__dirname, "..");
const deliveryError = /Failed to report|Failed to create gRPC client|gRPC disabled|Error during gRPC client cleanup|Stanterprise Reporter: An error/;
const writeJSON = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");

function runChild(args, env, directory) {
  return new Promise((resolve, reject) => {
    const startedAt = new Date();
    const log = fs.createWriteStream(path.join(directory, "playwright.log"));
    const child = spawn(process.execPath, args, {
      cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    let failure;
    let completed = false;
    let killTimer;
    const stop = () => {
      if (!child.pid) return;
      try {
        if (process.platform === "win32") child.kill("SIGTERM");
        else process.kill(-child.pid, "SIGTERM");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
      killTimer ??= setTimeout(() => {
        try {
          if (process.platform === "win32") child.kill("SIGKILL");
          else process.kill(-child.pid, "SIGKILL");
        } catch (error) {
          if (error.code !== "ESRCH") throw error;
        }
      }, 10_000);
    };
    const interrupt = () => { failure = "Runner interrupted"; stop(); };
    process.once("SIGINT", interrupt);
    process.once("SIGTERM", interrupt);
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on("line", line => {
        log.write(line + "\n");
        if (line.includes("Stanterprise Reporter: Test run completed - Run ID:")) completed = true;
        if (deliveryError.test(line) && !failure) {
          failure = "Reporter delivery failure; inspect playwright.log";
          console.error(failure);
          stop();
        }
      });
    }
    child.once("error", reject);
    log.once("error", error => { stop(); reject(error); });
    child.once("close", (code, signal) => {
      clearTimeout(killTimer);
      process.removeListener("SIGINT", interrupt);
      process.removeListener("SIGTERM", interrupt);
      log.end(() => resolve({
        code, signal, failure, completed, startedAt: startedAt.toISOString(),
        finishedAt: new Date().toISOString(), elapsedMs: Date.now() - startedAt.getTime(),
      }));
    });
  });
}

function readCounts(directory, expected) {
  const counts = JSON.parse(fs.readFileSync(path.join(directory, "counts.json"), "utf8"));
  const wanted = new Map(expected.map(item => [item.id, item]));
  if (!counts.valid || counts.records.length !== expected.length) throw new Error("Invalid or incomplete test counts");
  for (const record of counts.records) {
    const item = wanted.get(record.id);
    if (!item || !record.valid || record.userBegins !== item.steps || record.userEnds !== item.steps
      || record.depth !== item.depth || record.begins !== record.ends || record.status !== "passed") {
      throw new Error(`Count mismatch or duplicate for ${record.id}`);
    }
    wanted.delete(record.id);
  }
  return counts.records;
}

async function main() {
  const { values } = parseArgs({ options: {
    suite: { type: "string", default: "smoke" },
    jobs: { type: "string", default: "auto" },
    "job-index": { type: "string", default: "1" },
    workers: { type: "string", default: "2" },
    batch: { type: "string" },
    report: { type: "boolean", default: false },
    "plan-only": { type: "boolean", default: false },
    out: { type: "string", default: "load-results" },
  } });
  const workload = plan(values.suite);
  const jobs = values.jobs === "auto" ? profile(values.suite).jobs : positiveInteger(values.jobs, "jobs", 256);
  const job = positiveInteger(values["job-index"], "job-index", jobs);
  const workers = positiveInteger(values.workers, "workers", 4);
  let batches = batchesForJob(workload.batches, job, jobs);
  if (values.batch) {
    if (values.report) throw new Error("--batch is offline-only; use the smoke suite for a live preflight");
    batches = [positiveInteger(values.batch, "batch", workload.batches)];
  }
  const definitions = cases(values.suite);
  const directory = path.resolve(values.out);
  fs.mkdirSync(directory, { recursive: true });
  if (values["plan-only"]) {
    writeJSON(path.join(directory, "manifest.json"), { ...workload, jobs, workers, cases: definitions });
    console.log(JSON.stringify({ ...workload, jobs, workers }, null, 2));
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT,
        `matrix=${JSON.stringify(Array.from({ length: jobs }, (_, index) => index + 1))}\njobs=${jobs}\n`);
    }
    return;
  }
  const runId = process.env.STANTERPRISE_RUN_ID || `load-${values.suite}-${randomUUID()}`;
  const jobDirectory = path.join(directory, `job-${String(job).padStart(3, "0")}`);
  fs.mkdirSync(jobDirectory, { recursive: true });
  const summaryFile = path.join(jobDirectory, "summary.json");
  if (fs.existsSync(summaryFile)) throw new Error(`Results already exist in ${jobDirectory}; use a fresh --out directory`);
  const summary = {
    ...workload, runId, reporting: values.report, job, jobs, workers,
    assignedBatches: batches, complete: false, results: [],
  };
  writeJSON(summaryFile, summary);
  console.log(`Observer ${values.suite}: run=${runId}, job=${job}/${jobs}, batches=${batches.length}, reporting=${values.report}`);
  for (const batch of batches) {
    const batchDirectory = path.join(jobDirectory, `batch-${String(batch).padStart(4, "0")}`);
    fs.mkdirSync(batchDirectory);
    const executionId = `${runId}-attempt-${process.env.GITHUB_RUN_ATTEMPT || 1}-batch-${batch}`;
    const env = {
      ...process.env,
      OBSERVER_LOAD_SUITE: values.suite, OBSERVER_LOAD_REPORTING: String(values.report),
      OBSERVER_LOAD_WORKERS: String(workers), OBSERVER_LOAD_OUTPUT: batchDirectory,
      STANTERPRISE_RUN_ID: runId, STANTERPRISE_EXECUTION_ID: executionId,
      STANTERPRISE_TEST_RUN_NAME: `Observer ${values.suite} (${workload.tests} tests)`,
      STANTERPRISE_META_MARKER: [`observer-load-${values.suite}`, process.env.STANTERPRISE_META_MARKER].filter(Boolean).join(","),
      STANTERPRISE_META_LOAD_SUITE: values.suite,
      STANTERPRISE_META_EXPECTED_TESTS: String(workload.tests),
      STANTERPRISE_META_EXPECTED_USER_STEPS: String(workload.userSteps),
    };
    const result = await runChild([
      require.resolve("@playwright/test/cli"), "test", "--config=playwright.load.config.ts",
      `--shard=${batch}/${workload.batches}`,
    ], env, batchDirectory);
    let records = [];
    let error = result.failure;
    if (result.code !== 0 || (values.report && !result.completed)) {
      error ||= `Playwright/reporting incomplete (exit=${result.code}, signal=${result.signal})`;
    }
    if (!error) {
      try {
        records = readCounts(batchDirectory, definitions.slice((batch - 1) * workload.testsPerBatch, batch * workload.testsPerBatch));
      } catch (cause) {
        error = cause.message;
      }
    }
    summary.results.push({ batch, executionId, ...result, error, records });
    writeJSON(summaryFile, summary);
    console.log(`Batch ${batch}/${workload.batches}: ${error || "PASS"} (${(result.elapsedMs / 1000).toFixed(1)}s including reporter drain)`);
    if (error) throw new Error(`Batch ${batch}: ${error}; see ${batchDirectory}`);
  }
  summary.complete = true;
  writeJSON(summaryFile, summary);
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { runChild, readCounts };
