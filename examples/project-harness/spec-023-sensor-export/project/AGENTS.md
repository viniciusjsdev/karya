# Sensor export project guidance

- Treat `docs/project/overview.md` and accepted ADRs as project truth.
- Execute bounded changes only from a validated Spec and resolved execution manifest.
- Use `$normalize-sensor-samples` when importing or comparing raw sensor samples.
- Preserve raw input order and never invent tie-breaking behavior.
- Return `needs_design` for a consequential absent decision.
- Keep `.harness/runtime/` temporary and outside `.codex/`; resume the recorded implementation thread after design resolution.
- Do not use subagents as the normal specialization path.

## Documentation maintenance

When adding, changing, moving or deleting documentation, update affected references and required reading for the task. Check changed links once, preserve correct entries and keep this list current when routes change.

<!-- karya-documentation-routes -->
- `AGENTS.md`
- Index `.codex/references/project-harness.md`
- `.agents/skills/` — normalization procedures
