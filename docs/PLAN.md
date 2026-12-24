# ReAmplify build plan

## Build status (updated after the first build pass)

| Phase | State | Evidence |
|---|---|---|
| 1 Core engine | Done | 41 tests incl. unknown-never-scores, hypotheses-not-evidence, independent-evidence rule, stage rules, tech levels, human decision |
| 2 Ingestion | Done | CSV, JSON/NDJSON, Markdown, text, HTML. Provenance, dedupe, flags, SSRF-safe public fetch |
| 3 Model layer | Done | Bedrock Nova chain tested live. Injection test passed with a real model |
| 4 Innovator workspace | Done | Real-browser run, 17 checks, desktop and 390 px |
| 5 Platform and auth | **Not done** | Blocked on D1. Local mode only: no sign-in, JSON file storage |
| 6 Evaluator workspace | Done (local) | Rounds, submissions, evaluation, human decision, appeals |
| 7 Static verification | Done | Real clone and read of a public repo. Never runs submitted code |
| 8 Live and runtime verification | Not started (deferred by MVP boundary) | |
| 9 Demo video verification | Not started (deferred by MVP boundary) | |
| 10 Validation and teardown | **Not done** | No AWS resources exist yet, so there is nothing to tear down. Bedrock is pay per call |

160 unit and API tests, 6 typechecks and the 17-check browser run pass. Test doubles stand in for models in unit tests only.

Known limits found while building: web search is not configured, so technical and market criteria usually stay unknown. Duplicate detection is word overlap only. The 0.8 duplicate threshold and the example rubric thresholds are unvalidated placeholders. Static reading reaches technology level 2 and claim status "partly verified" at most.

Product name: ReAmplify (final). Source of truth for product scope: `docs/PROJECT_CONTEXT.json`.
Status: **draft for approval**. Nothing below is built yet. Items marked `UNVERIFIED` have not been checked against a source this session and must be checked before use.

## 1. Decisions that block the build

| # | Decision | Why it blocks | Needed from |
|---|---|---|---|
| D1 | Amplify generation | **Resolved: Gen 3.** The rules say "the new AWS Amplify". See `docs/SUBMISSION_CHECKLIST.md` | Done |
| D2 | Deadline and judging | **Resolved:** due Jan 15, 2027 11:59 p.m. PT. Judging Jan 16 to Feb 12, finalist revisions in the week of Feb 1. The app must stay live throughout | Done |
| D3 | MVP boundary | **Resolved: no cut.** Two more developers join. Submit first, label unfinished capabilities In development, roll out after | Done |
| D4 | Final product name. | **Resolved: ReAmplify.** The name is fixed (2026-12-24), so resource tags and package names stay `reamplify`. | Done |

Non-blocking decisions are in `docs/PENDING.md`.

## 2. Principles that shape the code

Taken from `PROJECT_CONTEXT.json`. Each one becomes a testable rule:

- **Missing evidence is `unknown`.** The scoring type has no numeric default. A criterion with no evidence has status `unknown` and contributes nothing, never 0 and never a guess. A test must fail if an unknown criterion produces a number.
- **Provenance on everything.** Every claim carries source, access method, retrieval time and content hash.
- **Observation vs hypothesis.** Simulated interviews and model-generated claims are typed `hypothesis` and cannot be cited as evidence.
- **Artifacts are untrusted data.** Submitted text never reaches a model as instructions. Model calls take artifacts in a delimited data channel and return schema-validated output.
- **Stage-aware.** An artifact that a round does not require is `not_applicable`, never a penalty. Enforced in the stage config type, with tests.
- **No automatic final rejection.** Verdicts are recommendations. A human decision record is a separate, required entity.
- **Everything auditable.** Rubric versions are immutable. Every score links to its evidence and to the rubric version used.

## 3. Platform decision (open: D1)

Options generated, then attacked.

**A. Amplify Gen 3** (Postgres 17, Better Auth, PostgREST-compatible data API, Lambda via SAM, backend SDK `@aws-amplifygen3/backend-client-js`).
- For: relational model fits evidence, provenance and rubric versioning. Row-level security gives the organisation isolation the spec asks for. AWS directs new web apps to it.
- Against: launched Nov 2026, so documentation and community experience are thin. Needs `aws amplifygen3`, which your installed CLI (2.34.25) does not have. Local development needs Docker or Finch, and neither is installed. Backend regions are limited to 9 (us-east-1 is included). On the free Basic plan a backend idle for 7 days is paused and requests do not wake it, so a judge opening the app late sees a dead backend until someone runs `aws amplifygen3 backend resume`. Basic allows 2 backends and 1 GB of database per branch. Functions use SAM, not CDK, which splits infrastructure-as-code across two tools and complicates one-command teardown.

**B. Amplify Gen 2** (AppSync, DynamoDB, Cognito, TypeScript backend on CDK).
- For: mature, TypeScript-native, sandbox deploys without Docker, same CDK toolchain as the workers. Existing Gen 2 apps keep running per the AWS announcement.
- Against: AWS now recommends Gen 3 for new apps. DynamoDB needs access patterns fixed in advance, which suits poorly the exploratory queries over evidence and provenance. The docs mark Gen 1 end of life as 1 May 2027. A Gen 2 end-of-life date was not found.

**C. Amplify Hosting only, own backend on CDK** (Cognito, DynamoDB or Aurora, Lambda, Step Functions).
- For: full control and one IaC tool.
- Against: drops "Amplify Auth/Data" from the proposal. Likely weakest on a hackathon that scores Amplify usage. Most code to write.

**Unconventional constraint, applied to all options:** the intelligence engine is a pure TypeScript library with no AWS imports. Amplify, S3, Bedrock and the database sit behind ports. This keeps the engine testable on a laptop, lets you run it from manually imported files with no cloud at all, and reduces switching between A and B to rewriting adapters.

**Provisional recommendation:** A if D1 allows it and the three prerequisites pass (upgrade AWS CLI, install Docker Desktop or Finch, confirm teardown commands). Otherwise B. Reason: the relational evidence model and RLS org isolation are the two requirements where Postgres clearly beats DynamoDB. This is reversible only at the adapter layer, which is why the engine stays AWS-free.

What would change this: the hackathon names a generation, the Docker or CLI prerequisites fail, or the idle-pause behaviour cannot be worked around within budget (Pro plan is USD 20 per month per the AWS pricing page).

## 4. Repository layout (npm workspaces, TypeScript everywhere)

```
packages/
  core/        domain types, rubric engine, evidence model, verdict logic, stage config. No I/O.
  ingest/      source adapters and import parsers, normalisation, dedupe.
  agents/      model port, role prompts, fallback chain, output schemas.
  verify/      repo analysis, sponsor-technology levels, demo dossier model (later phases).
apps/
  web/         React workspaces: Innovator and Evaluator.
infra/         CDK app for workers, storage, budgets, tags (and Amplify resources if Gen 2).
scripts/       status (inventory) and destroy (preview, confirm, delete).
docs/          PROJECT_CONTEXT.json, PLAN.md, PENDING.md, later ARCHITECTURE.md.
data/imports/  git-ignored user-provided source files.
```

Stack follows your standing preference: TypeScript, React, Node, AWS CDK. No Python.

## 5. Source acquisition (answers your note on blocked APIs)

Every source goes through one interface, so a blocked API only changes the adapter, never the engine.

`SourceAdapter` produces `RawRecord`: `sourceId`, `sourceUrl?`, `accessMethod`, `retrievedAt`, `contentHash`, `rawText`, `fields`, `licenseNote` (default `unknown`).

Access methods, in priority order:

1. **`user-import`:** you download a file, drop it in `data/imports/` or upload it in the app. Works for every source today. Parsers: CSV, JSON, Markdown, plain text, saved HTML first. Other formats when a real sample needs them.
2. **`official-api`:** documented, permitted APIs. Candidates, all `UNVERIFIED` (terms, rate limits and fields to be read from current docs before use): GitHub issues, arXiv, OpenAlex, Semantic Scholar.
3. **`public-fetch`:** pages that are public and whose terms and `robots.txt` allow it, fetched with a rate limit.

Rules:
- I will not guess a source's export schema. For BigIdeasDB, PainOnSocial, Smart India Hackathon and Y Combinator, send one real sample file each. I write a mapping profile from the sample. Until then the generic importer asks you to map columns.
- BigIdeasDB documents account-level export in several formats (page seen in search, full text not read: HTTP 429). Whether exported data may be processed by AI or shown in a public demo is `unknown`. Read each tool's terms, and until then keep imports private to the importing organisation.
- BigIdeasDB's own site says it collects Reddit data through a "proprietary session-based method" after Reddit's access changes. The legal status of that is `unknown`. Do not put Reddit-derived rows into a public demo or screenshots until checked.
- Normalisation step 2 of the spec (extract problem, preserve provenance, group duplicates, separate observation from hypothesis) runs on `RawRecord`s and produces `ProblemRecord`s. Duplicate grouping starts with normalised-text hashing and embeddings behind a port, and gets benchmarked on your real data before a method is chosen.

## 6. Phases

Each phase ends with passing tests and a short verification note. Phases 1 to 3 use no AWS account.

| Phase | Output | Verification |
|---|---|---|
| 0. Foundation | Repo, docs, git, `.gitignore`, `AGENTS.md`. Done in this session. | JSON valid, counts match spec |
| 1. Core engine | Domain types, rubric engine with `unknown` handling, evidence and provenance model, stage config with `not_applicable`, verdict logic. | Unit tests, including: unknown never scores, unrequired artifact never penalises, hypothesis never counts as evidence, rubric weights sum check |
| 2. Ingestion | Adapter interface, generic importer, mapping profiles from your samples, normalise, dedupe. | Round-trip tests on your real sample files, provenance preserved |
| 3. Model layer | Model port, fallback chain, role agents (Research, Market, Technical, Skeptic) with schema-validated output, prompt-injection harness. | Benchmark on your known-genuine vs known-solved problems. Injection test suite passes |
| 4. Innovator workspace | Web UI: import, problem list, dossier, rubric editor, verdict with uncertainty and "what would change this". | Browser verification with Chromium at 390 and 1440 px |
| 5. Platform and auth | Amplify backend, org isolation, storage, async job runner. | Cross-org access test fails closed |
| 6. Evaluator workspace | Competition and round config, artifact intake, stage-aware evaluation, eligibility layer, human review queue, decision audit log. | Tests for the "no penalty for unrequired deliverable" rule |
| 7. Static verification | Repo analysis (claims to code, placeholders, mocks), sponsor-technology levels 0 to 2 from repo evidence. | Fixture repos with known mocks |
| 8. Live and runtime verification | Browser journeys, API tests, sandboxed workers, levels 3 and 4. | Sandbox escape and egress tests |
| 9. Demo video verification | Frames, OCR, transcript, timestamped dossier. | Fixture videos with known staged content |
| 10. Validation and teardown | Metrics harness with ground truth, one-command destroy tested end to end. | Destroy leaves zero tagged resources |

Per your preference, anything needing you goes to `docs/PENDING.md` and the feature is built behind a clear "not configured" error, so building continues.

## 7. Proposed MVP boundary (open: D3)

**Include:** Phases 1 to 6, plus Phase 7 repo analysis. This delivers Innovator Mode end to end, and Evaluator Mode for problem-only, solution-proposal and static prototype review.

**Defer:** Phases 8 and 9 (executing untrusted code, live browser tests, video).

Why: those two phases carry the highest risk (untrusted code execution, network isolation, video processing) and the least certainty. A half-built sandbox is a security liability, and an unverified feature shown in a demo is exactly what Evaluator Mode is meant to catch. If the deadline allows more after Phase 7, Phase 8 comes next.

Attack on this proposal: it demotes "multimodal demonstration verification", which the proposal presents as a headline capability. If judges weigh that heavily, deferring it costs score. The counter-evidence needed is the judging rubric, which you have not shared.

## 8. AWS infrastructure and teardown

Requirements from your standing preference: everything destroyable with one confirmed command.

- Every resource tagged `Project=reamplify`. Destroy targets the tag, so the other projects in the same account stay untouched. Your account holds other projects (several CLI profiles exist), and your active role has administrator access, so scoping by tag is mandatory, not optional.
- No `RemovalPolicy.RETAIN`, enforced by a test over the synthesised template.
- No always-on billable resources: no NAT gateway, no RDS or Aurora instance, no EC2, no OpenSearch.
- Verification workers (Phase 8) run as on-demand tasks only.
- `scripts/status`: lists every tagged resource and its estimated cost driver.
- `scripts/destroy`: previews the list, requires typed confirmation, deletes stacks, then sweeps leftovers (log groups, S3 objects, SSM parameters under the project path). Leaves the shared `CDKToolkit` bootstrap stack alone.
- AWS Budgets alert with a threshold you choose (PENDING). A forgotten Bedrock loop is the likeliest cost surprise.
- Sandbox network isolation (spec: restrict network access) conflicts with "no NAT gateway": private subnets without NAT have no internet, which is what we want for untrusted code, but dependency installs then need a pre-built image or a VPC endpoint. Decide at Phase 8.
- Gen 3 teardown commands: `aws amplifygen3 app` and `branch delete` exist per the docs. The "Create and delete an app" page was not read. Verify before relying on it.

## 9. Model access

- Bedrock is reachable from your account (129 foundation models listed in us-east-1). Listing a model does not mean access is granted. Per-model access must be tested in Phase 3.
- Fallback chain per your preference: Bedrock first, then a free or open model behind the same port, chosen by benchmark on your real problems. No model is named in the plan because none has been benchmarked.
- Model output is always schema-validated. Evidence quotes must match the source text exactly or the item is dropped.

## 10. Risks (carried from the spec, plus findings)

- No MVP boundary yet (D3).
- Evaluator-side pain has no firsthand evidence in the spec. It is a hypothesis until an organiser confirms it.
- Success metrics have no baseline, target or ground-truth method. Phase 10 defines them with you.
- YouTube: downloading videos is likely not permitted, and caption download via API is limited to the video owner (`UNVERIFIED`, check at Phase 9). Direct upload and transcript upload are the dependable paths.
- Gen 3 launch maturity and idle-pause behaviour (section 3).
- Imported third-party data terms (section 5).
