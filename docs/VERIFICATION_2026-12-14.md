# Production verification, 14 December 2026

Target: https://reamplify.amplify.app (production) and https://preview-ib4r--reamplify.amplify.app (preview), checked from a home connection in India. All model calls are real (Amazon Nova 2 Lite on Bedrock, Tavily web search). Scripts: `scripts/verify-production.mjs` (HTTP, no-JavaScript browser, normal browser) and `scripts/agent-review.mjs` (AI agent). Times are wall-clock from the client and include network latency.

During this run the per-address limit for `/api/demo/evaluate` on production was raised from 5 to 25 for a few minutes, because the first attempt used up the 5 runs, and then put back. Before the counters were split per kind, the investigate and evaluate demos shared one daily counter; they are now separate.

## 1. Bare HTTP client: no cookies, no credentials (Node fetch)

| Request | HTTP | Time | Result |
|---|---|---|---|
| `GET /`, `/llms.txt`, `/robots.txt`, `/sitemap.xml` | 200 | 0.7 to 0.9 s | Readable first HTML, guide, crawl files |
| `GET /sample`, `/guide`, `/evaluator`, `/innovator/problems`, `/library` | 200 | 0.5 to 0.9 s | Real HTML pages. `/sample` carries the recorded result as a table |
| `GET /api/health` | 200 | 0.8 s | `mode: hosted` |
| `GET /api/library` | 200 | 0.8 s | 446 collected posts |
| `GET /api/library/search?q=late+invoices` | 200 | 0.9 s | 10 posts |
| `GET /api/demo/investigate`, `GET /api/demo/evaluate` | 200 | 0.2 s | Describe the calls |
| `POST /api/demo/investigate`, fresh problem (veterinary clinics re-typing vaccination records) | 200 | 14.6 s | "Requires further investigation", range 55.5 to 90.5, 3 of 7 criteria unknown, 9 evidence items from 2 sites. Unmet market need was unknown in the first run because its evidence came from one site |
| `POST /api/demo/evaluate`, empty body (preconfigured sample) | 200 | 7.7 s | Repository read (14 files). Claims: 3 partially verified, the deliberately false one unverified. Recommendation: hold for review |
| `POST /api/demo/evaluate`, fresh repository `sindresorhus/slugify` and 4 claims of our own | 200 | 6.7 s | Repository read (13 files). 3 true claims partially verified, "Uploads files to Amazon S3" unverified |
| `POST /api/demo/evaluate`, repository that does not exist | 200 | 5.2 s | `repoAccess: not_found_or_private`, no claims judged, a warning says so |
| `POST /api/demo/evaluate`, a GitLab address | 400 | 0.3 s | Refused before any work: "Use a public https://github.com/<owner>/<repo> address" |

No run took longer than the 20-second wait budget, so the 202-and-poll path was not exercised in production. It is covered by an automated test.

## 2. Browser with JavaScript turned off (Chromium)

| Page | HTTP | What a reader gets |
|---|---|---|
| `/` | 200 | 147 words: what the product is, links to the pages, and the two demo calls |
| `/sample` | 200 | 1,256 words: the recorded ruling, criteria table, evidence with links |
| `/guide`, `/evaluator`, `/innovator/problems` | 200 | 221 to 275 words each, including the demo calls |
| `/library` | 200 | 112 words |
| `/#/innovator/problems` | 200 | The same as `/`. A `#` address cannot be served differently without JavaScript |

Without JavaScript nobody can operate the app (add a problem, press a button). That needs the browser app or the demo API.

## 3. Normal browser (Chromium, fresh workspace, no cookie choice made)

| Step | Result | Time |
|---|---|---|
| Landing page, cookie card | PASS, the card floats | 3.7 s |
| Add a fresh problem (community libraries chasing overdue books) without choosing a cookie option | PASS | 2.1 s |
| Investigate it with web search | PASS, "Requires further investigation", 4 criteria unknown | 19.3 s |
| One press on "Run the sample evaluation" | PASS, repository read, false claim listed | 8.1 s |
| Record a human decision | PASS, the decision is shown | 1.9 s |
| Delete this browser's data | PASS | 1.4 s |
| Console or page errors | none | |

## 4. AI agent with a browser, given only the URL and the judging criteria

Amazon Nova Pro, run by `scripts/agent-review.mjs` with five tools (open, click, fill, wait, plain HTTP). It was told nothing about where anything is. 34 actions, about 4 minutes.

What it did on its own: opened the landing page, went to Innovator, added a problem, investigated it, went to Evaluator, pressed "Run the sample evaluation", tried to record a decision, then searched the library.

What this shows and does not show:
- It found and ran both live workflows from the landing page without help.
- It typed "Test problem statement" as its problem, so the investigation it ran says little about quality.
- It never opened `/llms.txt` or the guide, and never called the demo API, so we have no evidence a weak agent finds those.
- It could not choose "Hold" in the decision drop-down: the harness had no tool for drop-downs. That is a limit of our test harness, not of the app.
- Its scores (20, 18 and 22 out of 25, creativity not scored) are its opinion and lenient: it credited "solid error handling" it never tested. They are not evidence of what the judges will give.
- It is not independent of us in every sense: we wrote the harness and chose the model.

## Problems these runs found, and what was done

| Found | Fix |
|---|---|
| The code analyst named files by the wrong id, so true claims were marked unverified | A quote is now accepted when it appears verbatim in any file shown, and that file is cited. Re-run: true claims partially verified |
| Model replies with raw tabs inside JSON strings were rejected ("Bad control character") | Control characters inside strings are escaped before parsing |
| Licence files were offered to the analyst as code | Excluded |
| The agent's "Test problem statement" was filed in the shared library as a topic | Statements under six meaningful words, and research with no scored criterion, are no longer filed |
| Two runs on the same problem filed two near-identical topics | A new description that shares most words with a topic now refreshes it |
| `statusUrl` said http instead of https | Built from the forwarded protocol and host |

## Remaining limitations

- **Cold start.** Twice, the first request after a production deploy returned an empty HTTP 504 after about 25 seconds. On preview, after two further deploys, the first request succeeded both times (14.3 s and 16.7 s). The cause is not known: the platform logs do not show the failed request, because access logs are sampled. The wait budget is now 20 seconds and the guide tells clients to retry once on a 504.
- **Three test topics remain in the production shared library** ("a specified test scenario" and two about libraries chasing overdue books). Removing them needs a database command, which needs Docker, which this machine does not have.
- **Results vary between runs.** The same sample evaluation gave "partially verified" for the isPlainObject claim in one run and "unverified" in another before the quote fix. The same investigation gave different score ranges on different runs.
- **Static reading only.** No submitted code is run, so no claim can be better than "partially verified".
- **The demo limit is by address**, taken from a header a caller can fake. The daily total per kind (100) is what protects the budget.
- **Not checked:** other countries and networks, mobile browsers, screen readers on the production site, and a scorer that uses an approach other than ours.

## Cost of a keep-alive (evaluated, not built)

- The free plan pauses the backend after 7 days without use (Amplify skill reference `backend-environments.md`). One request every few days prevents that.
- The database does not pause by itself when idle, so a keep-alive does not add database running time. This month's usage so far is 0.98 BCU-hours (`aws amplifygen3 app get`). The free plan's monthly BCU-hour allowance was not found in the references read, so the headroom is unknown.
- A ping every few days costs one small request each time. A ping every few minutes, to avoid cold starts, would keep the compute warm but is not known to prevent the 504 above, whose cause is unknown.
- Recommendation: a scheduled request every 3 days against `/api/health` and one database read, run from GitHub Actions or an AWS scheduler, decided when the cold-start cause is known.