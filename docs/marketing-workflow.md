# Marketing Factory Workflow

## Goal

Prepare a product for commercial contact, create its campaign assets, execute only approved platform actions, and learn from real results. The product may have been built by any stack.

## Sequence

1. `commercial-launch-architect` creates positioning, offer, channel plan, account setup kits, campaign phases, KPIs, attribution, and experiments.
2. The human owner creates and secures required accounts using the kit.
3. `marketing-creative-builder` creates approved channel-ready copy, creative briefs/assets, variants, accessibility fields, and a manifest.
4. `karya-commercial-router` routes the next bounded operation:
   - Codex for strategy/artifacts;
   - human for account/security/confirmation/spend;
   - `manus-commercial-operator` for exact connected-platform execution.
5. Manus or the human returns an execution receipt; submission alone is not success.
6. `commercial-validation-analyst` reconciles plan, execution, metrics, cost, and feedback, then returns `scale`, `iterate`, `pivot`, `pause`, or `stop`.

## From evidence to brand to creative

Use the [brand reference workflow](../skills/commercial-launch-architect/references/research-informed-brand.md) when defining or materially changing public identity. Keep the reference in the consumer project, linked to the product brief and audience evidence. Reuse applicable approved work; missing evidence makes the affected new design a draft, not an automatic Research run or a block on unrelated work. Use the [creative objective matrix](../skills/marketing-creative-builder/references/creative-objectives.md) to distinguish discovery, consideration and tutorial, and carry the objective, audience relationship, proof and metric into validation. Propose brand changes after learning; do not overwrite approved guidance automatically.

## Creating an Instagram or other app account

Codex produces the complete setup package: handle options, display name, category, bio, link/UTM, profile visual brief, contact fields, professional settings, Meta connection checklist, security/recovery steps, and first content.

The human performs live account creation, accepts terms, confirms username availability, enters organization-owned contact details, completes CAPTCHA/email/SMS/identity verification, creates the password, enables 2FA, stores recovery codes, and authorizes connectors. Those steps are not delegated to Manus.

## Platform research versus action

Finding influencers, communities, competitors, and content patterns is a read-only Research Factory task for `manus-platform-researcher`. Publishing, scheduling, approved contact, metrics retrieval, and CRM mutation are Commercial Factory tasks for `manus-commercial-operator`. Keep discovery and action separate.

## Credit control

Codex prepares strategy and final artifacts. Manus receives only the exact target, final content, timing, limits, confirmation, and expected receipt fields. Broad research, rewriting, optimization, and recipient discovery do not run inside the paid execution task.

The API coupling, portable skill IDs, connectors, structured outputs, asynchronous lifecycle, and human confirmation path are specified in `codex-manus-integration.md`.
