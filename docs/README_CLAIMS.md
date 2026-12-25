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
| 11 | GitHub issues and research publications through official APIs | partial | GitHub issue search is built (`packages/ingest/src/sources/github.ts`, real-response tests). Research publications are not |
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
| 41 | Amplify hosting and a permanent PostgreSQL database, with no sign-in (each browser's work is scoped by a random workspace code) | built | Deployed to `preview` and `production`. A record written before a redeploy was read back after it. Another workspace saw none of it. The table has row-level security on and no grants, because the server reaches it with the admin role and enforces the scope in code |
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
| 54 | Design: dark editorial visual system (violet on black, thin serif display type) | confirm | `DESIGN.md` is provisional and not approved by the team. It replaced the warm-paper case-file look on 2026-12-24 |
| 55 | Web search is opt-in per investigation and the key never appears in logs or errors | built | `packages/agents` search tests, `apps/server` tests |
| 56 | Privacy policy, terms and an AI-use page are in the app, linked from every footer | built | `apps/web/src/legal/`, checked by `scripts/e2e-browser.mjs` (render, footer links) |
| 57 | The legal text has been reviewed by a lawyer and has its contact, grievance, address and governing-law details filled in | confirm | `apps/web/src/legal/config.ts` holds `[TODO: ...]` placeholders and `reviewedByLawyer: false`. Each legal page shows a visible notice until this changes. See `docs/LEGAL_REVIEW.md` |
| 58 | The site shows no cookie banner and asks for no choice before use | built | `apps/web/src/App.tsx` renders none; e2e check "no cookie banner or choice is shown" |
| 59 | Actions that change data are guarded against cross-site requests without a cookie: the server refuses them unless the workspace code arrives in the `x-reamplify-workspace` header. Reading needs nothing | built | `apps/server/src/security.ts`, server tests ("cross-site request guard"), e2e |
| 60 | The last rubric used is remembered in local storage with no consent step | built | `apps/web/src/browserStore.test.ts`, e2e |
| 61 | A person can download all their data and delete it, with a typed confirmation | built | `GET /api/data/export`, `DELETE /api/data`, server tests, e2e (download, disabled delete button). Delete itself is covered by server tests, not by e2e |
| 62 | Text sent to the web search provider has personal data and secrets removed where recognisable | built | `packages/agents/src/screen.ts` and tests. It recognises listed patterns only, so it cannot catch everything. Names and free-text personal details pass through |
| 63 | Every AI result carries a notice that it can be wrong and must be checked | built | `AiNotice` in the dossier and evaluation pages, e2e does not yet assert it |
| 64 | Security headers (content security policy, frame, referrer, content-type) on every response | built | `securityHeaders` in `apps/server/src/security.ts`, server tests, e2e reports no CSP errors |
| 65 | The hosted version stores a random workspace code in browser local storage and says so in the privacy policy | built | `apps/web/src/legal/PrivacyPage.tsx` section "Browser storage", `browserStore.test.ts` |
| 66 | A landing page explains the product, what exists and what is in development | built | `apps/web/src/Landing.tsx` with `apps/web/src/landing/` and `apps/web/public/landing/` (ported from the standalone landing design). `landing.test.ts` checks its numbers against the recorded sample, e2e checks the headline, the illustration label and the in-development text. Its wording must follow this ledger |
| 67 | Evidence ledger entries are collapsed and open from a criterion's evidence id; a compact ruling stays in view while scrolling | built | `Dossier.tsx`, e2e (the open-on-click check runs only when the model scored at least one criterion) |
| 68 | The wordmark and landing headline use the Sogea font | planned | Not used. The foundry sells it and a free copy of unclear origin exists. See `docs/FONT_LICENCES.md`. Outfit is the stand-in |
| 69 | One Problems page takes typed text, pasted JSON, and Word, PDF, CSV, JSON, Markdown, text or HTML files, with the format detected | built | `pages/Composer.tsx`, `extract.ts`. e2e adds a typed statement, pasted JSON, a generated .docx and a generated PDF. Scanned PDFs without a text layer and old .doc files are not read |
| 70 | The app is hosted on AWS Amplify Gen 3 (web app and Hono API through the Node.js adapter) | built | `preview` and `production` are deployed. Bedrock access is limited to three Amazon Nova profiles through three integrations (`reamplify_nova2lite`, `reamplify_novapro`, `reamplify_novalite`), and a call to another model was refused. See `docs/AGENT_TOOLKIT_PROOF.md` |
| 71 | A shared library of researched problems that later users can reuse | built | Public evidence from a finished investigation is filed under a model-written neutral sentence and offered to a later visitor with a similar problem, who chooses to reuse it. Unit tests, and the browser run does it with two visitors. Matching is by shared words, so it can pair different problems and misses the same idea in other words. Filing is on by default and can be turned off |
| 72 | Source adapters for Hacker News, Stack Exchange and GitHub issues | built | Tested against real captured responses. Terms noted on every item, read from public docs and third-party summaries, not confirmed with the owners. Stack Exchange and GitHub run keyless at small quotas until keys are supplied |
| 73 | Daily limits on model-backed actions (per workspace and overall) protect a public demo from a large bill | partial | `countUse` is unit-tested against an emulated Postgres. The 429 responses were not triggered on the hosted app yet |
| 74 | Groq is the first model, rotated over several keys, with Bedrock as the fallback when `GROQ_API_KEYS` is set | partial | Checked 2026-12-14 with six real keys: all six work, and they belong to four Groq organisations (keys 4, 5 and 6 share one), which is what the limits count. Free-tier limits seen: 100 requests a day and 8,000 tokens a minute per organisation, and about 7,000 input tokens per request. One live investigation ran on `qwen/qwen3.8-27b` with part of its calls falling back to Bedrock, and gave a different verdict than Nova on the same input, so output quality is unmeasured. The old default model no longer exists and was replaced |
| 75 | A visitor with no account can see a finished result and try the app from the first screen | built | `#/sample` (a recording, labelled), `#/guide`, `/llms.txt`, readable text in the first HTML, and no sign-in or cookie needed. e2e checks each. The sample is one run on team-written statements |
| 76 | The site sets no cookie. The only items kept in the browser are the workspace code and the last rubric | built | e2e checks that the browser holds no cookie after a write and that the workspace code is in local storage; server tests check no `set-cookie` header |
| 77 | A collected corpus of public posts is searched during investigations and shown on a Library page | built | `corpus_items` table with full-text search, `FileCorpus` locally. e2e checks the page. Search quality depends on what has been collected, which is a few hundred posts so far |
| 78 | Collection runs on a schedule | planned | The collect endpoint works with a secret token and a topic list. Nothing calls it on a schedule yet (an AWS scheduler is the plan) |
| 79 | The hosted app stays awake through the judging period | planned | A keep-alive is not built. The free plan pauses an unused backend after 7 days |
| 80 | A program with no browser can run the real investigation pipeline once with a plain POST and get the dossier as JSON | built | `POST /api/demo/investigate`, described by `GET` on the same path and in `/llms.txt`. Nothing is stored. Limits: 5 a day per address and 100 a day overall (settings, the address comes from a header a caller can fake, so the overall cap is what protects the budget), 2 at a time. Checked live on preview: 200 in 18 seconds. The first call after a deploy or a long idle can time out (504) while the server starts, and a retry works |
| 81 | The main pages have real HTML at real paths (`/sample`, `/guide`, `/evaluator`, `/innovator/problems`, `/library`), readable without JavaScript | built | `scripts/prerender.mjs` after the build. `/sample` carries the recorded result as a table and a list. The interactive app still uses `#` routes inside, so a program that cannot run scripts reads the summaries and cannot operate the app |
| 82 | A dossier groups evidence by independent site, merges repeated quotes, labels what each quote shows, and leaves a criterion Unknown when its evidence cannot carry it | built | `dedupeEvidence`, `independenceGroup`, `sourceCategory`, the `shows` label and the rubric's `requiresShowing` and `minIndependentSources` rules, all unit-tested. The shipped rubric (version 2) uses them for unmet market need. The site category is a label and changes no score |
| 83 | One-click sample evaluation and repository checks on the hosted app | built | `POST /api/demo/evaluate` and the Evaluator page button run the real pipeline on a preconfigured round. Repositories are downloaded as archives and only read; no `git` program is needed. Verified on production with the sample, a second public repository, a missing repository and a non-GitHub address (`docs/VERIFICATION_2026-12-14.md`) |
| 84 | A slow run answers 202 with a job to poll instead of being cut off, and errors say what failed and whether to retry | partial | Unit-tested. Not seen in production, where every run finished within the 20-second budget. A first request after a deploy twice got an empty 504 after about 25 seconds, cause unknown |
| 85 | The live site was tested from outside with a bare HTTP client, a browser without JavaScript, a normal browser and an AI agent given only the URL | built | `docs/VERIFICATION_2026-12-14.md`, `scripts/verify-production.mjs`, `scripts/agent-review.mjs`. One agent run is one data point |
