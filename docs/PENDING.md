# Pending: items that need you

Blocking decisions are in `docs/PLAN.md` section 1 (D1 to D4). This file lists the rest.

## Data to provide
- [ ] One real sample export from each source, saved to `data/imports/` (git-ignored): BigIdeasDB, PainOnSocial, Smart India Hackathon problem statements, Y Combinator requests. Needed for Phase 2.
- [ ] Your own past problem-discovery records, split into problems you judged genuine and problems you rejected because a solution already existed. This is the ground truth for Phase 3 and Phase 10. Without it, "accuracy" cannot be measured.
- [ ] Terms check: may exported data from each tool be processed by AI and shown in a public demo? Record the answer per source here.

## Machine and account
- [ ] Upgrade AWS CLI v2 (installed 2.34.25 has no `amplifygen3` command). Required only if D1 selects Gen 3.
- [ ] Install Docker Desktop or Finch. Required only if D1 selects Gen 3.
- [ ] Choose a monthly budget alert threshold for the AWS account.
- [ ] Confirm the target AWS profile and region. Current default is region `us-east-1`. Several profiles exist on this machine, and the default identity has administrator access.
- [ ] Confirm Bedrock model access for the models used in Phase 3.

## Product
- [ ] Design direction for `DESIGN.md`: reference sites, mood, colours, or "propose three options".
- [x] Final product name (D4): ReAmplify, fixed on 2026-12-24.
- [ ] Judging criteria for the hackathon, if published. They decide how much weight Phase 9 deserves.
- [ ] One hackathon organiser or accelerator reviewer willing to describe their evaluation process. Evaluator-side pain has no firsthand evidence yet.

## Added during the build
- [ ] Web search provider and key (for example a free-tier search API). Without it the Research, Market and Technical agents can only read your imported records and pages you supply, so criteria such as software solvability stay unknown. The port exists (WebSearchPort). Verify the provider's current terms before wiring it.
- [ ] Submit Anthropic's use-case form for this AWS account. Claude models on Bedrock currently fail with "use case details have not been submitted". Only Amazon Nova models respond today (Nova 2 Lite, Nova Pro, Nova Lite). Order in the chain is a placeholder: nothing has been benchmarked.
- [ ] Approve or replace the provisional design in DESIGN.md.
- [ ] Confirm the rubric thresholds (qualify, reject, minimum coverage). The proposal gives criteria and weights only.
- [ ] Hand-labelled sample of near-duplicate problems, to tune the 0.8 similarity threshold.
- [ ] Decide how organisers' sponsor-technology rules are supplied (custom detection specs exist in code but have no UI).
- [ ] D1 to D4 in docs/PLAN.md section 1 are still open. Deployment (Phase 5) and the destroy script (Phase 10) wait on D1.

## Updated after reading the official hackathon rules
- [x] D1 and D2 are resolved (see docs/PLAN.md and docs/SUBMISSION_CHECKLIST.md).
- [x] AWS CLI upgraded to 2.43.7 and the Amplify skill installed (see `docs/AGENT_TOOLKIT_PROOF.md`).
- [x] Category tag: workplace efficiency.
- [ ] PainOnSocial and BigIdeasDB: the owner will create accounts later and send one export from each. Until then they stay pending.
- [x] Scope: no cut. Submit first, mark unfinished capabilities In development, roll out with the two other developers.
- [x] Web search: Tavily key is in `.env` (git-ignored). Adapter built and tested live.
- Not needed now: Docker (only for running the Amplify backend on this computer), the Anthropic use-case form (Nova models work).
## Legal and privacy (added with the consent work)
- [ ] Fill the `[TODO: ...]` placeholders in `apps/web/src/legal/config.ts`: contact email, grievance officer, address, governing law, log retention.
- [ ] Have a lawyer review the three legal pages with `docs/LEGAL_REVIEW.md`, then set `reviewedByLawyer: true`.
- [ ] In the Tavily account, confirm "Allow use of query data" is off. This cannot be checked from the repository.
- [ ] Decide whether to use Bedrock's zero-retention mode for sensitive deployments. The default retains data for abuse monitoring.
- [ ] Set CloudWatch log retention before any hosted deploy, and match the figure to the privacy policy.

## Shared library, collection and models (added 2026-12-14)
- [ ] A Stack Exchange key from Stack Apps. Without it the quota is 300 requests a day. With it, 10,000 (per their docs).
- [ ] A GitHub token (no scopes needed). Without it search is 10 requests a minute, with it 30.
- [ ] Groq keys in `.env` as `GROQ_API_KEYS=key1,key2,key3` (several keys, from the owner's own accounts). Then set the same value as an Amplify secret for `preview` and `production`. Groq's terms on several accounts were not read in full, so the owner takes that risk.
- [ ] A schedule that calls `POST /api/library/collect` with the `x-collect-token` header. Plan: an EventBridge schedule and a small function. Until then, run it by hand with `curl`.
- [ ] A keep-alive so the free plan does not pause the backend after 7 days. Plan: the same schedule calling `/api/health` and one database read.
- [ ] Ask the owners of Hacker News, Stack Exchange and GitHub, or a lawyer, whether storing excerpts is fine. The adapters record what the public docs say and nothing more.
- [ ] Measure the shared-library match: collect pairs of problems a person judges the same or different, then pick the overlap threshold from them. The current threshold (0.45 and 4 shared words) is a guess that let one real pair through.
- [ ] Remove `.env` copies of `COLLECT_TOKEN` when the schedule exists, or rotate it.
- [ ] Groq: decide which model to use and compare its verdicts with Nova on the same inputs before relying on it. Keys 5 and 6 add no capacity because they share an organisation with key 4.

## From the outside review of 2026-12-14
- [ ] Re-record the sample dossier (`apps/server/src/samples/sample-dossier.json`) with rubric version 2. The recording still shows version 1, where unmet market need scored 7/10 from one vendor site.
- [ ] Cold start: the first request after a deploy or a long idle can return 504. A keep-alive would remove most of it.
- [ ] Find the cause of the empty 504 on the first request after a production deploy.
- [ ] Remove the three test topics from the production shared library (needs `aws amplifygen3 db query`, which needs Docker).
- [ ] Run the AI agent review again with drop-down support and a second model, and see whether any agent finds `/llms.txt` or the demo API by itself.
## Lab ranking (owner decisions, open)
- [ ] YouTube download route for the demo video, paused for now: a PC worker you run, or a proxy service. Not decided.
- [ ] Delete the unused eamplify_novamicro integration, or keep it. Not decided.
- [ ] Which past competitions to backtest the Lab's scores against. Not decided. Until then the weights, the floor of 2 and the 70% rule are untested proposals.
