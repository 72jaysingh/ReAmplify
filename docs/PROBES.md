# Probes: the checks ReAmplify runs on a submission

Status: built and tested locally: the shared check format (`packages/probes/src/run.ts`), Milestone 1 of the video engine
(`Video-Engine.md`), the job system (`jobs.ts`, `worker.ts`, Postgres version `apps/server/src/probes/pgJobs.ts`, migration
`20261227120000_create_probe_jobs.sql`, not yet applied anywhere) and the live-site check (`site/`). Not built: the cloud worker, the AI
testers, the code and problem checks, the routes and the reviewer view.

## Rules every check follows

- It records what it judged: source, access method, sha256 of the exact bytes, version (commit, video id), retrieval time.
- A check that cannot run reports `unknown` or `partial` with the reason. Not being able to run is never negative evidence.
- Findings use the engine's claim statuses, so they feed `evaluateSubmission` unchanged. Model conclusions are marked `byModel` and cite artifacts a person can open.
- Wherever a tool gives the same answer every time, the tool decides; a model is used only where judgement is needed (owner's direction, 2026-12-26).

## Decisions

| Decision | Choice | Date |
|---|---|---|
| Linked videos (YouTube, Vimeo) | Downloaded with yt-dlp, at most 720p, https links to those hosts only. **Terms risk accepted by the owner:** YouTube's Terms of Service forbid downloading except where YouTube provides a download option. Not re-checked against the current terms text. | 2026-12-26 |
| Job state and queue | One job table in the existing Postgres database for every check, with leases, retries, dedup and a dead-letter state. Replaces DynamoDB, Streams, SQS and EventBridge from Video-Engine.md, so the app has one job system. | 2026-12-26 |
| Where checks run | Short-lived containers in the owner's AWS account (ECS Fargate), zero idle tasks, tagged and covered by the destroy script. Image built in AWS (CodeBuild): no Docker on the owner's machine. | 2026-12-26 |
| Human testing | Optional slot, empty until real testers exist. | 2026-12-26 |
| Speech-to-text | Adapter. Captions first (supplied, or the video site's); an open CPU model (whisper.cpp) and Amazon Transcribe to be benchmarked on real pitches before one is the default. Not built yet. | 2026-12-26 |
| Change detection | FFmpeg plus per-region pixel comparison in code; OpenCV not used. Re-add it if a missed change is found that FFmpeg's decode cannot catch. | 2026-12-26 |

## Video statuses in the engine's terms

A recording shows a screen. It cannot show that a backend is real, that a deployment is up, or that nothing was edited, so the
strongest a video gives is **partly verified**, the same ceiling as reading code without running it.

| Video status | Engine status |
|---|---|
| demonstrated, partial | partially_verified |
| claimed_only, inconclusive | unverified |
| contradicted | unverified, with a review reason for a person (never an automatic "noncompliant") |

## Job system

One table, `public.probe_jobs`, for every check. One active job per (kind, thing checked); a finished result is reused unless a fresh run is asked for. A worker takes a job with a lease and renews it every third of the lease; a job whose worker stopped is taken over after the lease ends, and the old worker can no longer write. A failed attempt waits 30 s, 2 min, 8 min (capped at 30 min); after the last attempt the job is `dead` with its last error. A worker stops after a quiet minute, so a cloud task costs nothing when the queue is empty.

## Cloud worker (written, not deployed)

```
npm run infra -- plan | deploy --yes | build | start --tasks N | status | destroy --yes     # scripts/infra.mjs, template infra/probes-worker.yaml
npm run worker                                                                             # the same worker, on this machine
```

- **No AWS credentials in the worker.** The Fargate task has no task role. The worker takes and reports jobs, and asks for model calls, only through ReAmplify's worker API (`/api/probes/*`, header `x-probes-token`, secret `PROBES_WORKER_TOKEN`). The server picks the model for each role (weak = Nova Micro, strong and video = Nova Lite; `PROBES_MODEL_*`). A hostile page or video in the worker can reach no cloud credentials and cannot choose a model.
- **Results** come back as the check's report plus the images it cites, inline as base64, within 3.5 MB (the API takes 5 MB). Kept in the job row for now; a storage bucket needs permissions the Amplify server does not have.
- **Image:** Microsoft's Playwright image (Chromium) plus ffmpeg, Tesseract and yt-dlp, built in CodeBuild from a zip of the bundled worker. The build fails if Node's SQLite full-text search or a tool is missing.
- **Nothing runs on a schedule.** Tasks are started by `infra start` and stop after a quiet minute. Prices read from the AWS Pricing API on 2026-12-27 (us-east-1): Fargate USD 0.04048 per vCPU-hour and 0.004445 per GB-hour, so a 2 vCPU / 4 GB task is USD 0.0987 per hour while running; CodeBuild small USD 0.005 per minute.
- Checked without deploying: CloudFormation validates the template; the bundled worker (`infra bundle`) ran a real site job end to end with plain Node against the local server.

## Live-site check

```
npm run probe:site -- --url https://example.amplify.app [--out data/probes/site]
```

Headless Chromium, nothing clicked or submitted. Facts recorded (each pass, warn, fail or unknown, never a score): the page loads, time to load, visible text, uncaught script and console errors, failed requests, axe-core accessibility violations, sideways scrolling at 390 px, the phone viewport tag, same-site links, plus desktop and phone screenshots.

**Security rule.** Addresses are chosen by submitters, so every request the browser makes, and every link checked, must resolve to a public address (private, loopback, link-local such as the instance metadata service 169.254.169.254, carrier NAT and multicast are refused, IPv6 forms included). Link checks do not follow redirects. It is not verified whether Playwright's interception sees every redirect hop of a page load, so the final address is checked again, and **the cloud task that runs site checks must have an IAM role with no permissions**: a missed hop then reaches no credentials.

Measured 2026-12-27, one run each from this machine: reamplify.amplify.app 22.8 s (3.5 s to the first byte, probably a cold start: one run cannot tell), on-paper.amplify.app 15.6 s, scholarraah.amplify.app 6.5 s (one serious axe-core finding: color-contrast on 22 elements). Known gap: all three are single-page apps whose links are `#` routes, which the link check skips, so links come out "unknown".

### site-2: backend calls, history and the Lab's deployment row

- **Version.** The check is `site-2`. It adds the `backend` fact: the fetch and XHR calls the page made while loading, reduced to host, method, path (without query string) and status, at most 100 per page, deduplicated on host, method, path and status. Headers, bodies and query strings are stripped. A call to an AWS host is labelled by service (for example `execute-api`, `lambda-url`, `cognito-idp`, `dynamodb`, `s3`). The fact is never `fail`; it is `unknown` when no call was answered. A call seen is evidence of use at runtime, which a dependency listed in `package.json` is not.
- **History.** `JobQueue.history(kind, dedupeKey)` returns every job of that key, oldest first, of any status. Each result is cut to `{ run }` (`slimResult`): the stored result also carries screenshots, which the Lab never needs, and the queue reads would otherwise move them. Over HTTP the worker-side route is `GET /api/probes/jobs?kind=&dedupeKey=` (needs `x-probes-token`; 403 without it, 400 on a bad query).
- **Two checks an hour apart.** A dead link counts against an entry only when the load fact failed in two finished checks at least 1 hour apart. One failure leaves the row out, not charged. `POST /api/lab/probes/enqueue` (needs `x-lab-token`) queues a check for every live URL; a result younger than 1 hour is reused, otherwise a fresh one is queued, so the second check lands at least an hour after the first. `POST /api/lab/rescore` then recomputes the decisions from stored rows and the current history with no model call.
- **Working-deployment weights (PROPOSAL, not owner-agreed).** loads 3, content 2, errors 2, phone layout 1, accessibility 1, links 1. A `warn` counts half, an `unknown` fact is left out of both sides. Code: `SITE_WEIGHTS` in `apps/server/src/lab/decision.ts`. Backend calls are shown but carry no weight.
- **Not checked.** The `backend` fact has not been run through a real Chromium. Real Postgres `history` SQL has not been run; its test uses a stand-in for `jsonb_build_object` on pg-mem.
## AI testers (part of the live-site check)

```
npm run probe:site -- --url <address> --task "what a first-time visitor should be able to do" --testers
```

Two testers work the live site toward its main task, one action per turn, choosing from a numbered list of the visible controls:
**weak** = Nova Micro, text only (the list and the page text, no screen); **strong** = Nova Lite, which also sees a screenshot every step.
At most 15 actions each. Model ids: `REAMPLIFY_TESTER_WEAK`, `REAMPLIFY_TESTER_STRONG`.

- **Facts** (measured by tools): a control that did nothing. Same address, same text, same pixels, no request, no dialog, window or download, both on the press and on a second press after reloading the page. Script errors during the actions.
- **Hypotheses** (the model's own conclusion, labelled "model hypothesis, not evidence"): "completed the task", "got stuck because...". A run stopped by ReAmplify for repeating the same no-effect action three times is reported as "stopped for looping", not as the model's verdict.
- **Rules in code:** a choice must fit the control (type only into text fields, select only on dropdowns); invented control numbers are refused; no typing into password, card or one-time-code fields; nothing labelled delete, pay, buy, subscribe, sign out and the like is pressed; typed text is fake test text. Real people are not replaced: human testing is an optional slot.

Measured on scholarraah.amplify.app, task written by hand from its description ("Turn a scholarship's requirements into a checklist of what you need to prepare"):
- First version: 24 model calls, 107 s, both testers used all 12 steps. It flagged two controls as dead that were probably a download and a section switch; the strong tester typed the same text 10 times.
- After the fixes (side effects counted, dead controls confirmed after a reload, loop stop, action-fit check): 13 calls, 100 s, no control confirmed dead, both stopped for looping (weak after 5 actions on a control whose clicks timed out, strong after 8).
- Neither tester reached the task's outcome. With one site and a hand-written task this says nothing yet about the testers' quality: that needs the planted-case set (sites with known defects) planned for the benchmark.

## Video engine, Milestone 1

```
npm run probe:video -- --video demo.mp4 --claims claims.json [--captions demo.vtt] [--out data/probes/demo] [--model rules|nova]
npm run probe:video -- --url https://www.youtube.com/watch?v=... --claims claims.json
node scripts/make-test-video.mjs data/probes/fixture     # synthetic 20 s video with known content, for checking the engine
```

Writes `manifest.json`, `frames/`, `transcript.json`, `evidence-<hash>-<version>.sqlite`, `retrieval.json`, `report.json`.

- **Scan:** 96x54 grey at 5 frames per second. A 12x6 grid finds small changes (a one-cell banner is about 1.4% of the screen). Changes shorter than 200 ms can be missed; the manifest says so.
- **Frames kept:** first, last, before and after every change, one every 10 seconds; budget about 40 per 3 minutes. Identical screens reuse one image (hash and pixels must both agree).
- **Screen text:** Tesseract, sparse-text mode, lines under 50 confidence dropped.
- **Retrieval:** SQLite FTS5 with BM25, plus speech timing and visual change, merged by reciprocal rank; at most 12 images per video.
- **Judges:** `rules` (no model: compares the claim with screen text and speech; a text states a claim only if it shares 2 or more of its words and the texts together cover 40% of them; never says "demonstrated") and `nova` (Nova Lite with the ordered frames; every citation is checked in code and invented ids are removed).

Measured on the synthetic fixture (20 s, 3 known changes at 6, 12 and 14 s): 3 changes found at 5.8–6.2, 11.8–12.2 and 13.8–14.2 s, 9 frames kept, 4 images stored for 4 distinct screens, 3.7 s on this machine without OCR.

## Not done yet

- Tesseract is not installed on the owner's machine (its installer needs Windows admin approval). Until then screen text is reported as unavailable.
- No real video run yet: the owner will supply one. No real Nova image call made yet.
- Site check: one run per site per request (history keeps earlier ones), so a cold start is reported as slowness. The task for the AI testers is written by hand; deriving it from the submission is not built.
- Speech-to-text when there are no captions; fine inspection at 10–15 fps around spoken actions; claim extraction from speech.
- Milestones 2 and 3 of Video-Engine.md: the job table, the cloud worker, the reviewer view, and the 10-video annotated benchmark.
