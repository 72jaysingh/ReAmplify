# Live Evaluation Lab

The Lab runs ReAmplify's existing Evaluator engine on real submissions to the AWS Amplify Your Ideas hackathon. It is reached through Evaluator mode at `/#/evaluator/lab` (a temporary test page) and through `/api/lab/*`. The frontend contract, with every endpoint, field, state and error, is in [LIVE_LAB_FRONTEND_CONTRACT.md](LIVE_LAB_FRONTEND_CONTRACT.md).

Every result is labelled as an independent ReAmplify evaluation made by AI from public material. It is not an AWS ranking, not a prediction of results, and not a criticism of any team. A person makes every decision. Since engine lab-4 the Lab gives each entry one whole-number score out of 100 and orders the ranked entries in a public top 100 (GET /api/lab/ranking). This reverses the earlier rule that the Lab shows ranges and no ranking. It applies to the Lab only: in the engine and the Evaluator, missing evidence is still unknown, never a number.

## What is reused and what is new

| Need | Reused | New for the Lab |
|---|---|---|
| Scoring against a rubric, unknown kept as unknown | `evaluateSubmission` (apps/server/src/evaluate.ts), `investigateProblem`, `evaluateRubric` | one optional field, `extraSources`, so the Lab can pass observations ReAmplify made itself |
| Reading repositories without running them | `fetchGithubArchive`, `analyzeRepo`, `checkClaims` (packages/verify) | a repository fingerprint for the cache key |
| Prompt-injection protection | `buildPrompt` fences, `verifyQuote` | claim listing and article-topic reading use the same fences; any quote not found verbatim is dropped |
| Model chain and budget | Groq then Bedrock Nova through `ModelPort`, `BudgetedModel` | none |
| Private-address protection for fetches | `assertPublicUrl` (packages/ingest) | link checks re-check every redirect |
| Daily limits | `usage_daily` through `countUse` | scopes `lab-eval-ip` and `lab-eval-global` |
| Submission discovery | the mechanism of the owner's DeadCode tracker | `packages/ingest/src/sources/buildercenter.ts`, a TypeScript port of its public endpoint client |

Code: `apps/server/src/lab/` (competition, requirements, pipeline, service, routes, repo, setup), `packages/ingest/src/sources/buildercenter.ts`, `apps/web/src/pages/Lab.tsx`, migration `migrations/20261225120000_create_live_lab.sql`.

## Data source and terms

Submissions come from `https://api.builder.aws.com/cs/submissions/parent/f6996585-e410-3e91-911c-cffaf779e7ae`, the public JSON endpoint the Builder Center site uses, paged by cursor, 50 per page, one request per second. No sign-in and no cookies.

Read before relying on this: the [AWS Site Terms](https://aws.amazon.com/terms/) exclude data mining, robots and derivative use of site contents without written consent, and section 4 of the [Builder Center Terms](https://builder.aws.com/terms) asks users not to copy, display or create derivative works from Builder Center content without authorization. The owner chose to proceed knowing this (decision recorded 2026-12-26). For that reason sync runs only when the owner triggers it with the lab token, and the automatic refresh is off unless `LAB_AUTO_SYNC_HOURS` is set. Written permission from AWS Builder Support would remove the risk.

Engagement figures (likes, comments, views) are never read into ReAmplify, never stored and never shown. They cannot influence a score because the Lab does not have them.

## Competition configuration

From the official hackathon page (read 2026-12-25), in `apps/server/src/lab/competition.ts`:

- **Official, kept as reference:** the four criteria at 25% each (Technical innovation and originality; Craft and execution; Usefulness and impact; Creativity and storytelling) with the page's descriptions, in OFFICIAL_CRITERIA and the overview's officialCriteriaReference. The Lab does not score on them: scored on AWS's own criteria, entries came out nearly the same (owner's decision, 2026-12-27). It also keeps the submission requirements, the rule that apps which are not live do not move on to judging, and the five category tags.
- **ReAmplify assumptions, labelled wherever shown:** the eight rows and their relative weights (below), the 0 to 10 scale per row, the floor of 2, the 70% rule, and that a requirement can be checked from public material. ReAmplify does not know how AWS combines its AI and human scoring and does not predict it.
- The engine's threshold verdict (Qualified, Rejected) is removed from every Lab report. The Lab recommends an order; a person decides.

## Evaluation pipeline

For one submission (`apps/server/src/lab/pipeline.ts`):

1. Read the repository once, as files, never run. Record a fingerprint of every file kept.
2. Read a Builder Center article the project page links to, if any.
3. Check the requirements (below).
4. A model lists up to 8 concrete claims from the write-up, each with the exact sentence it came from. A claim whose sentence is not in the write-up verbatim is dropped.
5. Run `evaluateSubmission` with the official round: it reads the artifacts, checks AWS Amplify use and checks each claim against the code (read, never run). The write-up is passed by link, so the engine's problem-research agents do not run (see below).
6. Judge the five model-judged rows (pps/server/src/lab/judge.ts): for each one a model quotes passages that bear on it, for and against, from four kinds of source: the team's write-up and README (self-reported), ReAmplify's observations including the claim results (independent), and related posts from the shared library (independent). A passage not found word for word in its source is dropped. The existing assessor (proposeAssessments) scores each row from the verified passages or marks it unknown, and the rubric engine applies its rules: unknown is never a number, and a row cited only from hypotheses is unknown. Unknown is then mapped to an outcome by the decision layer (below), so the Lab never shows an Unknown score.
7. Recompute the recommendation (`composeRecommendation`) from these scores, the artifacts, the technology check and the claims. A person decides.

Why step 6 replaces the research agents for the Lab: they answer Innovator's question (is this problem real?) and look for market and problem evidence. Measured on four real submissions on 2026-12-26, they left every criterion unscored on three of them with Nova 2 Lite, because almost none of their quotes survived verification. With step 6, the same four submissions each had two or three criteria scored from verified quotes, at 12 to 23 model calls and about 30,000 to 55,000 input tokens per evaluation (recorded in `report.usage`).

### Scoring rows and the whole-number score

Code: pps/server/src/lab/rows.ts (decide, rank), decision.ts (row outcomes, composeLabDecision), search.ts (independent search), competition.ts (labRows). Engine version lab-4.

| Row | Relative weight | Source |
|---|---|---|
| Problem severity and reach | 15 | model-judged from the write-up |
| Independent confirmation of the problem | 10 | independent search |
| Solution fit | 10 | model-judged |
| Working deployment | 15 | site checks (browser probe) |
| Code quality and AWS use | 15 | model-judged from the repository |
| Technical depth and originality | 10 | model-judged |
| Presentation of the build | 15 | model-judged, write-up only |
| Demo video | 10 | paused for every entry |

Weights are relative and need not add to 100. The score is points earned divided by the weight of the rows examined, times 100, rounded. Adding or removing a row needs no rebalancing.

A row ends in one of three outcomes:

- **scored**: 0 to 10 from verified evidence.
- **floor**: 2 out of 10 when the check shows nothing on the team's side (the test is whose side failed): a linked repository that is private or missing, a deployed link that failed two checks at least one hour apart, or a login wall with no way in for a scorer seen in two checks at least one hour apart. A failed first check alone is not enough.
- **dropped**: left out of both points and weight, never charged to the team. Reasons: our check failed (blocked download, model failure, search did not run), an optional item the team did not provide, or the row is paused for everyone (the demo video, until its infrastructure exists). Our-side drops of the site check include: the tester's model failed or was throttled, a limit was reached (20 actions, 30 model calls, 240 s flow, 420 s probe), the tester could not find or use a control, the app refused our test sign-up, a demo account in the text was rejected or not tried, the model said "stuck" or "completed" with no tool evidence, and a blocked download.

Repository gate: a repository that is not supplied, not found or private, or whose URL is unsupported, gives the floor on the two repository rows (Code quality and AWS use, Technical depth and originality). Any other read failure is ours and the rows are dropped. No deployed link at all gives the floor on Working deployment.

**70% rule.** An entry is ranked only when the rows examined cover at least 70% of the weight that applies now (paused rows do not count). Below that the score is shown, marked Thin, and the entry waits for a re-run.

**Order.** Higher score first. On a tie, the entry with a larger share of its rows examined. Then the earlier publication.

**Working deployment.** Parts and weights (a ReAmplify PROPOSAL, not agreed by the owner): loads 3, content 2, errors 2, phone layout 1, accessibility 1, links 1, and from `site-3` the main flow 3 (`FLOW_WEIGHT` in `apps/server/src/lab/decision.ts`; the AI tester in [PROBES.md](PROBES.md) works the app's main task with the team's own demo account or one throw-away test account, and checks that the backend answers). A warn counts half. A part that is unknown, or absent in a run made by an older probe version, is left out of points and weight. The flow part counts 0 only when a second check at least 1 hour later also failed; one failure leaves the part out and the reason says a second check decides. The probe records runtime backend calls (host, method, path, status; no bodies, headers or query strings) as the `backend` fact.
**Login wall.** The competition asks that the AI scoring system can reach and use the app. A wall means: a login page and no way in for a scorer, meaning no demo account in the entry's text, and either no sign-up, a sign-up that needs data a test account cannot give (phone, payment, invite or one-time code, a third-party-only sign-in), or a sign-up that needs an e-mail or code verification. When the first check sees this, the whole Working deployment row is dropped, not charged, because the other parts were measured on a sign-in page. When a second check at least 1 hour later sees it again, the row gets the floor of 2. A sign-up the app refused (for example because it does not accept the test address) is not a wall: it is our limit, and the row part is dropped.
**Rule source.** `docs/SUBMISSION_CHECKLIST.md` row 3 records the rule as: "Live and publicly reachable by judges and the AI scoring system at evaluation time (ship gate, pass or fail)", taken from the official rules ("Terms and Conditions, last updated December 9, 2026") as pasted by the team. The planned wording "read on builder.aws.com on 31 Dec 2026" could not be met: the rules page returned no text to a fetch in the session that wrote this, so there is no verbatim quote from the live page here. The owner reads the rule as "works without a login". Re-read the live rules before relying on this.
**First link.** The live-link field can hold several links. The check opens the first web link (split on whitespace, comma, semicolon or pipe). If a team puts a video link first, the video is what gets checked.

### Independent search (row: independent confirmation)

The agent builds up to 6 search queries from the entry's problem statement. Each query passes screenOutboundQuery first. It searches with Tavily and, for Reddit, with site:reddit.com queries through the same search port; no Reddit API is used. Pages are fetched with etchPublicPage (private addresses refused). One batched model call proposes quotes. A quote counts only when it appears verbatim in the fetched page text. The entry's own hosts are excluded, and pages of one registrable domain count as one source group. The row score is 5 per supporting source group, at most 2 groups (cap, so 10 at most), minus 5 for one contradicting group or 10 for two or more (contradiction penalty), not below 0. If the search fails or finds nothing, the row is dropped: a failure of ours is never a penalty. Page text is untrusted data, fenced in the prompt; instruction-like text is recorded and never obeyed. Hypotheses are not cited as evidence.

### Stability

`npm run lab:stability` (scripts/lab-stability.ts) scores evaluated entries twice and reports mean and largest point difference, ranked/thin flips and Spearman correlation. One real run on 2026-12-27 covered only 2 entries (all that were evaluated locally): mean absolute difference 10.00 points, largest 20 points, no ranked/thin flip, Spearman 1.000 (n=2). Two entries cannot show stability. The 30-entry run has not been done.

### Limits

- Scores are model-assisted and one entry moved 20 points between two identical passes, so a point difference of a few points is not a reliable order.
- The demo video is not analysed (paused). The site check (`site-3`) presses controls, may sign in with a demo account quoted from the entry's own text, and may create one test account (an `example.com` address, password not recorded) when the sign-up form is plain. The first run of the new tester gave `unknown` on 8 of 10 real entries (see [PROBES.md](PROBES.md)), so many entries will have no flow points until the tester improves.
- Reports made before lab-4 have no rows or decision. They show as Not scored until run again, or escore recomputes only reports that store rows.
- The site rows and weights are a proposal. Backtesting against past competitions has not been done.

### Requirement checks

A requirement is `not_met` only on direct evidence: no link was given, a link answered 4xx, the repository has no README, a linked article that was read has fewer than 500 words, no category tag. Anything that cannot be confirmed is `unknown`: a timeout or 5xx, a short project page with no linked article (the article may be a separate post), a required article topic for which no exact sentence was found (a model not finding something is not proof it is absent), no written Agent Toolkit mention (the proof may be in the video). `not_checked` means the input was not available, for example a repository that could not be read.

| Requirement | Method |
|---|---|
| Live app (ship gate) | GET with redirects followed by hand and re-checked against private addresses; reachability only |
| Amplify deployment | Amplify domain on the live link, or Amplify configuration or packages in the repository |
| GitHub repository with README | the repository read |
| Demo video | link on YouTube, Vimeo, Facebook Video or Youku; length and content not checked |
| Article, 500+ words with the required topics | word count, then a model quotes where each topic is covered; quotes verified verbatim |
| One category tag | Builder Center tags |
| Agent Toolkit proof | written mention in the text or the repository |
| Open-source licence (ReAmplify check, not on the page) | top-level LICENSE text, or a `license` field in package.json (reported as unknown) |

Not done: video analysis, using or rendering the live app, running any code.

## Lifecycle and statuses

Evaluation (also the job, same id):

| Status | Meaning | Next |
|---|---|---|
| `queued` | accepted, not started | `running` |
| `running` | in progress; `stage` says which step | `done`, `failed` |
| `done` | finished; `report` is set | none (a new request may reuse it) |
| `failed` | stopped with an error; `error.code`, `error.retryable` | a new request starts a new run |
| `lost` | was `running` more than 15 minutes with no process working on it, usually a restart | a new request starts a new run |

Stages, in order: Reading the repository, Reading the linked article, Checking the requirements, Listing the write-up's claims, Checking the code against the claims, Scoring against the official criteria, Writing the report.

Caching: a new request first returns any `queued` or `running` evaluation of the same submission (the database refuses a second active one). It then reuses the newest `done` evaluation when the submission content, rubric version and engine version are unchanged and it finished less than 24 hours ago, without downloading anything. Otherwise a job starts; after reading the repository it computes the full cache key (content, repository fingerprint, rubric, engine) and copies the report of an earlier evaluation with the same key without calling the model (`report.reusedFrom`). `force: true` with the lab token always runs fresh. `LAB_ENGINE_VERSION` in competition.ts is raised when the pipeline changes results.

Sync: incremental. A submission whose content hash is unchanged only gets a new `lastSeenAt`; a changed one gets a new `contentChangedAt` (and its next evaluation runs fresh); one missing from a complete, non-empty listing is marked `removed`, never deleted. A failed or empty fetch changes nothing.

## Keeping the ranking complete (autopilot)

A review can be cut short by our own limits: the search provider's credits run out, Bedrock throttles, GitHub refuses a download for a while. None of that says anything about the team, so none of it may lower a ranking.

- **A row left out for such a reason carries `retry: true`.** A decision with any such row is incomplete (`isIncomplete`). A row left out for another reason (no outside page found, a paused row, an optional item not given) is final.
- **The best result stands.** A later run of unchanged content that examined less of the weight because of our side never replaces a more complete one (`bestEarlier`). `POST /api/lab/restore` repairs entries that were overwritten before this existed.
- **Waiting is built in.** Bedrock calls go through `ResilientModel`: at most `BEDROCK_MAX_CONCURRENT` (6) in flight and `BEDROCK_RPM` (150) started per minute per model, and a throttled call waits and tries again up to 5 times. The repository download waits 3, 12 and 30 seconds when GitHub answers 403, 429 or a timeout. `TAVILY_API_KEYS` takes several keys; a key that is out of credits is set aside for 6 hours. A search that finished for a write-up is reused while the write-up is unchanged, so a re-run costs no search credits.
- **The queue.** `GET /api/lab/queue` (lab token) lists the entries that still need a review: never reviewed (`new`), write-up changed since the last review (`changed`), or best result incomplete (`incomplete`, tried fewer than 4 real times). A complete entry is never listed.
- **The autopilot.** `npm run lab:autopilot` (needs `LAB_SYNC_TOKEN` and `REAMPLIFY_URL`) fetches entries, reads the queue, reviews what is on it three at a time, and asks again. A pass that makes no progress waits 20 minutes. It ends when the queue is empty or after 12 passes, and it can be stopped and restarted at any time. It reads the queue first, so entries that are already complete are skipped.
## Database schema

Migration `20261225120000_create_live_lab.sql` adds three tables, with row level security on and no grants or policies (the public Data API roles reach none of them):

- `lab_submissions`: one row per submission; columns used for filtering and sorting (`categories`, `has_repo`, `has_live`, `has_video`, `published_at`, `content_hash`, `content_changed_at`, `removed`, `search_text`) plus the full record in `data`. No engagement columns.
- `lab_evaluations`: one row per evaluation and job; `status`, `cache_key`, `requested_at`, `finished_at`, the full object in `data`. A partial unique index allows one `queued` or `running` row per submission.
- `lab_sync_runs`: one row per sync.

Local mode keeps the same data in `data/store/lab.json`.

## Environment variables

| Name | Default | Purpose |
|---|---|---|
| `LAB_SYNC_TOKEN` | none: sync closed | secret for `POST /api/lab/sync` (header `x-lab-token`) and for `force` and limit-free runs. Set as a secret: `aws amplifygen3 var set LAB_SYNC_TOKEN --secret` |
| `LAB_AUTO_SYNC_HOURS` | off | when set (for example `30`), a read of the overview starts a background sync if the last one is older |
| `LAB_DAILY_EVAL_PER_IP` | 3 | new evaluations per address per day (hosted only) |
| `LAB_DAILY_EVAL_GLOBAL` | 40 | new evaluations per day in total (hosted only) |
| `LAB_MAX_MODEL_CALLS` | 60 | model calls allowed in one evaluation |
| `LAB_SELF_REPO` | https://github.com/72jaysingh/ReAmplify | repository of ReAmplify's own entry; its README is the write-up |
| `LAB_SELF_LIVE` | https://reamplify.amplify.app | live link of the own entry |
| `LAB_SELF_VIDEO` | none | demo video link of the own entry, once it exists |
| `LAB_SELF_CATEGORY` | workplace-efficiency | category of the own entry |

## Self-evaluation

`reamplify-self` is ReAmplify's own entry, built from its public README, repository and live link, evaluated with the same pipeline. Until the video and the Builder Center article exist, their requirements honestly come out not met or unknown.

## Verification

- `npx vitest run apps/server/src/lab`: 27 tests (adapter and pagination, no engagement fields, incremental sync and removal, requirement rules, the full pipeline with a scripted model including a criterion scored from a verified quote, an invented quote dropped and problem severity scored from the team's own words, duplicate-job refusal, caching without download or model call, re-evaluation on change, limits, lost jobs, what-if, comparison without a winner, every route and its errors, the official configuration).
- `node scripts/lab-smoke.mjs` against a running server makes real calls: on 2026-12-26 it synced 242 live submissions, evaluated one with the real model chain in about 35 seconds, reused the cached report on a repeat request and recomputed what-if weights.
