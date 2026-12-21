# Durable research runs

Before retrieval, use one run for the approved decision and scope, even when it spans several tasks, markets, or sessions. Resume the same open run if its scope is unchanged. Start a linked run for a new round, a new scope, or a follow-up after closure. The approved consumer project owns the history; never use the Karya package checkout or a public repository as the data destination unless that is explicitly intended. If there is no authorized writable project, deliver the research artifacts privately and disclose that no run was persisted there.

Under the consumer project, the helper maintains:

- `research/index.md`: most recent completed outcome, open questions, and links to runs. It is generated; the helper refuses to replace an unrelated existing index.
- `research/runs/<id>/plan.md`, `route.json`, and `run.json`: approved plan, deterministic route, and lifecycle metadata.
- `search-log.jsonl`: append-only event records. It records calls you log, not automatic browser or provider telemetry.
- `evidence.json`, `decision.json`, and `decision.md`: normalized bundle, optional handoff decision after explicit validation, and its human-readable summary.

## Commands

Run the local Node script from its installed skill location. Paths after the command name are provided by the authorized caller.

```text
node <skill-root>/scripts/research-run.mjs begin <project-root> <run-id> <plan.md> <route.json> [previous-run-id]
node <skill-root>/scripts/research-run.mjs resume <project-root> <run-id>
node <skill-root>/scripts/research-run.mjs record <project-root> <run-id> <event.json>
node <skill-root>/scripts/research-run.mjs save-evidence <project-root> <run-id> <evidence.json>
node <skill-root>/scripts/research-run.mjs finish <project-root> <run-id> <evidence.json> <decision.json>
```

Use IDs like `2026-12-21-01`. Run `route-research.mjs` first, then `begin` before the first search. Keep the route request ID as `research_id` in both output artifacts. Do not invoke validation merely to close a collection-only task: use `save-evidence` and leave the run open. Run the Market Validation Harness validator before `finish` when validation was explicitly requested. Read `research/index.md` and use `resume` to see plan, route, event count and the predecessor's decision and open questions. Read the prior evidence or log only as needed. A completed run cannot be appended to or overwritten by the helper.

## Event inputs

Submit a sanitized query before retrieval. The helper returns a unique ID within the run and UTC recording time. Record a result or failure against that ID:

```json
{"kind":"query","task_id":"TASK-001","provider":"codex","query":"official first-instance labor statistics"}
```

```json
{"kind":"source","task_id":"TASK-001","provider":"codex","query_id":"EV-0001","url":"https://example.org/report","disposition":"used","reason":"Original report with a defined period and unit."}
```

```json
{"kind":"failure","task_id":"TASK-001","provider":"codex","query_id":"EV-0001","reason":"Regional table unavailable; no regional estimate reported."}
```

Use `duplicate`, `excluded`, or `inaccessible` for sources not kept, and explain why. For included web evidence, set `retrieval.query_or_task_id` to its query event ID and `source.url_or_id` to the same public URL as the used event. Keep the evidence schema's retrieval time, scope and dependence group. If reusing a previous run without revisiting the source, log a `manual` history lookup with the prior run/evidence ID in the query, preserve the source's original retrieval date, and explain reuse in the event reason. For date-sensitive data explicitly recheck the relevant source. Separate new, reused, superseded, and still missing evidence in the new decision or summary.

Keep credentials, signed links, private record data, transcripts, and raw provider payloads out of plans, search terms, reasons, evidence, and commits. The helper checks obvious URL credential fields, not arbitrary text. Before a Git commit, review all saved material and its intended audience. These commands only operate on files; they do not fetch URLs, spend, or authorize another workflow.
