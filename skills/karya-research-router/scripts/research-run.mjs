import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { evaluateCalculations } from "./research-calculations.mjs";

const usage = [
  "begin <project-root> <run-id> <plan.md> <route.json> [previous-run-id]",
  "resume <project-root> <run-id>",
  "record <project-root> <run-id> <event.json>",
  "save-evidence <project-root> <run-id> <evidence.json>",
  "save-calculations <project-root> <run-id> <calculations.json>",
  "finish <project-root> <run-id> <evidence.json> <decision.json>",
].join("\n");
const outcomes = new Set(["proceed_to_product_brief", "experiment_first", "revise_search", "revise_hypothesis", "pause", "reject"]);
const now = () => new Date().toISOString();
const indexMarker = "<!-- karya-research-index:v1 -->";

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => write(file, JSON.stringify(value, null, 2) + "\n");

function requireId(id) {
  requireValue(/^\d{4}-\d{2}-\d{2}-\d{2,}$/.test(id ?? ""), "Run ID must be YYYY-MM-DD-NN.");
}

function checkPath(target, kind) {
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  requireValue(!stat || (kind === "dir" ? stat.isDirectory() : stat.isFile()), "Unexpected file type: " + target);
  return Boolean(stat);
}

function mkdir(target) {
  if (!checkPath(target, "dir")) fs.mkdirSync(target, { mode: 0o700 });
}

function write(file, content) {
  checkPath(file, "file");
  const temp = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(temp, content, { flag: "wx", mode: 0o600 });
  try {
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function existing(file) {
  requireValue(checkPath(file, "file"), "Missing run file: " + file);
  return file;
}

function loadRun(runs, id) {
  requireId(id);
  const folder = path.join(runs, id);
  requireValue(checkPath(folder, "dir"), "Unknown run: " + id);
  const run = readJson(existing(path.join(folder, "run.json")));
  requireValue(run.run_id === id && run.schema_version === "1.0", "Invalid run metadata.");
  return { folder, run };
}

function loadEvents(folder) {
  const text = fs.readFileSync(existing(path.join(folder, "search-log.jsonl")), "utf8");
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function refreshIndex(research, runs) {
  const records = fs.readdirSync(runs, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}-\d{2,}$/.test(entry.name))
    .map((entry) => loadRun(runs, entry.name).run)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.run_id.localeCompare(a.run_id));
  const closed = records.filter((run) => run.status === "completed")
    .sort((a, b) => b.completed_at.localeCompare(a.completed_at) || b.run_id.localeCompare(a.run_id))[0];
  const latest = closed
    ? [`Most recent decision: [${closed.run_id}](runs/${closed.run_id}/decision.md) · ${closed.outcome}`,
       "", closed.summary, "", "Open questions:", ...closed.open_questions.map((q) => "- " + q)]
    : ["No completed decision yet."];
  write(path.join(research, "index.md"), [
    indexMarker, "# Research history", "", ...latest, "", "## Runs", "",
    ...records.map((run) => `- [${run.run_id}](runs/${run.run_id}/plan.md) · ${run.status}`
      + (run.previous_run_id ? ` · follows [${run.previous_run_id}](runs/${run.previous_run_id}/plan.md)` : "")),
  ].join("\n") + "\n");
}

function withLock(research, operation) {
  const lock = path.join(research, ".run-write.lock");
  try {
    fs.mkdirSync(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code === "EEXIST") throw new Error("Research history is locked; verify no writer is active before removing a stale lock.");
    throw error;
  }
  try {
    return operation();
  } finally {
    fs.rmdirSync(lock);
  }
}

function observedTime(input, query, recordedAt) {
  const value = input.observed_at;
  const ms = Date.parse(value);
  const canonical = typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)
    && Number.isFinite(ms) && new Date(ms).toISOString() === (value.includes(".") ? value : value.replace("Z", ".000Z"));
  requireValue(canonical && ms >= Date.parse(query.recorded_at) && ms <= Date.parse(recordedAt),
    "Observation needs its UTC observed_at timestamp between query start and recording.");
  return new Date(ms).toISOString();
}

function record(folder, run, input) {
  const events = loadEvents(folder);
  const common = { event_id: "EV-" + String(events.length + 1).padStart(4, "0"), recorded_at: now(), kind: input.kind };
  requireValue(run.task_ids.includes(input.task_id), "Event must reference a routed task.");
  requireValue(nonempty(input.provider), "Event provider is required.");
  const base = { ...common, task_id: input.task_id, provider: input.provider };
  let event;
  if (input.kind === "query") {
    requireValue(nonempty(input.query), "Query text is required.");
    event = { ...base, query: input.query.trim() };
  } else if (["source", "failure", "query_end"].includes(input.kind)) {
    const query = events.find((e) => e.kind === "query" && e.event_id === input.query_id
      && e.task_id === input.task_id && e.provider === input.provider);
    requireValue(query, "Event must link an earlier query from the same task and provider.");
    requireValue(!events.some((e) => e.kind === "query_end" && e.query_id === input.query_id),
      "Query is already closed; log a new query for additional retrieval.");
    requireValue(nonempty(input.reason), "Event reason is required.");
    event = { ...base, query_id: input.query_id, reason: input.reason.trim() };
    if (run.trace_policy === "strict-v1" || input.observed_at !== undefined) {
      event.observed_at = observedTime(input, query, common.recorded_at);
    }
    if (input.kind === "query_end") {
      const related = events.filter((e) => e.query_id === input.query_id);
      const urls = new Set(related.filter((e) => e.kind === "source").map((e) => e.url));
      const count = input.visible_result_count;
      requireValue(["complete", "partial", "failed"].includes(input.coverage)
        && (count === null || Number.isSafeInteger(count) && count >= urls.size),
      "Query end needs coverage and a visible result count (or null if unknown).");
      requireValue(input.coverage !== "complete" || count === urls.size,
        "Complete query coverage requires a disposition for every visible result URL.");
      requireValue(input.coverage !== "failed" || related.some((e) => e.kind === "failure"),
        "Failed query coverage needs a failure event.");
      event = { ...event, coverage: input.coverage, visible_result_count: count, logged_url_count: urls.size };
    }
    if (input.kind === "source") {
      const url = new URL(input.url);
      requireValue(["http:", "https:"].includes(url.protocol) && !url.username && !url.password
        && ![...url.searchParams.keys()].some((key) => /token|secret|password|signature|api.?key|auth|^sig$|^code$/i.test(key)),
      "Store only public source URLs without credentials or signed parameters.");
      requireValue(["used", "duplicate", "excluded", "inaccessible"].includes(input.disposition), "Unknown source disposition.");
      event = { ...event, url: url.href, disposition: input.disposition };
    }
  } else {
    throw new Error("Event kind must be query, source, failure, or query_end.");
  }
  fs.appendFileSync(existing(path.join(folder, "search-log.jsonl")), JSON.stringify(event) + "\n");
  return event;
}

function openQueryIds(events) {
  const closed = new Set(events.filter((event) => event.kind === "query_end").map((event) => event.query_id));
  return events.filter((event) => event.kind === "query" && !closed.has(event.event_id)).map((event) => event.event_id);
}

function main([action, root, id, ...args]) {
  const arities = { begin: [2, 3], resume: [0], record: [1], "save-evidence": [1], "save-calculations": [1], finish: [2] };
  requireValue(Object.hasOwn(arities, action) && root && id && arities[action].includes(args.length), usage);
  requireId(id);
  const project = fs.realpathSync(root);
  requireValue(fs.statSync(project).isDirectory(), "Project root must be a directory.");
  const research = path.join(project, "research");
  const runs = path.join(research, "runs");
  if (action === "begin") mkdir(research);
  requireValue(checkPath(research, "dir"), "No research history exists.");
  return withLock(research, () => {
    const index = path.join(research, "index.md");
    if (action === "begin" || action === "finish") {
      requireValue(!checkPath(index, "file") || fs.readFileSync(index, "utf8").startsWith(indexMarker + "\n"),
        "Existing research/index.md is not managed by Karya; it was not changed.");
    }
    if (action === "begin") {
      const [planFile, routeFile, previousId] = args;
      const plan = fs.readFileSync(planFile, "utf8");
      const route = readJson(routeFile);
      requireValue(nonempty(plan) && route.schema_version === "1.0" && nonempty(route.request_id)
        && Array.isArray(route.tasks) && route.tasks.length && route.tasks.every((t) => nonempty(t.task_id)), "A nonempty plan and a valid research route with tasks are required.");
      const taskIds = route.tasks.map((t) => t.task_id);
      requireValue(new Set(taskIds).size === taskIds.length, "Task IDs must be unique.");
      mkdir(runs);
      const previous = previousId ? loadRun(runs, previousId).run : null;
      const folder = path.join(runs, id);
      requireValue(!checkPath(folder, "dir"), "Run already exists; use resume to preserve its plan and log.");
      fs.mkdirSync(folder, { mode: 0o700 });
      const run = { schema_version: "1.0", run_id: id, research_id: route.request_id, previous_run_id: previous?.run_id ?? null,
        created_at: now(), status: "open", trace_policy: "strict-v1", task_ids: taskIds };
      try {
        write(path.join(folder, "plan.md"), plan);
        writeJson(path.join(folder, "route.json"), route);
        write(path.join(folder, "search-log.jsonl"), "");
        writeJson(path.join(folder, "run.json"), run);
      } catch (error) {
        fs.rmSync(folder, { recursive: true, force: true });
        throw error;
      }
      refreshIndex(research, runs);
      return run;
    }

    requireValue(checkPath(runs, "dir"), "No runs exist.");
    const { folder, run } = loadRun(runs, id);
    if (action === "resume") {
      const events = loadEvents(folder);
      const previous = run.previous_run_id ? loadRun(runs, run.previous_run_id).run : null;
      return {
        ...run,
        plan: fs.readFileSync(existing(path.join(folder, "plan.md")), "utf8"),
        route: readJson(existing(path.join(folder, "route.json"))),
        event_count: events.length,
        pending_query_ids: openQueryIds(events),
        calculations: checkPath(path.join(folder, "calculations.json"), "file") ? `runs/${id}/calculations.json` : null,
        last_event: events.at(-1) ?? null,
        evidence: checkPath(path.join(folder, "evidence.json"), "file") ? `runs/${id}/evidence.json` : null,
        previous: previous ? {
          run_id: previous.run_id, status: previous.status,
          summary: previous.summary ?? null, open_questions: previous.open_questions ?? [],
          evidence: previous.status === "completed" ? `runs/${previous.run_id}/evidence.json` : null,
        } : null,
      };
    }
    requireValue(run.status === "open", "Completed runs cannot be changed; start a linked follow-up.");
    if (action === "record") return record(folder, run, readJson(args[0]));

    const calculationFile = path.join(folder, "calculations.json");
    if (action === "save-calculations") {
      const bundle = readJson(existing(path.join(folder, "evidence.json")));
      const calculations = evaluateCalculations(readJson(args[0]), run.research_id, bundle.items.map((item) => item.evidence_id));
      writeJson(calculationFile, calculations);
      return { run_id: id, calculation_count: calculations.items.length, results: calculations.items.map((item) => ({
        calculation_id: item.calculation_id, ...item.result,
      })) };
    }

    const evidence = readJson(args[0]);
    requireValue(evidence.schema_version === "1.0" && evidence.research_id === run.research_id
      && Array.isArray(evidence.items) && Array.isArray(evidence.search_failures), "Invalid evidence bundle or run research ID mismatch.");
    const evidenceIds = evidence.items.map((item) => item.evidence_id);
    requireValue(evidenceIds.every(nonempty) && new Set(evidenceIds).size === evidenceIds.length, "Evidence IDs must be nonempty and unique.");
    const events = loadEvents(folder);
    for (const item of evidence.items) {
      if (!["codex", "manus", "perplexity", "manual", "apple", "appstoretracker", "openalex"].includes(item.retrieval?.mechanism)) continue;
      // Translating IDs to URLs is the researcher's job. Validate trace links for web URLs in the bundle.
      if (!/^https?:\/\//i.test(item.source?.url_or_id ?? "")) continue;
      const url = new URL(item.source.url_or_id).href;
      const matches = events.filter((event) => event.kind === "source" && event.disposition === "used"
        && event.url === url && event.query_id === item.retrieval.query_or_task_id
        && (run.trace_policy !== "strict-v1" || event.provider === item.retrieval.mechanism));
      requireValue(matches.length, `Evidence ${item.evidence_id} must link a used source event via its query ID.`);
      if (run.trace_policy === "strict-v1") {
        requireValue(matches.some((event) => Date.parse(event.observed_at) === Date.parse(item.source.retrieved_at)),
          `Evidence ${item.evidence_id} needs the linked source's observed_at as retrieved_at, not the bundle creation time.`);
      }
    }
    const calculations = checkPath(calculationFile, "file")
      ? evaluateCalculations(readJson(calculationFile), run.research_id, evidenceIds) : null;
    if (action === "save-evidence") {
      writeJson(path.join(folder, "evidence.json"), evidence);
      return { run_id: id, status: "open", evidence_count: evidenceIds.length };
    }
    const open = openQueryIds(events);
    requireValue(run.trace_policy !== "strict-v1" || open.length === 0, "Close pending queries before finishing: " + open.join(", "));
    const decision = readJson(args[1]);
    requireValue(decision.schema_version === "1.0" && decision.research_id === run.research_id && nonempty(decision.decision_id)
      && outcomes.has(decision.outcome) && nonempty(decision.rationale) && ["low", "medium", "high"].includes(decision.confidence)
      && Array.isArray(decision.open_questions) && decision.open_questions.every(nonempty)
      && decision.automatic_handoff === false, "Invalid decision or run research ID mismatch.");
    requireValue(Array.isArray(decision.critical_evidence_ids) && decision.critical_evidence_ids.every((id) => evidenceIds.includes(id)),
      "Decision references evidence missing from this bundle.");
    const summary = decision.rationale.trim();
    writeJson(path.join(folder, "evidence.json"), evidence);
    writeJson(path.join(folder, "decision.json"), decision);
    write(path.join(folder, "decision.md"), [
      "# Research decision", "", `Outcome: ${decision.outcome} (${decision.confidence} confidence)`,
      "", summary, "", "## Evidence", "",
      ...decision.critical_evidence_ids.map((id) => "- " + id),
      ...(calculations ? ["", "## Calculations", "", ...calculations.items.map((item) =>
        `- [${item.calculation_id}](calculations.json): ${item.result.value} ${item.result.unit}. ${item.decision_use}`)] : []),
      "", "## Open questions", "", ...decision.open_questions.map((q) => "- " + q), "",
    ].join("\n"));
    const closed = { ...run, status: "completed", completed_at: now(), outcome: decision.outcome,
      summary, open_questions: decision.open_questions };
    writeJson(path.join(folder, "run.json"), closed);
    refreshIndex(research, runs);
    return closed;
  });
}

try {
  console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
