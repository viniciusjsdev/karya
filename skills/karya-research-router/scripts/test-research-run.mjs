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
  const s = { ...input, kind: "source", query_id: q.event_id, disposition: "used", reason: "First-party", url: external };
  run("record", first, [fixture("event.json", { ...s, query_id: "EV-9999" })], /earlier query/);
  run("record", first, [fixture("event.json", { ...s, url: external + "?access_token=never-store" })], /without credentials/);
  assert.equal(run("record", first, [fixture("event.json", s)]).event_id, "EV-0002");
  run("record", first, [fixture("event.json", { ...s, disposition: "excluded", reason: "Scope mismatch", url: external + "2" })]);
  run("record", first, [fixture("event.json", { ...input, kind: "failure", query_id: q.event_id, reason: "No breakdown." })]);
  assert.equal(run("resume", first).event_count, 4);
  const bundle = { schema_version: "1.0", research_id: "R1", generated_at: "2026-12-21T00:00:00Z", items: [{
    evidence_id: "S1", claim: "Source reports a volume.", evidence_class: "statistics", field_status: "observed", confidence: "high",
    source: { name: "Example", url_or_id: external, retrieved_at: "2026-12-21T00:00:00Z" },
    retrieval: { mechanism: "codex", query_or_task_id: q.event_id },
  }], search_failures: [{ task_id: "TASK-001", reason: "No breakdown." }] };
  const decision = {
    schema_version: "1.0", decision_id: "D1", research_id: "R1", outcome: "revise_search", confidence: "medium",
    rationale: "Look for a better denominator.", critical_evidence_ids: ["S1"], open_questions: ["What is the denominator?"], automatic_handoff: false,
  };
  const evidence = fixture("evidence.json", bundle);
  assert.equal(run("save-evidence", first, [evidence]).evidence_count, 1);
  assert.equal(run("resume", first).evidence, `runs/${first}/evidence.json`);
  run("finish", first, [evidence, fixture("decision.json", { ...decision, critical_evidence_ids: ["unknown"] })], /missing from/);
  run("finish", first, [fixture("wrong-evidence.json", { ...bundle, items: [{ ...bundle.items[0],
    retrieval: { mechanism: "codex", query_or_task_id: "EV-9999" } }] }), fixture("decision.json", decision)], /used source/);
  assert.equal(run("finish", first, [evidence, fixture("decision.json", decision)]).status, "completed");
  run("record", first, [bogus], /cannot be changed/);
  run("finish", first, [evidence, bogus], /cannot be changed/);
  assert.match(read("index.md"), /What is the denominator\?/);
  assert.match(read("runs", first, "decision.md"), /S1/);
  assert.doesNotMatch(read("runs", first, "search-log.jsonl"), /never-store/);
  assert.equal(run("begin", next, [plan, route("R2"), first]).previous_run_id, first);
  assert.equal(run("resume", next).previous.summary, decision.rationale);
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
