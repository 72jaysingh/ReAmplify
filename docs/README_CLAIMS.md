# README claims ledger

`README.md` is written as the finished product and is the target for the build. This file records, row by row, what is true today. The repository stays private until every row is `built` and `npm run release:check` passes.

Status values: `built` (done and checked, evidence given), `partial` (some of it exists), `planned` (not built), `confirm` (needs a decision from the team).

Last updated against the repository at the commit that added this file. Update a row in the same commit that changes the code.

| # | Claim in the README | Status | Evidence, or what is missing |
|---|---|---|---|
| 1 | Unknown has no score field and an invented score fails validation | built | `packages/core` tests (assessment and evaluate) |
| 2 | Results are an interval, with Rejected and Qualified decided by the bounds | built | `packages/core` tests, live dossier |
| 3 | Hypotheses and model reasoning cannot back a score | built | core tests, mutation check, live run |
| 4 | Criteria can require independent evidence | built | core test, server test, live run |
| 5 | An agent quote counts only if it appears verbatim in the source | built | `packages/agents` tests, live run (fabricated quotes dropped) |
| 6 | Rubric versions are immutable and stored with their hash | built | core tests, server test (409 on reuse of a version) |
| 7 | Stage rules: required, allowed, ignored. Missing optional artifact has no effect. Missing required is flagged, not scored down | built | core and server tests |
| 8 | Imports: CSV, JSON, NDJSON, Markdown, text, HTML with provenance, skipped-row reasons, mapping confirmed by the user, injection flags | built | `packages/ingest` tests, browser run |
| 9 | BigIdeasDB and PainOnSocial exports import, with terms recorded per source | partial | Generic importer and terms field work. No source-specific profile yet: needs one real export per source |
| 10 | Smart India Hackathon and Y Combinator problem files import | partial | Same as row 9. Needs real sample files |
| 11 | GitHub issues and research publications through official APIs | planned | No adapter written. API terms not yet read |
| 12 | Public pages fetched with rate limit, no private hosts, robots.txt, no JavaScript | built | Read ycombinator.com/rfs and three pages returned by search, live. Refusals (private hosts, robots, redirects, size) unit-tested |
| 13 | Web search results feed the agents | built | Tavily adapter, opt-in per investigation. Live run on a synthetic problem raised evidence coverage from 30% to 85%. Unit and API tests |
| 14 | Near-duplicate grouping by word overlap | built | ingest tests. Embedding-based grouping is listed as future scope |
| 15 | Four agents (research, market, technical, skeptic) with cited quotes | built | live runs against Amazon Nova |
| 16 | Prompt injection in sources is reported and does not change the result | built | live run with an injected document. Unit tests |
| 17 | The rubric engine, not a model, computes the verdict | built | core and agents tests |
| 18 | Dossier: ruling, interval bar, criteria table, evidence ledger, what would change this | built | real-browser run, screenshots |
| 19 | The user can edit a rubric (criteria, weights, thresholds, rules) and each change makes a new version | partial | API supports versions. The Innovator UI has no rubric editor. Round setup in Evaluator Mode does create a rubric |
| 20 | Competitions and rounds configured independently, including stage, artifacts, weights, mandatory technologies, video-for-deployment switch | built | server tests, browser run |
| 21 | Shortlisting rules per round | planned | Not in the round schema |
| 22 | Only required or allowed artifacts are read. Others are listed as not read | built | server test, browser run |
| 23 | Claims are correlated across pitch, documentation, repository and demo | partial | Claims are checked against the repository. No correlation across the other artifacts |
| 24 | Repository analysis: read only, claim-to-code mapping, placeholders and mocks, dependencies, symlinks skipped, read limits | built | verify tests, live clone of a public repo |
| 25 | Live application testing in an isolated browser worker | planned | Deployed URLs are recorded only |
| 26 | Runtime verification from redacted logs and service metadata | planned | Not built |
| 27 | Quality checks: performance, accessibility, security, regression | planned | Not built |
| 28 | Untrusted code runs in isolated, resource-limited containers | planned | Nothing in the product runs submitted code yet |
| 29 | Sponsor technology levels 0 to 2 from repository evidence | built | core and verify tests, live run |
| 30 | Sponsor technology levels 3 and 4 from runtime evidence | planned | Level logic exists. No source of runtime evidence yet |
| 31 | Organisers can add their own technologies with detection rules | partial | Supported in code. No UI to enter them |
| 32 | A service outage during a check is retried and sent for review | partial | Outcome is `unverified` with a retry note. No automatic retry loop |
| 33 | Demo video verification (captions, frames, OCR, interaction sequences, correlation, timestamped findings, fallbacks) | planned | Video artifacts are recorded only. Multimodal analysis not built |
| 34 | Three decision layers produce advance, hold or decline recommendations | built | core and server tests |
| 35 | Named human decision with reason, override flag, appeals, rubric hash on every record | built | server tests, browser run |
| 36 | A human review queue | partial | Submissions list shows who awaits a decision. No dedicated queue view |
| 37 | An audit log of evidence, rubric hash and overrides | partial | Each decision record carries them. No log view or append-only store |
| 38 | `npm run deploy` deploys to AWS through Amplify | planned | Blocked on decision D1 (Amplify generation) |
| 39 | `npm run aws:status` and `npm run aws:destroy` | planned | Nothing deployed yet, scripts not written |
| 40 | All AWS resources are tagged, none retained, nothing bills while idle | planned | `infra/` does not exist |
| 41 | Amplify hosting, authentication and PostgreSQL with row-level security | planned | Local mode only. Organisation scoping exists in the storage port |
| 42 | Local server: loopback only, unknown Host and Origin rejected, no sign-in | built | server tests |
| 43 | Model chain on Amazon Nova with a call budget and fallback | built | live runs, agents tests |
| 44 | Anthropic Claude models as an optional fallback | partial | Supported by configuration. Not exercised: the AWS account has not submitted Anthropic's use-case form |
| 45 | OpenAI-compatible server in the fallback chain | partial | Unit-tested with stubs. Never run against a real server |
| 46 | Technical stack statements (TypeScript strict, React 19, Vite, Hono, Vitest, Playwright, plain CSS with design tokens) | built | `package.json` files, `DESIGN.md` |
| 47 | Commands: `npm start`, `npm test`, `npm run typecheck`, `npm run e2e:browser` | built | All were run |
| 48 | `npm run dev -w @reamplify/web` | partial | Defined in `apps/web/package.json`. The dev server itself was not run |
| 49 | Environment variables in the Configuration block | built | Read in `apps/server/src/main.ts` |
| 50 | Screenshots are of the real interface | built | Captured by `scripts/e2e-browser.mjs`. Retake after any visible UI change |
| 51 | Team: Utkarsh Singh, Jay Singh, Akash Tiwari, each with GitHub, LinkedIn and Portfolio links | partial | Names confirmed by the owner. The nine links are `#TODO-` placeholders until the owner supplies them |
| 52 | MIT License | confirm | `LICENSE` file added with holder "ZeCode Labs". Confirm the choice and the holder name |
| 53 | A published validation report and a public verification page | planned | Listed only as planned work. Metrics and ground truth not yet defined |
| 54 | Design: case-file visual system | confirm | `DESIGN.md` is provisional and not approved |
| 55 | Web search is opt-in per investigation and the key never appears in logs or errors | built | `packages/agents` search tests, `apps/server` tests |
