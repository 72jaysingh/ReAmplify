# ReAmplify: a judge that says "unknown" when it does not know

DRAFT for AWS Builder Center. Not published. Items marked TODO need the owner before posting.

Category tag: `#workplace-efficiency`

## What we built and why

Anyone who has judged a hackathon round knows the work. Hundreds of entries arrive. Each one has a write-up, a repository, a live link and a video. A person has time to read maybe a tenth of it properly.

ReAmplify is a web app that reads those entries for the judge. It has two workspaces on one evidence engine. Innovator mode asks whether a problem deserves to be solved. Evaluator mode scores a submission against a round's rubric. Both modes follow rules we wrote into the code and into `AGENTS.md`:

- **Unknown is a value.** If there is no evidence for a criterion, the status is `unknown`. The engine never fills the gap with a default score or an average.
- **Hypotheses are not evidence.** A claim written by a model is typed `hypothesis` and is never cited as support.
- **Quotes must be verbatim.** A passage a model cites is dropped unless it appears word for word in the source text.
- **The system recommends, a person decides.** There is no automatic rejection.
- **Submitted text is untrusted data.** It is fenced inside prompts and never placed where it could act as an instruction.

The front end and API are hosted on AWS Amplify Gen 3. Models run through Groq first, then Amazon Bedrock (Nova). The engine in `packages/core` imports no AWS or model SDK, so it can be tested without either.

To see whether it works on real material, we pointed it at the public entries of this very hackathon. That is the Live Evaluation Lab. It reads each entry's write-up, reads the linked GitHub repository as files without running it, checks the live link, and searches the web for independent confirmation of the problem the entry claims to solve. Each entry gets one whole-number score out of 100 and a place in a public top 100. The Lab labels every result as an independent AI evaluation from public material. It is not an AWS ranking and not a prediction of the real results.

## Our own entry is in our own ranking

ReAmplify's entry appears in its own public ranking, under the id `reamplify-self`. We did not hide it, and we did not exempt it from the rules. At the moment it is a stand-in. Once the real Builder Center submission exists, we will remove the stand-in and the Lab will pick up the real entry and score it like any other. Until then, read our position in the table as scored by our own tool, which is a reason to trust it less, not more.

## The aha moment: our failures were lowering other teams' scores

Our first full runs gave scores that changed between runs. We looked at why. The cause was not the entries. It was us.

When GitHub refused a repository download, Tavily ran out of search credits, or Bedrock throttled a call, the affected row came back empty. The scoring then counted the empty row against the team. A team with a perfectly good public repository lost points because our download failed.

That broke our own first rule, so we rebuilt the row logic around one question: **whose side failed?**

- **Floor.** The row gets 2 out of 10 only when the check shows a failure on the team's side. Examples are a repository that is private or missing, or a live link that failed two checks at least one hour apart. One failed check is not enough.
- **Dropped.** If our check failed (blocked download, model failure, search did not run), the row is removed from both the points and the weight. It is never charged to the team.
- **The best result stands.** A later run of unchanged content that examined less because of our own limits never replaces a more complete earlier result.
- **The 70% rule.** An entry is ranked only when the rows examined cover at least 70% of the weight that applies. Below that it is shown as Thin and waits for a re-run.

We also added an autopilot (`npm run lab:autopilot`). It lists entries that are new, changed, or incomplete, and reviews only those. A failed call waits and tries again instead of skipping. We use several Tavily keys, and a key that runs out of credits is set aside for six hours. Bedrock calls are limited to 6 at once and 150 per minute per model, with up to 5 retries after throttling. The repository download waits 3, 12 and 30 seconds after a 403, 429 or timeout.

## A tip for other builders

Cost Explorer's default view shows cost after credits. If your account has credits, the monthly total can read near zero while your real usage is large. Filter by record type to see what you consume:

```
aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2027-01-01 \
  --granularity MONTHLY --metrics UnblendedCost \
  --group-by Type=DIMENSION,Key=RECORD_TYPE
```

The same query grouped by `USAGE_TYPE` and filtered to Bedrock gives input and output tokens per model. Check this before you tell anyone what your app costs.

## What it costs to run

All figures come from AWS Cost Explorer for account 700640308663, queried with `aws ce get-cost-and-usage` on 2026-12-31 (details under Sources).

**Important limit:** these are account totals. The account also runs other work. I could not attribute spend to ReAmplify by tag, because the cost-allocation-tags query returned nothing. So only the Bedrock and Amplify lines below are likely ReAmplify. Even those may include other use of the account.

| Item | December 2026 (month to date, Cost Explorer marks it estimated) |
|---|---|
| AWS Amplify | about $0.00 (a value of -$0.0000000004 after credits) |
| Amazon Bedrock, usage before credits | $36.96 |
| of which Nova 2 Lite input tokens | $20.22 for a reported quantity of 61,265.752 |
| of which Nova 2 Lite output tokens | $16.31 for a reported quantity of 5,931.376 |
| of which Nova Pro, input and output | $0.32 and $0.10 |
| Whole account, usage before credits | $119.85 |
| Whole account, credits | -$159.85 |
| Whole account, flat-rate subscription | $40.00 |
| Whole account, net charge | about -$0.0000074 |

So the net bill for December is effectively zero because credits covered all usage, but the usage itself was real money: $36.96 on Bedrock alone. Without credits, that is what the Lab would have cost.

Per entry, our own measurements from 2026-12-26 on four real submissions were 12 to 23 model calls and about 30,000 to 55,000 input tokens per evaluation (recorded in each report's `usage`). That is a figure from our docs, not from Cost Explorer. A rough upper bound per entry, an **estimate**: $36.96 divided by the 348 reviews of one run gives about $0.11. It is an upper bound because the Bedrock line also includes retries, re-runs and development calls, and I have not separated them. Cost Explorer does not give a per-dossier cost, so a measured per-dossier figure is **unknown** until the token counters in `BudgetedModel` are summed for a clean run (TODO).

The Amplify free tier covers hosting. We have no measured figure for a month with real public traffic, and we do not claim one.

## What we learned and what we would do differently

- **Build the "whose fault" distinction first.** We added it after seeing scores move. A fair tool decides on day one which failures belong to the subject and which belong to the tool.
- **Our own stability check is thin.** The only run so far covered two entries. One moved 20 points between two identical passes. We say in the docs that a gap of a few points is not a reliable order, and we have not yet done the 30-entry run.
- **Parallel runs would have saved a night.** A full pass over 348 entries took far longer than we wanted. We built throttling and waiting in as a fix for failures, and parallelism came second.
- **Read the platform terms before scraping.** The Lab reads the public Builder Center endpoint. The AWS Site Terms and Builder Center Terms restrict data mining and derivative use without consent. We proceeded knowingly, run sync only when the owner triggers it, and never read or store likes, comments or views. Written permission from AWS Builder Support would remove the risk.
- **The demo video row is paused for every entry.** Video analysis is not built, so no entry is scored on its video, ours included.

## Links

- Live app: TODO (public URL not recorded in the repo yet)
- Repository: https://github.com/72jaysingh/ReAmplify (private until the release check passes; TODO make public before posting)
- Demo video: TODO (not made yet)
- Team: ZeCode Labs

## Sources

Every cost figure above comes from these AWS CLI calls, run 2026-12-31 against account 700640308663 (confirmed with `aws sts get-caller-identity`). Access was granted; nothing is guessed.

| Figure | Command and filter | Period | Service |
|---|---|---|---|
| Amplify, about $0.00 | `aws ce get-cost-and-usage --metrics UnblendedCost --granularity MONTHLY --group-by SERVICE` | 2026-12-01 to 2027-01-01 (estimated) | AWS Amplify |
| Bedrock $36.96 | same, with `--filter RECORD_TYPE=Usage`, grouped by SERVICE | 2026-12-01 to 2027-01-01 | Amazon Bedrock |
| Nova 2 Lite and Nova Pro lines | same filter plus `SERVICE=Amazon Bedrock`, grouped by `USAGE_TYPE`, metrics UnblendedCost and UsageQuantity | 2026-12-01 to 2027-01-01 | Amazon Bedrock |
| Account usage $119.85, credits -$159.85, subscription $40.00, net -$0.0000074 | grouped by `RECORD_TYPE`; net is the sum over all services grouped by SERVICE | 2026-12-01 to 2027-01-01 | all services |
| $0.11 per entry | estimate: $36.96 / 348 reviews, not a Cost Explorer value | December 2026 | Amazon Bedrock |
| 12 to 23 calls, 30,000 to 55,000 input tokens | `docs/LIVE_LAB.md`, measured 2026-12-26 on four entries | 2026-12-26 | n/a |
| Cost per dossier, public-traffic cost | unknown: not measured | n/a | n/a |

The "quantity" values for Nova are as Cost Explorer reports them. I did not confirm the unit (the implied rate fits a per-1,000-token unit, which is an inference). The 348 count comes from the owner's description of a full review run, not from a log I read.
