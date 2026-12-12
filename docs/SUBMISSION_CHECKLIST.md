# Hackathon submission checklist

Source: the official rules of **Amplify Your Ideas** on AWS Builder Center, "Terms and Conditions, last updated December 9, 2026", as pasted by the team. Re-read the live rules before submitting, because AWS can change them.

Dates: submissions open Dec 7, 2026 5:00 p.m. PT. **Due Jan 15, 2027 11:59 p.m. PT.** Judging runs Jan 16 to Feb 12, 2027. Finalists get one week to revise, and the app must stay live throughout.

Status values: `done`, `partial`, `todo`.

## Requirements

| # | Requirement (from the rules) | Status | Evidence, or what is left |
|---|---|---|---|
| 1 | Install the AWS Agent Toolkit with the Amplify skill and **use it to build the app** | todo | Install with `aws agent-toolkit add-skill --skill-name aws-amplify`. Keep dated evidence in `docs/AGENT_TOOLKIT_PROOF.md` and use the skill for the Amplify work |
| 2 | Web app with an **Amplify front end**, built on the **Amplify free tier** | todo | Amplify Gen 3 (the "new AWS Amplify"). Basic plan limits apply: 2 backends, 1 GB database per branch |
| 3 | **Live and publicly reachable** by judges **and the AI scoring system** at evaluation time (ship gate, pass or fail) | todo | Needs a public demo mode that works without sign-in |
| 4 | Stay live through the whole judging period (to Feb 12) and any finalist revision week | todo | The free plan pauses a backend after 7 days idle and requests do not wake it. Needs a scheduled keep-alive and a check |
| 5 | Public GitHub repo with the app code and a README | partial | Repo exists, private for now. README is written as the target (see `docs/README_CLAIMS.md`) |
| 6 | Repo under an **approved OSI open-source licence** | partial | `LICENSE` is MIT. Team still to confirm |
| 7 | Demo video under 3 minutes | todo | Judges need not watch past 3:00 |
| 8 | Video: say the competition name aloud, and start the video description with `#AWSAmplifyCompetition` | todo | |
| 9 | Video on YouTube, Vimeo, Facebook Video or Youku, publicly visible | todo | |
| 10 | Video: no third-party trademarks or copyrighted music without permission | todo | Check logos and badges that appear on screen |
| 11 | Article of **500+ words** published on AWS Builder Center | todo | Must cover the items in the next table |
| 12 | One category tag: `#workplace-efficiency`, `#daily-life-enhancement`, `#commercial-potential`, `#social-good` or `#personal-expression` | done | Chosen: `#workplace-efficiency`. Apply it in Builder Center when submitting |
| 13 | Original application, not previously published | todo | |
| 14 | Team of at most five, one entry per team | done | Three listed |

## Article contents (all required)

| Item | Status | Notes |
|---|---|---|
| (a) Overview of the build, why it matters, what problem it solves | todo | |
| (b) A key insight or "aha" moment | todo | Keep a running list while building |
| (c) A tip or resource for the builder community | todo | |
| (d) What was learned and what would be done differently | todo | |
| (e) **Cost of running the application** | todo | Needs real measurements: Amplify plan, Bedrock token cost per dossier and per evaluation. Use the token counters in `BudgetedModel` |
| (f) The designated app category | todo | |
| (g) Links to the live app, the repo and the demo video | todo | |

## Scoring criteria (25% each) and what we do about each

| Criterion | What judges look for | Our plan |
|---|---|---|
| Technical innovation and originality | A new approach, an unexpected mix of services, "I haven't seen that before". Ties are broken on this criterion | Unknown stays unknown, the score interval, quote verification, independent-evidence rule. Show them in the video |
| Craft and execution | Clean responsive UI, solid error handling, organised repo, **a README that lets someone else run the code**, reliability at the public URL | Keep the README runnable by a stranger, including without Bedrock access. Keep-alive. Error states in every screen |
| Usefulness and impact | A specific user, the problem shown clearly, proof it saves time | Name a specific user (an organiser judging a round, a founder choosing a problem). Measure time with real runs. Do not claim savings that were not measured |
| Creativity and storytelling | Article and video open with the problem, show the app working, share an honest "aha" | Write the article from the build log |

## Engineering consequences

- **The AI scorer is a visitor with no account.** The first screen must work with sample data and no sign-in, and every claim on it must be true.
- **A public app that calls Bedrock can be used by strangers.** Needs sign-in for live model runs, per-user quotas, a hard monthly budget cap, and prepared example dossiers for the public demo.
- **Keep-alive.** Ping the backend on a schedule so it never reaches the 7-day idle pause, and check it daily until Feb 12.
- **Node.js.** AWS's guide for the Amplify skill lists Node.js 24 or later. This machine has Node 22.20. Check whether the CLI needs it before changing anything.
- **Docker or Finch** is needed only to run the Amplify backend on this computer. Deploying does not need it.

## Scope decision

No scope cut. The team has two more developers. Plan: submit first, label every unfinished capability **In development** in the README (the status table is generated from `docs/README_CLAIMS.md`, so it cannot claim more than the ledger says), and roll the rest out after submission. `npm run release:check` enforces this before the repository is made public.
