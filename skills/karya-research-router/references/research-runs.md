# Durable research runs

Before retrieval, use one run for the approved decision and scope, even when it spans several tasks, markets, or sessions. Resume the same open run if its scope is unchanged. Start a linked run for a new round, a new scope, or a follow-up after closure. The approved consumer project owns the history; never use the Karya package checkout or a public repository as the data destination unless that is explicitly intended. If there is no authorized writable project, deliver the research artifacts privately and disclose that no run was persisted there.

Under the consumer project, the helper maintains:

- `research/index.md`: most recent completed outcome, open questions, and links to runs. It is generated; the helper refuses to replace an unrelated existing index.
- `research/runs/<id>/plan.md`, `route.json`, and `run.json`: approved plan, deterministic route, and lifecycle metadata.
- `search-log.jsonl`: append-only query, source, failure, and query closure events; captured by the researcher, not automatic provider telemetry.
- `calculations.json`: optional reproducible calculations, with inputs, evidence IDs or assumptions, arithmetic steps, units, and decision use.
- `evidence.json`, `decision.json`, and `decision.md`: normalized bundle, optional handoff decision after explicit validation, and its human-readable summary.

## Commands

Run the local Node script from its installed skill location. Paths after the command name are provided by the authorized caller.

```text
node <skill-root>/scripts/research-run.mjs begin <project-root> <run-id> <plan.md> <route.json> [previous-run-id]
node <skill-root>/scripts/research-run.mjs resume <project-root> <run-id>
node <skill-root>/scripts/research-run.mjs record <project-root> <run-id> <event.json>
node <skill-root>/scripts/research-run.mjs save-evidence <project-root> <run-id> <evidence.json>
node <skill-root>/scripts/research-run.mjs save-calculations <project-root> <run-id> <calculations.json>
node <skill-root>/scripts/research-run.mjs finish <project-root> <run-id> <evidence.json> <decision.json>
```

Use IDs like `2026-12-21-01`. Run `route-research.mjs` first, then `begin` before the first search. Keep the route request ID as `research_id` in both output artifacts. Do not invoke validation merely to close a collection-only task: use `save-evidence` and leave the run open. Run the Market Validation Harness validator before `finish` when validation was explicitly requested. Read `research/index.md` and use `resume` to see plan, route, event count and the predecessor's decision and open questions. Read the prior evidence or log only as needed. A completed run cannot be appended to or overwritten by the helper.

## Event inputs

Submit one sanitized event for each exact query or direct URL lookup **before** requesting it. Do not group different queries under a summary. The helper returns an ID and the UTC recording time. Log each visible result URL with a disposition (including misses or discards) or a failure against that ID, using the UTC time actually observed, not the bundle generation time. Here are examples with illustrative timestamps; use the timestamps and query ID of your run:

```json
{"kind":"query","task_id":"TASK-001","provider":"codex","query":"official first-instance labor statistics"}
```

```json
{"kind":"source","task_id":"TASK-001","provider":"codex","query_id":"EV-0001","observed_at":"2026-12-21T04:27:00Z","url":"https://example.org/report","disposition":"used","reason":"Original report with a defined period and unit."}
```

```json
{"kind":"failure","task_id":"TASK-001","provider":"codex","query_id":"EV-0001","observed_at":"2026-12-21T04:27:02Z","reason":"Regional table unavailable; no regional estimate reported."}
```

Close the query even if it returns zero results. `complete` means every visible URL was logged, not that the web or market was exhaustively searched. Use `partial` and explain truncation, sampling, or unknown result count; use `failed` after a failure event. Automated tools may omit results; never claim complete coverage of results they did not expose.

```json
{"kind":"query_end","task_id":"TASK-001","provider":"codex","query_id":"EV-0001","observed_at":"2026-12-21T04:27:03Z","coverage":"partial","visible_result_count":null,"reason":"Provider exposed only a truncated list; available sources were screened."}
```

Use `used`, `duplicate`, `excluded`, or `inaccessible` for source dispositions. For used web evidence, link `retrieval.query_or_task_id` to the query event, match the provider and URL, and set `source.retrieved_at` to the source event's `observed_at`. Keep period, unit, publication date and dependence group in the evidence as applicable. For reuse without a fresh external lookup, log a `manual` history lookup and its current observation time; preserve original collection time separately in `limitations` plus the prior run/evidence ID in the event reason. Recheck time-sensitive claims when they affect the decision.

New runs require these trace fields, and `finish` rejects open queries. Existing runs keep their original policy and are never backfilled; do not invent timestamps or search history.

## Decision-driving calculations

After `save-evidence`, pass a bundle like this to `save-calculations`. Save material formulas (not merely a prose estimate), including separate scenarios for ranges. Each input has one evidence ID or one explicit assumption; each step names its unit and uses two previous input/step IDs. Supported operations are `add`, `subtract`, `multiply`, and `divide`. The helper recalculates results and links them from the decision when the run closes; it does not verify the meaning of units or establish that assumptions are true. Do not use binary floating-point arithmetic here as authoritative financial settlement.

```json
{
  "schema_version":"1.0",
  "research_id":"MR-EXAMPLE",
  "items":[{
    "calculation_id":"CALC-01","title":"Monthly VPS estimate","decision_use":"Compare to the pilot budget.",
    "inputs":[
      {"id":"usd","value":24,"unit":"USD/month","evidence_id":"PRICE-01"},
      {"id":"fx","value":6,"unit":"BRL/USD","assumption":"Planning rate, not a current exchange quote."}
    ],
    "steps":[{"id":"cost","op":"multiply","args":["usd","fx"],"unit":"BRL/month"}],
    "result_id":"cost","decimals":2
  }]
}
```

Keep credentials, signed links, private record data, transcripts, and raw provider payloads out of plans, search terms, reasons, evidence, and commits. The helper checks obvious URL credential fields, not arbitrary text. Before a Git commit, review all saved material and its intended audience. These commands only operate on files; they do not fetch URLs, spend, or authorize another workflow.
