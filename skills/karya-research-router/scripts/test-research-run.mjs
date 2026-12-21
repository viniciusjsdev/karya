import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "karya-run-test-"));
const project = path.join(tmp, "consumer");
fs.mkdirSync(project);
const fixture = (name, data) => {
  const file = path.join(tmp, name);
  fs.writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  return file;
};
const cmd = (script, args, error) => {
  const output = spawnSync(process.execPath, [path.join(here, script), ...args], { encoding: "utf8" });
  if (error) {
    assert.equal(output.status, 1, output.stderr);
    assert.match(output.stderr, error);
    return;
  }
  assert.equal(output.status, 0, output.stderr);
  return JSON.parse(output.stdout);
};
const run = (action, id, args = [], error) => cmd("research-run.mjs", [action, project, id, ...args], error);
const route = (request_id) => fixture(request_id + ".json", cmd("route-research.mjs", [fixture("request.json", {
  request_id, intent: "targeted_web", depth: "standard",
})]));
const first = "2026-12-21-01";
const next = "2026-12-22-01";
const plan = fixture("plan.md", "# Approved scope\n");
const bogus = fixture("bad.json", {});
const external = "https://example.org/report";
const read = (...parts) => fs.readFileSync(path.join(project, "research", ...parts), "utf8");

try {
  fs.mkdirSync(path.join(project, "research"));
  const index = path.join(project, "research", "index.md");
  fs.writeFileSync(index, "# Unrelated history\n");
  run("begin", first, [plan, route("R1")], /not managed/);
  assert.equal(fs.readFileSync(index, "utf8"), "# Unrelated history\n");
  fs.unlinkSync(index);
  run("begin", "../escaped", [plan, route("R1")], /Run ID/);
  assert.equal(run("begin", first, [plan, route("R1")]).status, "open");
  run("begin", first, [plan, route("R1")], /already exists/);
  const input = { task_id: "TASK-001", provider: "codex" };
  const q = run("record", first, [fixture("event.json", { ...input, kind: "query", query: "official data" })]);
  assert.equal(q.event_id, "EV-0001");
  const s = { ...input, kind: "source", query_id: q.event_id, observed_at: new Date().toISOString(),
    disposition: "used", reason: "First-party", url: external };
  run("record", first, [fixture("event.json", { ...s, observed_at: undefined })], /observed_at/);
  run("record", first, [fixture("event.json", { ...s, observed_at: "2026-01-01T00:00:00Z" })], /observed_at/);
  run("record", first, [fixture("event.json", { ...s, query_id: "EV-9999" })], /earlier query/);
  run("record", first, [fixture("event.json", { ...s, url: external + "?access_token=never-store" })], /without credentials/);
  assert.equal(run("record", first, [fixture("event.json", s)]).event_id, "EV-0002");
  run("record", first, [fixture("event.json", { ...s, disposition: "excluded", reason: "Scope mismatch", url: external + "2" })]);
  run("record", first, [fixture("event.json", { ...input, kind: "failure", query_id: q.event_id,
    observed_at: new Date().toISOString(), reason: "No breakdown." })]);
  assert.equal(run("resume", first).event_count, 4);
  const bundle = { schema_version: "1.0", research_id: "R1", generated_at: "2026-12-21T00:00:00Z", items: [{
    evidence_id: "S1", claim: "Source reports a volume.", evidence_class: "statistics", field_status: "observed", confidence: "high",
    source: { name: "Example", url_or_id: external, retrieved_at: s.observed_at },
    retrieval: { mechanism: "codex", query_or_task_id: q.event_id },
  }], search_failures: [{ task_id: "TASK-001", reason: "No breakdown." }] };
  const decision = {
    schema_version: "1.0", decision_id: "D1", research_id: "R1", outcome: "revise_search", confidence: "medium",
    rationale: "Look for a better denominator.", critical_evidence_ids: ["S1"], open_questions: ["What is the denominator?"], automatic_handoff: false,
  };
  const evidence = fixture("evidence.json", bundle);
  assert.equal(run("save-evidence", first, [evidence]).evidence_count, 1);
  assert.equal(run("resume", first).evidence, `runs/${first}/evidence.json`);
  run("finish", first, [fixture("wrong-evidence.json", { ...bundle, items: [{ ...bundle.items[0],
    retrieval: { mechanism: "codex", query_or_task_id: "EV-9999" } }] }), fixture("decision.json", decision)], /used source/);
  const recordedDecision = fixture("decision.json", decision);
  run("finish", first, [evidence, recordedDecision], /Close pending queries/);
  const end = { ...input, kind: "query_end", query_id: q.event_id, observed_at: new Date().toISOString(),
    coverage: "complete", visible_result_count: 2, reason: "Both source URLs have dispositions." };
  run("record", first, [fixture("event.json", { ...end, visible_result_count: 3 })], /every visible result/);
  run("record", first, [fixture("event.json", end)]);
  run("finish", first, [evidence, fixture("bad-decision.json", { ...decision, critical_evidence_ids: ["unknown"] })], /missing from/);
  run("record", first, [fixture("event.json", s)], /already closed/);
  const calc = { schema_version: "1.0", research_id: "R1", items: [{
    calculation_id: "CALC-01", title: "Projected infra cost", decision_use: "Compare to the pilot budget.",
    inputs: [{ id: "usd", value: 24, unit: "USD/month", evidence_id: "S1" },
      { id: "fx", value: 6, unit: "BRL/USD", assumption: "Planning rate, not a quote." }],
    steps: [{ id: "cost", op: "multiply", args: ["usd", "fx"], unit: "BRL/month" }], result_id: "cost", decimals: 2,
  }] };
  const missingEvidence = structuredClone(calc);
  missingEvidence.items[0].inputs[0].evidence_id = "unknown";
  run("save-calculations", first, [fixture("calculations.json", missingEvidence)], /existing evidence ID/);
  const invalidFormula = structuredClone(calc);
  invalidFormula.items[0].steps[0].op = "eval";
  run("save-calculations", first, [fixture("calculations.json", invalidFormula)], /supported operation/);
  const abc = structuredClone(bundle);
  abc.items[0].source.retrieved_at = "2000-01-01T00:00:00Z";
  run("save-evidence", first, [fixture("wrong-time.json", abc)], /observed_at as retrieved_at/);
  assert.deepEqual(run("save-calculations", first, [fixture("calculations.json", calc)]).results,
    [{ calculation_id: "CALC-01", value: 144, unit: "BRL/month" }]);
  assert.equal(run("finish", first, [evidence, recordedDecision]).status, "completed");
  assert.match(read("runs", first, "decision.md"), /144 BRL\/month/);
  run("record", first, [bogus], /cannot be changed/);
  run("finish", first, [evidence, bogus], /cannot be changed/);
  assert.match(read("index.md"), /What is the denominator\?/);
  assert.match(read("runs", first, "decision.md"), /S1/);
  assert.doesNotMatch(read("runs", first, "search-log.jsonl"), /never-store/);
  assert.equal(run("begin", next, [plan, route("R2"), first]).previous_run_id, first);
  assert.equal(run("resume", next).previous.summary, decision.rationale);
  const q2 = run("record", next, [fixture("event.json", { ...input, kind: "query", query: "bounded public query" })]);
  const end2 = { ...input, kind: "query_end", query_id: q2.event_id, observed_at: new Date().toISOString(),
    coverage: "failed", visible_result_count: null, reason: "Provider unavailable." };
  run("record", next, [fixture("event.json", end2)], /needs a failure event/);
  run("record", next, [fixture("event.json", { ...end2, kind: "failure" })]);
  run("record", next, [fixture("event.json", end2)]);
  assert.deepEqual(run("resume", next).pending_query_ids, []);
  assert.match(read("index.md"), /Most recent decision.*2026-12-21-01/);
  // A symlinked run target is never followed; Windows may disallow non-admin symlink creation.
  if (process.platform !== "win32") {
    fs.symlinkSync(path.join(project, "research", "runs", first), path.join(project, "research", "runs", "2026-12-23-01"));
    run("resume", "2026-12-23-01", [], /Unexpected file type/);
  }
  console.log("Research run lifecycle and trace tests passed.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
