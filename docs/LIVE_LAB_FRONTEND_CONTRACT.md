# Live Evaluation Lab: frontend contract

Everything needed to build the Lab's frontend without reading the server code. The temporary page `apps/web/src/pages/Lab.tsx` (`/#/evaluator/lab`) uses exactly this contract and can serve as a working reference. Background, pipeline and statuses: [LIVE_LAB.md](LIVE_LAB.md).

All field structures below were taken from real responses of the running server on 2026-12-26. In the examples every value that came from another team's submission (titles, names, text, links) is replaced with a placeholder.

## Rules the frontend must keep

1. **Show the label.** Every page that shows a result shows `overview.label` or `report.label` in a clear banner: AI-based, independent, not an AWS ranking, not a prediction, not a criticism. Comparison shows `compare.note`.
2. **No verdict.** Never say "would qualify", "rejected" or "winner". The API sends no threshold verdict on purpose. The Lab does order ranked entries by score (see lab-4 below); that order is a recommendation. The recommendation (dvance, hold_for_review, ecommend_decline) is shown with "a person decides" (ecommendation.humanDecisionRequired is always true).
3. **Unknown is not zero.** In the engine's eport.scores, a criterion with status: "unknown" has no score. In the Lab's eport.decision there is no Unknown score: each row is scored, floor or dropped (see lab-4 below).
4. **Link to the original.** Every submission view links `projectUrl` (the Builder Center project page).
5. **Assumptions are labelled.** Mark requirements with official: false as a ReAmplify check, and mark the working-deployment weights as a ReAmplify proposal.
6. **No engagement figures.** The API has none. Do not add any from another source.

## Changes in engine lab-4 (these override the older text below where they differ)

The Lab now gives one whole-number score and a public top 100. List, detail, history, compare and ranking responses carry no score range. `report.scores` (the engine's output, with `lowerBound` and `upperBound`) is still stored for audit. Do not display it as a result.

**Fields**

| Where | Field | Meaning |
|---|---|---|
| list item `latestEvaluation` | `{ id, status, finishedAt, lab }` | `lab` is `{ score: number or null, ranked: boolean }` from the newest finished evaluation, or `null` when it was made before lab-4 (show "Not scored") |
| detail `latestEvaluation` | `{ id, finishedAt, score, ranked }` | the same numbers, flat |
| history item | `score`, `ranked` | replace `range` |
| compare side | `score`, `ranked` | replace `range`; `criteria` still lists the five model-judged rows |
| `report.decision` | `{ score, points, examinedWeight, appliedWeight, share, ranked, notExamined[], rows[] }` | absent on lab-3 reports. `score` is a whole number 0 to 100 or `null` when no row was examined |
| `report.decision.rows[]` | `{ id, label, weight, kind, score, points, reason, why? }` | `kind` is `scored`, `floor` or `dropped`. `why` (dropped only) is `ours`, `not_provided` or `paused` |
| `report.rows` | `{ judged, search, repoAccessStatus }` | stored row outcomes; `search.sources[]` holds `{ url, group, stance, quote }` for the independent-confirmation row |
| `overview.competition.criteria[]` | `{ id, name, weight, official: false, paused }` | the 8 rows; `officialCriteriaReference` lists the four official criteria for reading only |

**New endpoints**

- `GET /api/lab/ranking?limit=1..100` (public, `cache-control: public, max-age=60`; default 100). Returns `{ label, asOf, ranked[], rankedTotal, thin, notScored, method }`. Each ranked item: `{ position, submissionId, title, author, categories, projectUrl, score, sharePercent, rows[{ id, label, kind, score }] }`. `thin` counts entries with a score that are not ranked; `notScored` counts entries whose newest evaluation has no decision. Reasons are not in this response; read `report.decision.rows` from the evaluation. 400 on a bad `limit`.
- `POST /api/lab/rescore` body `{ "submissionId"?: string }` (needs `x-lab-token`; 403 `token_required`, or `sync_closed` when sync is closed). Returns `{ rescored, skippedNoRows }`. No model call.
- `POST /api/lab/probes/enqueue` (needs `x-lab-token`, same 403s). Returns `{ queued, alreadyRunning, reused, noLiveUrl }`; 503 `probes_unavailable` when no queue is configured.

**Display rules for lab-4**

1. Show the score as a whole number. Show `Thin` next to a score when `ranked` is false, and keep that entry out of the top 100. Show `Not scored` when `lab` is `null` or `score` is `null`, and `Reviewing…` while a job is queued or running.
2. Rows with `why: "paused"` are the same for everyone: explain them once, do not chart them as a row against the entry. Rows with `kind: "floor"` say nothing was shown on the team's side. Rows with `why: "ours"` say our check failed; `why: "not_provided"` says the optional item was not given. Never describe a dropped row as a weakness of the team.
3. Top 100 pages show the banner "AI result, not criticism of any team. Not an AWS ranking." and a collapsed method note built from `method` and `overview.competition.criteria`.
4. Treat `reason`, `quote` and `url` as untrusted text. Link only `http` and `https` URLs.
5. Errors: ranking load failure shows the message with a Retry; a missing report shows "Run again". Lab-3 reports with no `decision` show "Reviewed with an older method (lab-3). Run again for a score."

## Conventions

- Base path `/api/lab`. JSON in and out. Dates are ISO 8601 strings in UTC.
- No sign-in, no cookie, no workspace header needed for any Lab endpoint.
- Owner-only actions send the lab token in the header `x-lab-token`. Never store it in the page or in local storage longer than the user's session.
- Errors always have this body, with an HTTP status of 400, 403, 404, 409, 429, 500, 502 or 503:

```json
{ "error": "Readable sentence for a person.", "code": "machine_code", "retryable": false, "issues": [{ "path": "pageSize", "message": "Number must be less than or equal to 50" }] }
```

`issues` appears only on `400 invalid_request`. Show `error` to the user; use `code` for logic; offer a retry only when `retryable` is true.

| code | status | meaning |
|---|---|---|
| `invalid_request`, `invalid_json` | 400 | bad parameter or body |
| `unknown_criterion`, `no_weight` | 400 | what-if weights refer to no criterion, or are all zero |
| `token_required`, `sync_closed` | 403 | needs the lab token, or sync is not configured |
| `not_found` | 404 | no such submission or evaluation |
| `not_evaluated`, `not_finished` | 409 | compare or what-if needs a finished evaluation |
| `daily_limit_ip`, `daily_limit_global` | 429 | no new evaluation today; finished ones can still be read |
| `storage_unavailable` | 503 | the database is waking up; retry in a few seconds |
| `model_unavailable` | 503 | no model; a new evaluation cannot run |
| `internal_error` | 500 | retry once |

## Statuses

Evaluation and job status (`status`): `queued`, `running`, `done`, `failed`, `lost`. `queued` and `running` are in progress: poll. `failed` and `lost` carry `error` (`{ code, message, retryable }`). Running stages (`stage`): "Queued", "Reading the repository", "Reading the linked article", "Checking the requirements", "Listing the write-up's claims", "Checking the code against the claims", "Scoring against the official criteria", "Writing the report".

Requirement status: `met`, `not_met` (direct evidence only), `unknown` (could not be confirmed either way), `not_checked` (input not available).

Claim status: `supported`, `partially_supported` (the best that reading code without running it can give), `contradicted`, `unverifiable`.

Criterion status: `scored` (has `score` 0 to 10 and `points`) or `unknown` (has neither).

Sync status: `running`, `done`, `failed`; `trigger` is `manual` or `scheduled`.

## Endpoints

### GET /api/lab/overview

Competition, statistics, last sync. Loading state while it fetches; it never returns an empty body. `requirementsAcrossEvaluated.basedOn` is 0 until something is evaluated: show an empty state then. `lastSync` is `null` before the first sync. `autoSync` is `null` when the automatic refresh is off.

```json
{
  "label": "Independent ReAmplify evaluations made by AI from public material. Not an AWS ranking, not a prediction of results, and not a criticism of any team.",
  "competition": {
    "id": "amplify-your-ideas", "name": "Amplify Your Ideas (AWS Builder Center hackathon)",
    "source": "https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas",
    "rulesReadAt": "2026-12-25", "officialNote": "Scoring criteria, weights and requirements are taken from the official hackathon page. …",
    "criteria": [{ "id": "technical-innovation", "name": "Technical innovation and originality", "weight": 25, "official": true }, "… 3 more"],
    "thresholdsNote": "Criteria, weights and descriptions are official (hackathon page, read 2026-12-25). Thresholds (70 to qualify, 30 to reject, 75% coverage) are ReAmplify assumptions and are not published by AWS."
  },
  "stats": { "submissions": 245, "removed": 0, "byCategory": { "social-good": 46, "workplace-efficiency": 39, "commercial-potential": 39, "daily-life-enhancement": 38, "personal-expression": 21 }, "withRepo": 212, "withLive": 190, "withVideo": 136, "evaluated": 2, "evaluations": 2, "running": 0 },
  "requirementsAcrossEvaluated": { "basedOn": 2, "items": [{ "id": "live-app", "label": "Live app reachable at a public URL (ship gate)", "official": true, "met": 2, "not_met": 0, "unknown": 0, "not_checked": 0 }] },
  "lastSync": { "id": "sync_…", "startedAt": "2026-12-26T06:30:01.000Z", "finishedAt": "2026-12-26T06:30:17.000Z", "status": "done", "trigger": "manual", "fetched": 244, "added": 2, "updated": 0, "unchanged": 242, "removed": 0, "error": null },
  "recentEvaluations": [{ "evaluationId": "lev_…", "submissionId": "<id>", "finishedAt": "2026-12-26T06:31:40.000Z", "lab": { "score": 78, "ranked": true } }],
  "engagementNote": "Likes, comments and views are not collected and play no part in any evaluation.",
  "autoSync": null
}
```

### GET /api/lab/submissions

Search, filter, sort, paginate. Query parameters, all optional:

| name | type | notes |
|---|---|---|
| `q` | string, up to 120 | matches title, team, alias and write-up, case-insensitive |
| `category` | one of the five tags | `workplace-efficiency`, `daily-life-enhancement`, `commercial-potential`, `social-good`, `personal-expression` |
| `evaluated` | `yes` or `no` | has a finished evaluation |
| `hasRepo`, `hasLive`, `hasVideo` | `true` or `false` | |
| `includeRemoved` | `true` or `false` | default false; removed = no longer listed on Builder Center |
| `sort` | `published_desc` (default), `published_asc`, `title`, `recently_changed`, `recently_evaluated` | never by score |
| `page` | integer from 1 | default 1 |
| `pageSize` | 1 to 50 | default 20; above 50 is a 400 |

Pagination is by page number: use `page`, `pageSize`, `total`, `totalPages`. An empty list (`total: 0`) is an empty state ("no submissions match", or "not synchronised yet" when the overview has no sync). The list omits the full write-up and `tags`; it sends `descriptionExcerpt` (up to 240 characters).

```json
{
  "items": [{
    "id": "<submission id>", "title": "<project title>", "authorName": "<team name>", "authorAlias": "<alias or null>",
    "categories": ["daily-life-enhancement"], "githubUrl": "https://github.com/<owner>/<repo>", "liveUrl": "https://<app>.amplify.app", "videoUrl": "https://youtu.be/<id>",
    "projectUrl": "https://builder.aws.com/project/<id>/<slug>", "publishedAt": "2026-12-24T09:12:57.237Z", "updatedAt": "2026-12-24T09:12:57.237Z",
    "source": "builder-center", "contentHash": "<32 hex>", "firstSeenAt": "2026-12-26T06:27:56.699Z", "lastSeenAt": "2026-12-26T06:30:01.000Z", "contentChangedAt": "2026-12-26T06:27:56.699Z", "removed": false,
    "latestEvaluation": { "id": "lev_…", "status": "done", "finishedAt": "2026-12-26T06:31:40.000Z", "lab": { "score": 78, "ranked": true } },
    "descriptionExcerpt": "<first 240 characters of the write-up>"
  }],
  "page": 1, "pageSize": 20, "total": 188, "totalPages": 10
}
```

`latestEvaluation` is `null` when nothing was requested; its `status` can be any evaluation status; `lab` is `{ score, ranked }` of the newest finished evaluation, or `null` when none has finished or it was made before lab-4 (it can be set while a newer run is in progress). `githubUrl`, `liveUrl`, `videoUrl`, `publishedAt`, `updatedAt`, `authorAlias` can be `null`. `source` is `self` for ReAmplify's own entry (`id: "reamplify-self"`).

### GET /api/lab/submissions/:id

One submission with its full write-up (`description`, markdown from the team: render it as untrusted text, never as HTML) and `tags`. `latestEvaluation` is the newest finished one or `null`; `activeJob` is a job object (see below) when one is queued or running, else `null`. 404 `not_found` for an unknown id. `reamplify-self` always exists.

```json
{
  "submission": { "id": "<id>", "title": "<title>", "…": "every list field", "tags": ["daily-life-enhancement", "<other tags>"], "description": "<markdown write-up>" },
  "latestEvaluation": { "id": "lev_…", "finishedAt": "2026-12-26T06:31:40.000Z", "score": 78, "ranked": true },
  "activeJob": null
}
```

### POST /api/lab/submissions/:id/evaluate

Body optional: `{ "force": false }`. `force: true` needs `x-lab-token` (403 `token_required` without it). With the token, visitor limits do not apply.

| answer | when | body |
|---|---|---|
| 200 | a finished evaluation with the same inputs exists, or the run finished within the wait | `{ "status": "done", "reused": "cached" \| "new", "evaluation": <evaluation> }` |
| 202 | a run is queued or running (new, or the one already running for this submission) | `{ "status": "queued" \| "running", "reused": "new" \| "running", "job": <job> }`; header `Retry-After: 5` |
| 429 | visitor limit reached before a new run | error body, `daily_limit_ip` or `daily_limit_global` |
| 503 | no model configured and nothing cached | error body, `model_unavailable` |

The server waits up to 15 seconds before answering 202. A full run takes about 30 to 60 seconds. Poll the job every 5 seconds.

### GET /api/lab/jobs/:id

Progress without the report. `Retry-After: 5` while in progress.

```json
{
  "jobId": "lev_53fa3e297f2575622eda", "evaluationId": "lev_53fa3e297f2575622eda", "submissionId": "<id>",
  "status": "running", "stage": "Scoring against the official criteria",
  "requestedAt": "2026-12-26T06:28:27.000Z", "startedAt": "2026-12-26T06:28:27.100Z", "finishedAt": null, "error": null,
  "statusUrl": "https://<host>/api/lab/jobs/lev_53fa3e297f2575622eda", "evaluationUrl": "https://<host>/api/lab/evaluations/lev_53fa3e297f2575622eda",
  "retryAfterSeconds": 5
}
```

When `status` is `done`, fetch `evaluationUrl`. When `failed` or `lost`, show `error.message` and, if `error.retryable`, offer to request again.

### GET /api/lab/evaluations/:id

The full evaluation with its submission. `report` is `null` until `status` is `done`; a `done` evaluation always has a report. A partial result is normal: unknown criteria, unknown requirements, no claims, an unreadable repository. Show each as such, never as an error.

```json
{
  "evaluation": {
    "id": "lev_…", "submissionId": "<id>", "status": "done", "cacheKey": "<32 hex>",
    "inputs": { "contentHash": "<32 hex>", "repoHash": "<32 hex or null>", "rubricId": "amplify-your-ideas-official", "rubricVersion": 1, "engineVersion": "lab-2" },
    "requestedAt": "…", "startedAt": "…", "finishedAt": "…", "stage": null, "error": null,
    "report": {
      "label": "Independent ReAmplify evaluation made by AI from public material. It is not an AWS ranking, not a prediction of results, and not a criticism of the team. A person makes every decision.",
      "rubric": { "id": "amplify-your-ideas-official", "version": 1, "official": true, "notes": "<thresholds are ReAmplify assumptions>" },
      "scores": {
        "rubricId": "amplify-your-ideas-official", "rubricVersion": 1, "rubricHash": "<hex>",
        "lowerBound": 52.5, "upperBound": 77.5, "totalWeight": 100, "coverage": 0.75, "unknownWeight": 25,
        "thresholds": { "qualify": 70, "reject": 30, "minCoverage": 0.75 },
        "criteria": [
          { "criterionId": "technical-innovation", "name": "Technical innovation and originality", "weight": 25, "status": "scored", "score": 8, "points": 20, "evidenceIds": ["<evidence id>"], "rationale": "<why>", "downgraded": false },
          { "criterionId": "creativity-storytelling", "name": "Creativity and storytelling", "weight": 25, "status": "unknown", "evidenceIds": [], "unknownReason": "<why>", "neededEvidence": "<what would settle it>", "downgraded": false }
        ],
        "triggeredRules": [], "reconsider": [{ "…": "items that would change the range" }], "warnings": []
      },
      "assessments": ["<the engine's criterion assessments; used by what-if, not for display>"],
      "requirements": [{ "id": "live-app", "label": "Live app reachable at a public URL (ship gate)", "official": true, "status": "met", "detail": "The live link answered HTTP 200 at https://<app>.amplify.app. Reachability only: the app was not used.", "evidence": ["https://<app>.amplify.app"], "method": "link-check" }],
      "claims": [{ "claim": "<checkable statement>", "quote": "<exact sentence from the write-up>", "status": "partially_supported", "detail": "<what the code showed>", "filesExamined": ["package.json"] }],
      "recommendation": { "recommendation": "hold_for_review", "humanDecisionRequired": true, "reasons": ["<reason>"], "reviewFlags": ["<flag>"] },
      "repoAccess": { "status": "read", "detail": "Read from the repository files. Nothing in it was run.", "method": "github-archive", "skipped": { "tooLarge": 0, "unsafePath": 0, "ignoredFolder": 0 } },
      "repo": { "url": "https://github.com/<owner>/<repo>", "fileCount": 21, "testFileCount": 0, "languages": { "TypeScript": 12, "JavaScript": 3, "CSS": 2 }, "hasCi": false, "hasReadme": true, "topLevel": ["README.md", "src", "…"], "truncated": false, "placeholderSignals": [] },
      "technology": [{ "technology": "AWS Amplify", "requiredLevel": 2, "achieved": { "level": 2, "levelName": "…" }, "status": "partially_verified", "requiresHumanReview": true, "explanation": "…", "limits": [], "evidenceDetails": [{ "type": "…", "detail": "…" }] }],
      "provenance": [{ "id": "<source id>", "name": "<source name>", "url": "<link>", "accessMethod": "public-fetch", "retrievedAt": "…", "contentHash": "<hex>", "selfReported": false }],
      "evidence": [{ "evidence": { "id": "ev_…", "kind": "documented_observation", "origin": "source", "claim": "<what the passage shows>", "quote": "<exact passage>", "stance": "supports", "selfReported": true, "provenance": [{ "sourceId": "writeup", "sourceName": "Project write-up by <team>", "sourceUrl": "https://builder.aws.com/project/…", "accessMethod": "official-api", "retrievedAt": "…", "contentHash": "<64 hex>", "licenseNote": "…" }] }, "criterionId": "technical-innovation", "countsAsEvidence": true }],
      "injectionAttempts": [{ "where": "evidence gathering", "text": "<instruction-like text found>" }],
      "modelsUsed": ["bedrock:us.amazon.nova-2-lite-v1:0"],
      "usage": { "modelCalls": 14, "inputTokens": 28812, "outputTokens": 4300 },
      "warnings": ["<what did not work, for example an unreadable repository>"],
      "limits": ["Video content is not analysed; only the presence and host of a video link are checked.", "…"],
      "reusedFrom": "<evaluation id, present only when copied from an identical earlier run>"
    }
  },
  "submission": { "…": "as in GET /api/lab/submissions/:id" }
}
```

Evidence: every item is a passage verified word for word in its source; `criterionId` is the criterion whose assessment cites it, or `null` when the assessor did not use it; `evidence.stance` is `supports`, `contradicts` or `neutral`; source ids are `writeup`, `readme`, `observations` or a shared-library record id. `usage` counts the model calls and tokens of the run (tokens are 0 when a provider reports none).

Field types: `repoAccess.status` is `read`, `not_supplied`, `not_found_or_private`, `unreachable`, `too_large`, `unsupported_url` or `failed`; `repo` is `null` when not read. `requirement.method` is `link-check`, `repository-read`, `text-analysis`, `model-reading` or `submission-metadata`. `provenance[].selfReported` true means the team's own text. `injectionAttempts` is usually empty; when not, show that the text was treated as data and changed nothing.

### GET /api/lab/submissions/:id/history

Every evaluation of a submission, newest first, up to 50. Each item says which inputs it used, so a reader can see why a new run happened. `score` and `ranked` are `null` for an unfinished run; `reusedFrom` is set when the report was copied from an identical earlier run.

```json
{ "items": [{ "id": "lev_…", "status": "done", "requestedAt": "…", "finishedAt": "…", "inputs": { "contentHash": "…", "repoHash": "…", "rubricId": "amplify-your-ideas-official", "rubricVersion": 1, "engineVersion": "lab-4" }, "cacheKey": "…", "reusedFrom": null, "score": 78, "ranked": true, "error": null }] }
```

### POST /api/lab/compare

Body `{ "a": "<submission id or evaluation id>", "b": "<…>" }`; the two must differ. A submission id uses its newest finished evaluation (409 `not_evaluated` if none); an evaluation id must be `done` (409 `not_finished`). The response has no winner and no difference score by design (`score` and `ranked` per side are each entry's own).

```json
{
  "label": "<report label>", "note": "Shown side by side for a person to compare. ReAmplify does not pick a winner.",
  "a": { "evaluationId": "lev_…", "submissionId": "<id>", "title": "<title>", "author": "<team>", "projectUrl": "https://builder.aws.com/project/…", "finishedAt": "…", "score": 78, "ranked": true, "recommendation": "hold_for_review", "claims": { "supported": 0, "partially_supported": 1, "contradicted": 0, "unverifiable": 3 } },
  "b": { "…": "same shape" },
  "criteria": [{ "criterionId": "craft-execution", "name": "Craft and execution", "weight": 25, "a": { "status": "scored", "score": 6, "points": 15 }, "b": { "status": "unknown", "score": null, "points": null } }],
  "requirements": [{ "id": "article", "label": "Article of 500+ words covering the required topics", "official": true, "a": "unknown", "b": "met" }]
}
```

### POST /api/lab/simulate

What-if weights. Body `{ "ref": "<submission id or evaluation id>", "weights": { "<criterion id>": <0 to 100>, … } }`. Criteria not given keep 25; a weight of 0 removes the criterion; at least one must stay above 0. Thresholds scale with the new total. Nothing is stored and no model is called, so it can run on every slider change (debounce it).

```json
{ "evaluationId": "lev_…", "original": { "…": "scores, as in the report" }, "simulated": { "lowerBound": 63, "upperBound": 73, "totalWeight": 100, "…": "same shape as scores" }, "weights": { "technical-innovation": 40, "craft-execution": 40, "usefulness-impact": 10, "creativity-storytelling": 10 }, "note": "Recomputed from the same evidence under the weights given. The official weights are 25% each. Nothing was stored." }
```

### POST /api/lab/sync

Owner only: header `x-lab-token`. 403 `sync_closed` when the server has no token, 403 `token_required` for a missing or wrong one. Runs a full incremental sync (about 15 to 20 seconds for 250 submissions) and answers with the run; 502 when Builder Center failed (the stored list is unchanged). A second request while one runs gets the same run.

```json
{ "run": { "id": "sync_…", "startedAt": "…", "finishedAt": "…", "status": "done", "trigger": "manual", "fetched": 244, "added": 2, "updated": 0, "unchanged": 242, "removed": 0, "error": null }, "source": "https://builder.aws.com/build/hackathons/…" }
```

## Screens and their states

| Screen | Loading | Empty | Partial | Error |
|---|---|---|---|---|
| Overview | while GET overview runs | `lastSync` null: "not synchronised yet"; `basedOn` 0: "nothing evaluated yet" | some categories zero | error body; retry if `retryable` |
| Submission list | while GET runs; keep the old page visible when changing pages | `total` 0 | rows with `null` links; `latestEvaluation` failed or lost | 400 on a bad filter; 503 storage |
| Submission detail | while GET runs | no evaluation yet: offer "Evaluate" | `activeJob` present: show progress | 404 |
| Evaluation progress | `queued`, `running` with `stage` | | | `failed`, `lost` with `error.message`; 429 limits: say finished ones can still be read |
| Report | while GET evaluation runs | no claims; no evidence | unknown criteria; unknown or not-checked requirements; repository not read | 404 |
| Compare | while POST runs | | criterion unknown on one side | 409 when either side is not finished |
| What-if | while POST runs | | | 400 for a bad weight; 409 not finished |
| Sync (owner) | while POST runs | | `updated` or `removed` non-zero | 403, 502 |
