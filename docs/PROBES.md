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

- **No AWS credentials in the worker.** The Fargate task has no task role. The worker takes and reports jobs, and asks for model calls, only through ReAmplify's worker API (`/api/probes/*`, header `x-probes-token`, secret `PROBES_WORKER_TOKEN`). The server picks the model for each role (weak = `us.amazon.nova-lite-v1:0`, strong and video = `us.amazon.nova-2-lite-v1:0`; `PROBES_MODEL_WEAK`, `PROBES_MODEL_STRONG`, `PROBES_MODEL_VIDEO`, defaults in `apps/server/src/main.ts`). A hostile page or video in the worker can reach no cloud credentials and cannot choose a model.
- **Results** come back as the check's report plus the images it cites, inline as base64, within 3.5 MB (the API takes 5 MB). Kept in the job row for now; a storage bucket needs permissions the Amplify server does not have.
- **Image:** Microsoft's Playwright image (Chromium) plus ffmpeg, Tesseract and yt-dlp, built in CodeBuild from a zip of the bundled worker. The build fails if Node's SQLite full-text search or a tool is missing.
- **Nothing runs on a schedule.** Tasks are started by `infra start` and stop after a quiet minute. Prices read from the AWS Pricing API on 2026-12-27 (us-east-1): Fargate USD 0.04048 per vCPU-hour and 0.004445 per GB-hour, so a 2 vCPU / 4 GB task is USD 0.0987 per hour while running; CodeBuild small USD 0.005 per minute.
- Checked without deploying: CloudFormation validates the template; the bundled worker (`infra bundle`) ran a real site job end to end with plain Node against the local server.

## Live-site check

```
npm run probe:site -- --url https://example.amplify.app [--out data/probes/site]
```

Headless Chromium, nothing clicked or submitted (the `site-3` flow tester below is the only path that clicks, signs in or signs up, and only when given the write-up). Facts recorded (each pass, warn, fail or unknown, never a score): the page loads, time to load, visible text, uncaught script and console errors, failed requests, axe-core accessibility violations, sideways scrolling at 390 px, the phone viewport tag, same-site links, plus desktop and phone screenshots.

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
**weak** = Nova Lite (`us.amazon.nova-lite-v1:0`), text only (the list and the page text, no screen); **strong** = Nova 2 Lite (`us.amazon.nova-2-lite-v1:0`), which also sees a screenshot every step. (An earlier version of this page said Nova Micro and Nova Lite. The code and the server defaults use the two models named here.)
At most 15 actions each. Model ids: `REAMPLIFY_TESTER_WEAK`, `REAMPLIFY_TESTER_STRONG`. This is the older, hand-tasked path (`--task`, `--testers`). The production worker never ran it, because job input held only the address. The task text here is written by a person, so it is the one place a task is put in the prompt as an instruction. The `site-3` flow tester below replaces it for the Lab and takes the team's text only as quoted data.

- **Facts** (measured by tools): a control that did nothing. Same address, same text, same pixels, no request, no dialog, window or download, both on the press and on a second press after reloading the page. Script errors during the actions.
- **Hypotheses** (the model's own conclusion, labelled "model hypothesis, not evidence"): "completed the task", "got stuck because...". A run stopped by ReAmplify for repeating the same no-effect action three times is reported as "stopped for looping", not as the model's verdict.
- **Rules in code:** a choice must fit the control (type only into text fields, select only on dropdowns); invented control numbers are refused; no typing into password, card or one-time-code fields; nothing labelled delete, pay, buy, subscribe, sign out and the like is pressed; typed text is fake test text. Real people are not replaced: human testing is an optional slot.

Measured on scholarraah.amplify.app, task written by hand from its description ("Turn a scholarship's requirements into a checklist of what you need to prepare"):
- First version: 24 model calls, 107 s, both testers used all 12 steps. It flagged two controls as dead that were probably a download and a section switch; the strong tester typed the same text 10 times.
- After the fixes (side effects counted, dead controls confirmed after a reload, loop stop, action-fit check): 13 calls, 100 s, no control confirmed dead, both stopped for looping (weak after 5 actions on a control whose clicks timed out, strong after 8).
- Neither tester reached the task's outcome. With one site and a hand-written task this says nothing yet about the testers' quality: that needs the planted-case set (sites with known defects) planned for the benchmark.

## AI tester (site-3)
```
npm run probe:site -- --url <address> --flow --write-up-file desc.txt [--repo https://github.com/owner/repo]
npm run probe:flow -- <Lab submission id> [...]      # local trial on real Lab entries, Bedrock with local AWS credentials, Nova only
```
**Version.** The live-site check is `site-3` (`SITE_PROBE_VERSION`, `packages/probes/src/site/version.ts`). A stored result of an older version is not reused. Code: `instructions.ts`, `auth.ts`, `backend.ts`, `flow.ts` in `packages/probes/src/site/`.

**What it does.** It reads the team's own words, works the app's main task like a first-time visitor, may sign in with the team's own demo account or create one throw-away account, and records whether the app's backend answered. The reason: the hackathon needs a deployed app that works for the AI scorer, and a page that loads can have a dead backend behind it.

**Extraction.** Job input is `{ url, writeUp, repoUrl }`: the first web link of the live-link field, the description cut to 12,000 characters, and the GitHub address. The README is fetched from `raw.githubusercontent.com` (public addresses only, 10 s, 1 MB read, first 12,000 characters; a 404 or private repo means no README and is not charged). One model call (weak) copies, word for word, the main thing a user should do, any how-to-test steps and any demo username and password. The write-up and README sit in fenced data blocks, never in the charter or the task. Code then keeps only items that are a verbatim substring of the write-up or README (whitespace-normalised), at most 300 characters each, at most 8 steps; credentials need both parts. A malformed reply or model error gives no instructions, which is our failure and is not charged. The artifact `flow-instructions` stores the quotes, their source, hashes and retrieval time. It does not repeat the demo password.

**Login and sign-up rule.** The model never sees or types a secret. Code runs two actions, `login` and `signup`, on the form around a visible password field.
- Login: only with demo credentials quoted from the team's text, at most 2 attempts, never on a third-party identity host.
- Sign-up: at most 1 attempt, only when the form asks for username, email, display name, password, password confirmation or a terms box. Not eligible: phone, payment, invite or referral code, one-time code, personal data (address, birth date, ID), or a page that offers only "continue with Google/GitHub/...". A field the classifier cannot place is `unknown`, ours, not charged. Optional phone or invite fields are left empty.
- The account is `reamplify-<8 hex>@example.com`, username `rxtest<8 hex>`, a 20-character random password from `crypto.randomBytes`. Evidence records email, username, host and time, and says "password not recorded". The password is not logged, not in a fact, not sent to a model.
- After sign-up: a verification step (email or code) gives `verification_required` (team side). An error with the form still showing, for example an address the app does not accept, gives `signup_refused`, which is unknown (ours).

**Wall evidence.** A login wall is concluded only when the tester ended `needs_login` or stuck, a password field is visible or the final path is an auth path, the main flow was not completed, and there is no way in: no demo credentials, and sign-up absent, ineligible or ended in verification. 401 or 403 from the app's own backend before our login is recorded as support. A model saying "needs login" without a password field or auth path is `unknown`. A "Log in" link on an open page is not a wall. A demo account that was given but rejected is `unknown`.

**Facts added to the run** (each carries evidence ids):
| id | status | meaning |
|---|---|---|
| `wall` | pass: open or we got in. fail: login wall with no way in (team side). unknown: not decided or ours | scored only through the floor rule in [LIVE_LAB.md](LIVE_LAB.md) |
| `flow` | pass, warn, fail, unknown | the main flow works, backend included |
| `flow-backend` | pass or warn (working), fail (failing), unknown | display only, no weight of its own |
| `flow-instructions` | pass (found), unknown (none) | quotes with their source |
| `flow-account` | pass | only when we created an account |

`flow` is decided by tools. `fail` needs tool evidence: a server error (5xx) or an unanswered fetch or XHR during the flow, a control confirmed dead on a fresh load that is the last control pressed with no outcome after it, or an uncaught page error in the last acting step with no outcome. `pass` needs the tester to end `completed` and tool evidence of an outcome (address or text changed, or a first-party call answered 2xx or 3xx after the action) and no failing backend. `warn` is a result with rejected calls (other 4xx) or a page error after the outcome. The model's own word ("completed", "stuck") is a hypothesis. Model errors, limits, no valid action twice, looping, refused sign-up, throttling (429) and "stuck" with no tool evidence are `unknown`.

**Backend classes** (`backend.ts`). Per call: host, method, path without query, status, class. `ok` 200 to 399, `auth` 401 or 403, `rejected` other 4xx, `throttled` 429, `server_error` 500 to 599, `network` status 0 or request failed. Analytics, font, CDN and error-tracker hosts are ignored. AWS hosts are labelled by service. Verdicts: `working`, `failing`, `auth_wall`, `none` (a static app; not a failure), `unknown`. Only calls made after the flow started are counted.

**Safety.** Non-destructive actions only. Pressing is refused for anything labelled delete, pay, buy, subscribe, sign out, invite, share, publish, post, send and the like. Typed text is "ReAmplify test input" or a short fake value. One file upload action sets a fixed 20-byte text file. All requests run in the guarded browser context (private-address guard on every request, downloads, service workers and permissions off). The team's text cannot add an action, because every action is checked in code against the control list.

**Limits per app.**
| Limit | Value | When reached |
|---|---|---|
| Actions (steps) | 20 | flow `unknown` |
| Model calls | 30 (1 extraction and at most 29 step calls) | flow `unknown` |
| Flow time | 240 s | flow `unknown` |
| Whole probe, wake wait and flow included | 420 s | flow `unknown` |
| Wake wait on 502, 503 or 504 | one wait of 60 s, then one reload | the failure is recorded |
| Sign-up attempts | 1 | stop trying |
| Login attempts | 2 | stop trying |
| Screenshots kept | 8 for the flow | later ones skipped |

**Weight.** `FLOW_WEIGHT = 3` in `apps/server/src/lab/decision.ts` is a ReAmplify PROPOSAL. The owner has not agreed it. It is kept out of `SITE_WEIGHTS`, which still sums to 10.

**Three fixes in this version.**
- (a) A first answer of 502, 503 or 504 (a free-plan app waking up) is retried once after 60 s (`loadWithWake`). The `loads` fact states the wait.
- (b) The live-link field can hold several links, for example `https://x.amplifyapp.com/ , https://youtu.be/...`. `firstWebLink` takes the first web link (split on whitespace, comma, semicolon, pipe). In the trial list, one entry puts a YouTube link first, so its first link is the video, not the app. That is a rule of the first-link choice, not a parse error, and it is not changed here.
- (c) `h.startsWith is not a function`. Root cause: the link step ran `document.querySelectorAll("a[href]").map(a => a.href).filter(h => h.startsWith(origin))` inside `page.evaluate`. `a[href]` also matches SVG anchors, whose `.href` is an `SVGAnimatedString`, not a string. The call sat outside any try block, so the error left `runSiteProbe` and the job failed. Reproduced first in real Chromium with `<svg><a href="/x">`; now the in-page code reads `baseVal`, `sameSiteLinks` keeps only strings, and a failure of the step gives the `links` fact status `unknown`.
- (d) Found by the trial, see below: under `tsx`, esbuild wraps named functions in `__name(...)`, and a function sent to `page.evaluate` fails in the page with `ReferenceError: __name is not defined`. In the first trial run 5 of 10 apps ended with `model_error` from this, and the other 5 had the same fault on any action that used it. `guarded()` now adds an init script that defines `__name`. Test: a guarded page runs code that calls `__name`, and a plain page does not. The unit tests did not catch it because vitest does not use `keepNames`.
- (e) Found by the trial on WasteConnect: (1) a press that only opened the sign-up page ("Get Started" going to `/auth`) counted as the app's outcome, so the wall check said "open" although the app wanted an e-mail verification code. Outcome evidence now also requires that the page the press ended on is not an auth path and shows no password field. (2) The tester typed into "Enter the code from your email", because the secret-field rule only knew `otp` and `one-time`. The rule now also covers verification, confirmation or security codes, "code from/sent/enter ... code", codes by e-mail, SMS or authenticator, 2FA and MFA. Test: a fake app with a landing page, a sign-up that needs a code, and a code field.

### Trial on 10 real Lab entries (2026-12-31)
Local run, `npm run probe:flow`, local AWS credentials, Amazon Nova only (weak Nova Lite, strong Nova 2 Lite), this PC. Text and links came from the public Lab API (`/api/lab/submissions/<id>`). Raw output: `.agents/tasks/live-tester/trial/run2-after-fix.jsonl`; evidence per app under `data/probes/trial/<id>` (git-ignored). The private-address guard stayed on.

How the 10 were chosen (from the 350 entries, 288 with a live link; picked by hand from these filters, not at random, so it is not a sample of the Lab):
- a login: 12 entries match a demo-account or password pattern in the description (a rough text filter). Picked from them: Bus Factor Radar, duely, TierZero, QuakeReady, MainGate Tracker. The tool then found a quoted demo account in three (MainGate, duely, Bus Factor); TierZero and QuakeReady have none.
- free hosts that can sleep: MainGate Tracker and SURYAURJA (onrender.com), ResidentialNexus (vercel.app)
- the live-link field with several links (2 of the 288 entries with a live link): WasteConnect (`https://main.d28uvwb1b1tuqr.amplifyapp.com/ , https://youtu.be/...`)
- other hosts: findingtrail.app, basketwise.azlabs.ai, duely.sushank.dev
No entry in the trial was asleep when run (all 10 loaded).

| App | wall | flow | steps | backend calls seen | model calls | flow seconds | reason |
|---|---|---|---|---|---|---|---|
| MainGate Tracker (onrender, demo account in text) | pass | pass | 9 | 0 | 11 | 47 | a result was produced; the app made no backend call |
| WasteConnect (several links), after fix (e), run 3 | fail | unknown | 20 | 1 | 21 | 61.8 | login wall: the sign-up needs an e-mail verification code. The tester wasted 12 steps trying to type a password, which is refused; the tool then signed up with a test account and the app asked for the code. In run 2 (before fix (e)) this app was `wall` pass, because opening the sign-up page counted as an outcome |
| Bus Factor Radar (demo account in text) | pass | unknown | 5 | 7 | 7 | 35.1 | tester said stuck, no tool evidence of a fault; backend answered (pass) |
| duely (demo account in text) | pass | unknown | 13 | 8 | 15 | 76.6 | tester said stuck on a blank page, no tool evidence; the demo login was skipped: "no password form on this page", then the login form could not be used (click timeout) |
| TierZero (demo account in text) | pass | unknown | 2 | 7 | 4 | 19 | tester said stuck, no tool evidence; backend answered (pass) |
| SURYAURJA (onrender) | pass | unknown | 20 | 4 | 21 | 118.1 | step limit reached; backend answered (pass) |
| ResidentialNexus (vercel) | unknown | unknown | 20 | 6 | 21 | 72.2 | step limit reached |
| QuakeReady (demo/test steps in README) | unknown | unknown | 5 | 2 | 7 | 33.1 | "stuck"; the code then tried one sign-up and the form stayed, so `signup_refused`, which is unknown |
| findingtrail.app | pass | pass | 2 | 0 | 4 | 17.8 | a result was produced; the app made no backend call |
| Basketwise (azlabs.ai) | unknown | unknown | 12 | 2 | 14 | 68.2 | the tester said completed, but the run ended on a login form it could not pass, so nothing is judged |

Rows are from run 2 (after fix (d)), except WasteConnect, which was run again after fix (e) (`run3-wasteconnect-after-fix2.jsonl`). The other nine rows ran before fix (e) and were not rerun, so a verdict there could differ now. Totals of run 2: 125 model calls for 10 apps (10 weak, 115 strong); 12.5 calls per app on average; 56.5 s mean flow time; 737 s wall time for all ten, including the page checks. Run 3 used 21 model calls for WasteConnect, the same as run 2. Run 1 (before fix (d)) is kept as `run1-before-fix.jsonl`: 5 of 10 ended with `model_error` from `__name`.

What the trial shows, and what it does not:
- Three apps had a demo account quoted in their text (MainGate Tracker, duely, Bus Factor Radar). MainGate: the code logged in with it, the password form went away, and the main flow passed. duely and Bus Factor Radar: the code skipped the demo login ("no password form on this page" and "the login form could not be used: click timeout"), so the demo account was not used and the result is unknown. Whether those two demo accounts work is not known.
- WasteConnect is the one app with login evidence: its sign-up creates an account but needs an e-mail code, so a scorer without a mailbox cannot get in. The tool recorded a test account (`reamplify-<8 hex>@example.com`, password not recorded) in `flow-account`.
- One app got a wall `fail` (WasteConnect, after fix (e)) and none got `flow` fail. The trial cannot show how often the tester finds a real defect or invents one: that needs apps with known defects (the planted-case set). `flow` passed on 2 of 10 and was `unknown` on 8, which is not charged. Of the 8: 3 hit the step limit (ResidentialNexus, SURYAURJA; WasteConnect behind its wall), 4 were "stuck" by the model with no tool evidence (Bus Factor Radar, duely, TierZero, QuakeReady) and 1 ended on a login form it could not pass (Basketwise). That is a high share of `unknown` for a ranking that leaves unknown parts out: most apps would get no flow points.
- Basketwise: the model said completed and showed a week plan in its screenshot description, but the run is `unknown`, because the run ended on a login form. This may be a false unknown caused by a visible password field on a page that is otherwise open. It was not investigated.
- The test-step extraction takes README lines that are developer commands ("pnpm install") as how-to-test steps for Basketwise. They are quoted but the tester only sees them as text, never as an action.
- Static or client-only apps (0 backend calls) pass on page evidence alone.

### Cost estimate (an estimate, not a bill)
Basis: measured tokens of the second trial run, 10 apps: weak 1 call per app, 33,559 input and 1,494 output tokens in total; strong 115 calls, 199,499 input and 11,765 output tokens in total (tokens as returned by Bedrock, screenshots included). Prices read on 2026-12-31 from the AWS Price List API (`aws pricing get-products --service-code AmazonBedrock`, region us-east-1, on-demand standard, publication date 2026-12-29), because `aws.amazon.com/bedrock/pricing/` returned no text to a fetch in this session:
- Nova Lite: 0.00006 USD per 1K input tokens, 0.00024 USD per 1K output tokens.
- Nova 2.0 Lite: 0.00033 USD per 1K input tokens, 0.00275 USD per 1K output tokens (standard tier; priority and flex tiers have other prices).

| Case | Model calls | Estimated cost |
|---|---|---|
| The 10 trial apps, measured tokens | 125 | 0.10 USD |
| Mean per app | 12.5 | 0.010 USD |
| 288 apps at the measured mean | 3,600 | about 2.90 USD |
| 288 apps at the 30-call limit (1 weak call at the largest weak token count seen, 29 strong calls at the largest mean per-call strong tokens seen: 2,836 in, 134 out) | 8,640 | about 11.03 USD |

Not included: the Lab's own model evaluation of each entry, the video check, Fargate, Postgres and data transfer. The worst case assumes per-call tokens stay at the largest value seen; a longer page or a longer history would cost more. 10 apps is a small sample picked by hand.

### Not checked
- No app with a known defect was run, so the rate of true `fail` verdicts and of false `pass` verdicts is unknown.
- The trial did not run through the production worker, the queue or the Lab scoring path. `runSiteProbe` was called directly. No stored Lab row changed.
- A sign-up that gets into an app: none did. WasteConnect's created an account but needed an e-mail code, and QuakeReady's was refused. The path "account created, then the app is used" ran only against the local fake app in `flow.test.ts`.
- A real 502, 503 or 504 wake was not seen; `loadWithWake` is covered with a fake load and fake sleep only.
- The 420 s probe deadline under the worker's 180 s lease renewal was not run. The longest probe in the trial took 132 s.
- Prices were read from the AWS Price List API, not from the web page.
- Run-to-run variation was not measured: each app ran once in the fixed run.
- The web UI does not show the new facts; not checked.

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
