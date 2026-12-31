<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/reamplify-logo-with-name-on-dark.svg">
  <img src="assets/brand/reamplify-logo-with-name.svg" alt="ReAmplify" width="260">
</picture>

**Innovation Intelligence and Evaluation Platform**

**Decide it. Verify it. Show the evidence.**

One evidence engine with two workspaces. **Innovator Mode** decides which problems deserve to be solved. **Evaluator Mode** judges competition submissions round by round and checks whether the work does what it claims.

Built by **ZeCode Labs** for the AWS Amplify Hackathon

<p>

<img src="https://img.shields.io/badge/Unknown%20stays%20unknown-No%20invented%20scores-1F3A5F?style=for-the-badge" alt="Unknown stays unknown" />

<img src="https://img.shields.io/badge/Humans%20decide-Recommendations%20only-6B4400?style=for-the-badge" alt="Humans decide" />

</p>

<p>

<img src="https://img.shields.io/badge/TypeScript-strict-007ACC?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />

<img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React" />

<img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />

<img src="https://img.shields.io/badge/Hono-API-E36002?style=flat-square" alt="Hono" />

<img src="https://img.shields.io/badge/Vitest-tests-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />

<img src="https://img.shields.io/badge/AWS%20Amplify%20Gen%203-hosting%20%C2%B7%20data-FF9900?style=flat-square" alt="AWS Amplify" />

<img src="https://img.shields.io/badge/Amazon%20Bedrock-Nova-232F3E?style=flat-square" alt="Amazon Bedrock" />

<img src="https://img.shields.io/badge/Playwright-browser%20checks-2EAD33?style=flat-square" alt="Playwright" />

</p>

[**Run it**](#-run-it) · [**Two modes**](#-two-modes) · [**Features**](#-what-reamplify-does) · [**Live Lab**](#13--live-evaluation-lab) · [**Architecture**](#-architecture) · [**Tech stack**](#-tech-stack) · [**Future scope**](#-future-scope) · [**Team**](#-meet-the-developers) · [**For developers**](#-for-developers)

<br />

<img src="assets/screenshots/landing-1440.png" alt="The ReAmplify landing page: headline, a particle tree and two start buttons" width="100%" />

<img src="assets/screenshots/lab-top100-1440.png" alt="The Live Evaluation Lab, Top 100 tab, with the counts of ranked and thin entries" width="100%" />

</div>

---

## 🚀 Run it

You need Node.js 22+ and, for the AI features, an AWS profile with Amazon Bedrock access in `us-east-1`. Importing and browsing work without AWS.

```bash
git clone https://github.com/72jaysingh/ReAmplify.git
cd ReAmplify
npm install
npm run build:web
npm start                       # http://127.0.0.1:8787
```

| Command | What happens |
|---|---|
| `npm start` | Serves the API and the built UI on `127.0.0.1:8787`. Data is kept as JSON in `data/store`. |
| `npm run dev -w @reamplify/web` | Vite dev server on port 5173 with hot reload. It forwards `/api` to the server, so run `npm start` too. |
| `npm test` | Unit and API tests. No network, no AWS. |
| `npm run typecheck` | `tsc --noEmit` for every package and app. |
| `npm run e2e:browser` | Drives the pages in real Chromium against a running server. Makes no model calls. |
| `npm run lab:autopilot` | Reviews every Live Lab entry that still needs it, three at a time, and asks again until the queue is empty. Needs `LAB_SYNC_TOKEN` and `REAMPLIFY_URL`. |
| `npm run lab:stability` | Scores evaluated Lab entries twice and reports how far the two passes differ. |
| `npm run check:diagrams` | Parses the Mermaid diagrams in this README with the real Mermaid parser. |
| `aws amplifygen3 deploy -e preview` | Builds and deploys the app and its PostgreSQL backend to an Amplify Gen 3 environment, then waits until `/health` answers. Use `-e production` for the live site. |
| `npm run infra -- status` | Shows the state of the live-site check worker (one CloudFormation stack on AWS Fargate) and how many worker tasks run. |
| `npm run infra -- start --tasks N` | Starts or stops worker tasks. Tasks bill only while they run, so `--tasks 0` ends the cost. |
| `npm run infra -- destroy --yes` | Deletes the worker stack. |

Server logs print to the terminal. The local server listens on loopback only. Neither the local nor the deployed app has a sign-in: a visitor, including an automated judge, can use it straight away. The deployed app keeps each browser's work in PostgreSQL under a random workspace code.

## 🧩 The problem

<table>

<tr>

<td width="33%" valign="top">

### 🔍 Ideas without evidence

People pick problems because they sound good. The evidence is spread across complaint sites, research papers, issue trackers and competitor pages, and an adequate product may already exist.

</td>

<td width="33%" valign="top">

### 📚 Reviews that don't scale

Organisers read thousands of submissions, each with different required artifacts per round. Manual review is slow and inconsistent, and nobody has time to check whether the code behind a pitch works.

</td>

<td width="33%" valign="top">

### 🎭 Claims that look like proof

A polished pitch, a dependency in `package.json`, or a narrated demo can look like working software. A tool name in a README does not show that the tool was used.

</td>

</tr>

</table>

## 💡 The solution

**ReAmplify** decides which ideas deserve to exist and checks whether submitted work delivers what it claims. It does not generate more ideas.

- 🧾 **sources every claim** with where it came from, how it was obtained, when, and a content hash

- ❓ **keeps unknown as unknown** and reports a score interval, never a number invented for missing evidence

- 🧪 **checks quotes against the source** so an agent cannot cite text that is not there

- 🎯 **judges each round on its own rules** and never penalises a deliverable the round did not ask for

- 🔬 **tests implementations** by reading code, driving the live app and checking technology use against evidence levels

- 🧑‍⚖️ **recommends, and a named person decides**, with an audit trail, appeals and overrides

> **A recommendation is never a decision.** Nothing is final until a named person records a reason.

---

## 🔀 Two modes

| | Mode | Who it is for | What it does |
|:-:|---|---|---|
| 💡 | **Innovator** | Hackathon participants, founders, researchers, students, internal innovation teams | Collects problems from your files and permitted sources, researches them with four agents, stress-tests them and returns a sourced dossier with a ruling. |
| ⚖️ | **Evaluator** | Hackathon organisers, incubators, accelerators, universities, corporate innovation teams | Configures competition rounds, reads only the artifacts each round allows, verifies code, deployments and demos, and returns a recommendation for a human reviewer. |

Both modes use the same engine, the same evidence rules and the same audit trail. Switch with the tabs in the header. The **Live Evaluation Lab** is a page inside Evaluator mode: it runs the Evaluator engine on the public entries to the AWS Amplify Your Ideas hackathon and publishes a Top 100 (see [section 13](#13--live-evaluation-lab)).

<div align="center">

<img src="assets/screenshots/landing-390.png" alt="Landing page at 390 pixels wide" width="170" />
<img src="assets/screenshots/innovator-390.png" alt="Innovator page at 390 pixels wide" width="170" />
<img src="assets/screenshots/evaluator-390.png" alt="Evaluator page at 390 pixels wide" width="170" />
<img src="assets/screenshots/library-390.png" alt="Shared library page at 390 pixels wide" width="170" />
<img src="assets/screenshots/lab-390.png" alt="The Lab Submissions tab at 390 pixels wide" width="170" />

<sub>Production pages at 390 px, captured 31 Dec 2026.</sub>

<img src="assets/screenshots/innovator-1440.png" alt="The Innovator page at 1440 pixels wide" width="100%" />

<img src="assets/screenshots/library-1440.png" alt="The shared library page at 1440 pixels wide" width="100%" />

</div>

---

## 🔥 What ReAmplify does

### Evidence rules (shared by both modes)

<sub>`packages/core`</sub>

| Rule | What the code does |
|---|---|
| **Unknown is a value** | A criterion with no evidence has status `unknown`. It has no score field, and an invented score fails validation. |
| **Interval, not a number** | Results carry a lower bound (unknown counted as 0) and an upper bound (unknown counted as full marks). *Rejected* needs even the upper bound to fall below the reject threshold. *Qualified* needs the lower bound to reach the qualify threshold. |
| **Hypotheses are not evidence** | Simulated interviews and model reasoning are typed `hypothesis`. A score that cites only hypotheses is discarded and shown as unknown. |
| **Independent evidence** | A criterion can require evidence from outside the submission. A participant's own documents cannot establish it. |
| **Verbatim quotes only** | An agent finding counts as evidence only if its quote appears exactly in the cited source. Everything else is dropped and listed. |
| **Versioned rubrics** | A published rubric version is immutable. Every result stores the rubric version and its hash. |
| **Stage-aware** | Round configuration decides which artifacts are required, allowed or ignored. A missing optional artifact has no effect. A missing required artifact is flagged for a person, never scored down. |

### Innovator Mode

#### 1 · Acquire

<sub>`packages/ingest`</sub>

Bring problems in from your own files, or from sources that allow it.

| Source | How it arrives |
|---|---|
| Your ideas and interview records | Typed or pasted. Ideas are stored as hypotheses. |
| Smart India Hackathon, Y Combinator requests, corporate challenges | Files you download and import. Column mapping is confirmed by you, never guessed. |
| BigIdeasDB, PainOnSocial | Exports you download from your own account. The terms of use are recorded per source, and `unknown` until you fill them in. |
| GitHub issues, research publications | Official, permitted APIs. |
| Public web pages | Fetched with a rate limit. Refuses private addresses, obeys `robots.txt`, runs no JavaScript. |

Formats: CSV, JSON and NDJSON, Markdown, plain text and saved HTML. Every skipped row is listed with its reason. Text that reads like instructions to an AI is kept as data and flagged.

#### 2 · Normalize

<sub>`packages/ingest/src/normalize.ts`, `packages/ingest/src/dedupe.ts`</sub>

- Builds one record per problem with provenance: source, access method, retrieval time, content hash, terms of use.

- Separates documented observations from hypotheses.

- Groups near-duplicate statements without deleting any record. Matching is by word overlap, so the same problem in different words is not grouped.

#### 3 · Investigate

<sub>`packages/agents/src/roles.ts`</sub>

Four agents read your imported records, pages you supply and search results, and cite exact quotes. Web search (Tavily) is off by default and runs only when you tick it, because it sends the problem text to the search provider. The public pages it returns are read with `robots.txt` respected and no JavaScript run.

| Agent | Looks for |
|---|---|
| **Research** | Supporting and contradicting evidence, root causes, workarounds |
| **Market** | Market need, competing products, gaps in coverage |
| **Technical** | Feasibility, dependencies, implementation constraints |
| **Skeptic** | Contradictions, unsupported assumptions, evidence that disqualifies the problem |

#### 4 · Stress-test

<sub>`packages/agents/src/assess.ts`</sub>

The skeptic's findings count against the problem. Scores are proposed per criterion from cited evidence, and anything without valid documented evidence becomes unknown. Prompt injection inside any source is reported to the reader and never changes the result.

#### 5 · Decide

<sub>`packages/core/src/evaluate.ts`</sub>

The rubric engine, not a model, computes the verdict. The dossier shows:

- the ruling: **Qualified**, **Rejected** or **Requires further investigation**

- the score interval with the qualify and reject thresholds marked

- a criteria table with the basis for each score and what is missing for each unknown

- the evidence ledger with quotes linked to their sources

- "what would change this ruling": the evidence that would settle each unknown, and the contradicting evidence that would overturn a qualified result

You can edit the rubric: criteria, weights, thresholds, mandatory rejection rules. Each change creates a new immutable version.

<div align="center">

<img src="assets/screenshots/sample-1440.png" alt="The recorded sample review: a score range of 69 to 84, the ruling Requires further investigation and the evidence coverage figures" width="100%" />

<img src="assets/screenshots/sample-390.png" alt="The same sample review on a 390 pixel wide screen" width="260" />

</div>

The sample is one recorded run on a team-written problem statement, labelled as a recording on the page.

### Evaluator Mode

#### 6 · Competitions and rounds

<sub>`apps/server/src/app.ts`</sub>

Each round is configured independently: stage, required and allowed artifacts, scoring criteria and weights, mandatory technologies and their minimum level, and whether a demo video may stand in for a deployment.

| Stage | What is evaluated |
|---|---|
| **Problem only** | Authenticity, severity, market need, competition fit, supporting evidence |
| **Solution proposal** | Problem quality, proposed solution, technical feasibility, differentiation, requested architecture |
| **Prototype submission** | Problem quality, solution, source code, live deployment where required, demo evidence, functional tests, required technology use |
| **Final evaluation** | End-to-end capabilities, implementation quality, specified performance, security and scalability evidence |

The stage defaults are starting points. The organiser decides what each round requires.

#### 7 · Submission analysis

<sub>`apps/server/src/evaluate.ts`</sub>

- Reads only artifacts the round requires or allows. Anything else is listed as "not read".

- Treats a participant's documents as self-reported evidence and looks for independent evidence elsewhere.

- Checks each claim in the write-up against the repository and quotes the files that support or contradict it.

- Does not judge a submission on pitch quality alone.

#### 8 · Technical verification

<sub>`packages/verify`, `packages/probes/src/site/`</sub>

| Check | What it does |
|---|---|
| **Repository analysis** | Reads the code without running it. Maps claimed features to files, finds placeholders, mocks and stubs outside tests, lists dependencies. Symlinks are skipped and read limits apply. |
| **Live application testing** | A headless Chromium on an AWS Fargate worker opens the deployed link and records facts: whether it loads, shows content, throws errors, fits a phone screen, passes an automated accessibility check and has working links. It also records which backend hosts the page calls, never their queries, bodies or headers. A link counts as dead only after two failed checks at least an hour apart. |
| **AI testers** | Optional. A light and a stronger model each try a task on the live page and report what they could and could not do. Only against addresses the organiser authorises, and only non-destructive actions. |

Submitted code is read, never run. Static reading alone reports "partly verified" at most, because matching code does not prove it works.

#### 9 · Sponsor technology verification

<sub>`packages/core/src/sponsor.ts`, `packages/verify/src/tech.ts`</sub>

| Level | Name | Evidence that supports it |
|:-:|---|---|
| 0 | Absent | None found |
| 1 | Declared | The participant says they use it, or a dependency is listed |
| 2 | Integrated | Non-test code references the technology and calls it |
| 3 | Operationally demonstrated | Authorised runtime records or an observed run show it working |
| 4 | Material contribution | A reviewed judgement, on top of level 3, that the solution depends on it |

The organiser sets the minimum level and whether it affects eligibility, scoring or both. A declaration is never treated as use. ReAmplify measures levels 0 to 2 from the code today. A check that cannot finish is marked unverified with a retry note and is never held against the participant. Detection rules for more technologies are added in code.

#### 10 · Demo video verification

<sub>`packages/probes/src/video/`</sub>

The video engine checks the write-up's claims against what a recording shows. It reads captions or a transcript, samples frames, and asks a vision model which claims each stretch of video shows, with timestamps. Each claim is marked **Demonstrated**, **Partial**, **Claimed only**, **Contradicted** or **Inconclusive**. Narration alone is not proof of function, and a transcript cannot establish what was visible.

In the Live Lab the demo video row is paused for every entry. YouTube refuses downloads from AWS addresses, so linked videos cannot be fetched in the cloud yet, and the row counts for nobody until they can.

| Evidence | Supports | Limit |
|---|---|---|
| Written or spoken claims | Intended functionality | Does not prove execution |
| Screenshots or walkthrough | Visible behaviour | May be edited, staged or backed by static data |
| Input-to-output sequence with source code | Stronger implementation evidence | Not an independent test |
| Evaluator-controlled functional test | Observed behaviour under controlled inputs | Needs a testable application |

#### 11 · Decision and review

<sub>`packages/core/src/decision.ts`</sub>

Three decision layers feed one recommendation: eligibility and compliance, problem and solution quality, implementation verification.

| Recommendation | Meaning |
|---|---|
| **Advance** | Evidence supports it. A person still decides. |
| **Hold for review** | A required artifact is missing, evidence is ambiguous, or a check could not finish. Never an automatic rejection. |
| **Recommend decline** | The rubric rejects it, or a sponsor check found positive evidence of non-compliance. A person confirms before any consequence. |

There is no automatic final rejection. A person records a name, a decision and a reason. Overrides are marked, appeals need stated grounds, and every record keeps the rubric hash it was judged under.

<div align="center">

<img src="assets/screenshots/evaluator-1440.png" alt="The Evaluator page on production" width="100%" />

</div>

#### 12 · Operator controls

<sub>`apps/web/src/pages/Operator.tsx`, `apps/web/src/pages/OperatorLab.tsx`</sub>

The Operator page is at `#/operator`. It is not in the menu. Its Live Lab panel asks for the lab token and then offers three actions: fetch new entries, review new and changed entries (with a Stop button), and forget the token. The server checks the token on every call. It has no screenshot here because it is for the people who run an instance.

#### 13 · Live Evaluation Lab

<sub>`apps/server/src/lab/`, `packages/ingest/src/sources/buildercenter.ts`, `apps/web/src/ui-pages/lab.html`, `docs/LIVE_LAB.md`</sub>

The Lab runs the Evaluator engine on the public entries to the AWS Amplify Your Ideas hackathon. Every result is labelled as an independent ReAmplify evaluation made by AI from public material. It is not an AWS ranking and not a prediction of the official results. A person makes every decision. Engagement figures (likes, comments, views) are never read, stored or shown.

On 31 Dec 2026 the production ranking endpoint (`GET /api/lab/ranking`) reported 312 ranked entries, 38 thin entries and 0 not yet scored. The page shows the top 100. These figures change as entries arrive and are re-run.

Each entry gets one whole-number score from eight weighted rows. Weights are relative. The score is the points earned divided by the weight of the rows examined, times 100, rounded.

| Row | Weight | How it is judged |
|---|:-:|---|
| Problem severity and reach | 15 | A model quotes the write-up. Quotes not found word for word are dropped. |
| Independent confirmation of the problem | 10 | Independent web search. Pages from the entry's own hosts are excluded. |
| Solution fit | 10 | Model-judged from verified passages. |
| Working deployment | 15 | Browser probe: loads, content, errors, phone layout, accessibility, links. |
| Code quality and AWS use | 15 | The repository is read, never run. Claims in the write-up are checked against the code. |
| Technical depth and originality | 10 | Model-judged from the repository. |
| Presentation of the build | 15 | Model-judged from the write-up only. |
| Demo video | 10 | Paused for every entry, so it counts for nobody. |

A row ends as one of three outcomes:

| Outcome | When | Effect |
|---|---|---|
| **Scored** | Verified evidence exists | 0 to 10 points |
| **Floor** | The check shows nothing on the team's side: the repository is private or missing, or the deployed link failed two checks at least one hour apart | 2 of 10 points |
| **Dropped** | The failure is ours (blocked download, model failure, search did not run), the item is optional and was not given, or the row is paused | Left out of points and weight |

An entry is ranked only when the rows examined cover at least 70% of the weight that applies. Below that it is shown as Thin and waits for a re-run. Ties go to the entry with more rows examined, then to the earlier publication. The weights, the floor of 2 and the 70% rule are ReAmplify assumptions, and the page says so.

<div align="center">

<img src="assets/screenshots/lab-1440.png" alt="The Live Evaluation Lab, Submissions tab, listing entries with their ReAmplify score" width="100%" />

<img src="assets/screenshots/lab-top100-390.png" alt="The Lab Top 100 tab on a 390 pixel wide screen" width="260" />

</div>

**Keeping the ranking complete.** A review can be cut short by our own limits: search credits run out, Bedrock throttles, GitHub refuses a download. None of that says anything about the team, so none of it may lower a ranking.

- A row left out for such a reason is marked for retry, and the entry counts as incomplete.
- A later run that examined less because of our side never replaces a more complete result.
- Bedrock calls wait and retry up to 5 times when throttled. The repository download waits 3, 12 and 30 seconds when GitHub answers 403, 429 or a timeout.
- `TAVILY_API_KEYS` takes several search keys. A key that is out of credits is set aside for 6 hours. A finished search is reused while the write-up is unchanged.
- `GET /api/lab/queue` (lab token) lists entries that are new, changed since their last review, or incomplete. A complete entry is never listed.
- `npm run lab:autopilot` reads that queue, reviews three entries at a time and asks again. A pass with no progress waits 20 minutes. It stops when the queue is empty or after 12 passes.

The shared library files the Lab's problem statements under a "Live Lab" label. They are never used as independent evidence for any entry.

Known limits of the Lab: scores are model-assisted, and one entry moved 20 points between two identical passes, so a gap of a few points is not a reliable order. The only stability run covered 2 entries, so it shows nothing about stability. The demo video is not analysed. The site check does not log in or click. Whether the weights match how AWS judges is unknown.

### Cloud operation

#### 14 · Running and teardown

<sub>`scripts/infra.mjs`, `infra/worker/`</sub>

The web app and its PostgreSQL database are one Amplify Gen 3 app with a preview and a production environment. The live-site check worker is one CloudFormation stack on AWS Fargate. Its tasks bill only while they run: `npm run infra -- start --tasks 0` stops them, `npm run infra -- status` shows what runs, and `npm run infra -- destroy --yes` deletes the stack.

---

## 🏗️ Architecture

### Diagram 1 · Innovator Mode

From a file or an idea to a sourced ruling. The models gather and propose. The rubric engine decides.

```mermaid
flowchart TB
    U([💡 Innovator])
    subgraph Acq["1 · Acquire and normalise"]
        F["Files and ideas<br/>CSV / JSON / MD / TXT / HTML"]
        API["Official APIs<br/>GitHub issues, publications"]
        WEB["Public pages<br/>robots.txt, no private hosts"]
        N["Provenance, hashes,<br/>dedupe, injection flags"]
    end
    subgraph Inv["2 · Investigate and stress-test"]
        C["Corpus search<br/>(imported records)"]
        R["Research"]
        M["Market"]
        T["Technical"]
        S["Skeptic"]
        Q["Quote check<br/>verbatim or dropped"]
    end
    subgraph Dec["3 · Decide"]
        A["Assessor proposes<br/>per-criterion scores"]
        E["Rubric engine<br/>interval + verdict"]
        D["Dossier<br/>ruling, ledger, what would change it"]
    end
    MODEL["Model chain<br/>Amazon Bedrock Nova, fallback"]
    U --> F & API & WEB --> N --> C
    C --> R & M & T & S --> Q --> A --> E --> D --> U
    R & M & T & S & A <--> MODEL
    classDef main fill:#1F3A5F,stroke:#142840,color:#ffffff;
    classDef soft fill:#DCE6F2,stroke:#1F3A5F,stroke-width:2px,color:#1E1B16;
    classDef warn fill:#F6E7C1,stroke:#6B4400,stroke-width:2px,color:#1E1B16;
    class N,Q,A,E,D main;
    class F,API,WEB,C,R,M,T,S soft;
    class MODEL warn;
```

### Diagram 2 · Evaluator Mode

What happens to one submission. Each check produces evidence with a status, and the decision layer turns them into a recommendation for a person.

```mermaid
flowchart TB
    O([⚖️ Organiser])
    SUB["Submission<br/>artifacts + claimed features"]
    RULES{"Round rules<br/>required / allowed / ignored"}
    subgraph Checks["Verification (stage-conditional)"]
        direction TB
        DOC["Document analysis<br/>self-reported evidence"]
        REPO["Static repo analysis<br/>read only"]
        LIVE["Live-site checks<br/>Chromium on Fargate"]
        VID["Demo video analysis<br/>captions, frames"]
        TECH["Sponsor technology<br/>levels 0 to 2 from code"]
    end
    IND[("Independent evidence<br/>organisation's imported sources")]
    subgraph Layers["Decision layers"]
        L1["Eligibility and compliance"]
        L2["Problem and solution quality"]
        L3["Implementation verification"]
    end
    REC["Recommendation<br/>advance / hold / decline"]
    HUM["Human decision<br/>named person, reason, appeals"]
    AUD[("Decision records<br/>rubric hash, evidence, overrides")]
    O --> SUB --> RULES
    RULES --> DOC & REPO & LIVE & VID
    REPO & VID & DOC --> TECH
    IND --> DOC
    DOC --> L2
    TECH --> L1
    REPO & LIVE & VID --> L3
    L1 & L2 & L3 --> REC --> HUM --> AUD
    classDef main fill:#1F3A5F,stroke:#142840,color:#ffffff;
    classDef soft fill:#DCE6F2,stroke:#1F3A5F,stroke-width:2px,color:#1E1B16;
    classDef warn fill:#F6E7C1,stroke:#6B4400,stroke-width:2px,color:#1E1B16;
    class RULES,REC,HUM main;
    class DOC,REPO,LIVE,VID,TECH,L1,L2,L3,SUB soft;
    class IND,AUD warn;
```

### Diagram 3 · Complete system on AWS

Both modes and the Live Lab on one Amplify app, with one worker stack for live-site checks.

```mermaid
flowchart LR
    BU([💡 Innovator])
    EV([⚖ Organiser])
    OP([🛠 Operator])
    subgraph Amp["AWS Amplify Gen 3"]
        direction TB
        HOST["Hosting<br/>React web app"]
        API["Hono server<br/>workspace code scopes every query"]
        DATA[("PostgreSQL<br/>rubrics, evidence, decisions,<br/>Lab reviews, job queue")]
    end
    subgraph Core["Shared evidence engine (TypeScript)"]
        direction TB
        ENG["Rubric engine<br/>packages/core"]
        ING["Ingestion<br/>packages/ingest"]
        AG["Agents<br/>packages/agents"]
        VER["Repository reading<br/>packages/verify"]
    end
    subgraph Work["AWS Fargate"]
        direction TB
        SITE["Live-site checks<br/>Chromium, AI testers<br/>packages/probes"]
    end
    BR["Amazon Bedrock<br/>Nova models"]
    TAV["Tavily<br/>web search"]
    EXT["Public sources<br/>Builder Center, GitHub,<br/>Hacker News, Stack Exchange"]
    BU & EV & OP --> HOST --> API --> DATA
    API --> ENG & ING & AG & VER
    AG <--> BR
    AG --> TAV
    ING & VER --> EXT
    SITE <-->|"job API, worker token"| API
    classDef main fill:#1F3A5F,stroke:#142840,color:#ffffff;
    classDef soft fill:#DCE6F2,stroke:#1F3A5F,stroke-width:2px,color:#1E1B16;
    classDef cloud fill:#FFF3E0,stroke:#FF9900,stroke-width:2px,color:#232F3E;
    class ENG,ING,AG,VER main;
    class BU,EV,OP,EXT,TAV soft;
    class HOST,API,DATA,SITE,BR cloud;
```

### How the parts talk to each other

| Link | Mechanism |
|---|---|
| Browser ↔ API | JSON over HTTPS. There is no sign-in. Every request carries a random workspace code that the server checks, and the server scopes every query by it. Local mode uses loopback only and rejects unknown `Host` and `Origin` headers. |
| API ↔ storage | A storage port with an adapter per backend: in-memory for tests, JSON files for local mode, PostgreSQL for the deployed app. Every call takes the workspace id. |
| Engine ↔ models | A model port with a fallback chain and a per-run call budget. Provider order is set by environment variable. |
| Prompts ↔ untrusted text | Imported text, fetched pages, submitted documents and repository files are fenced as data with a random marker generated per call. They never appear in the instruction part of a prompt. |
| Verification ↔ submitted code | The repository is downloaded as an archive and read as text. Nothing in it runs. |
| Server ↔ check worker | The worker has no AWS role. It claims site-check jobs from the server's job API with a token, runs Chromium against the deployed link, and posts the facts back. |

---

## 🧰 Tech stack

| Area | Technology |
|---|---|
| **Language** | TypeScript (strict) everywhere, npm workspaces |
| **Web app** | React 19, Vite, plain CSS with design tokens from `DESIGN.md`. No UI framework. |
| **API** | Hono, Zod request validation, storage port with org scoping |
| **Engine** | Pure TypeScript package with no AWS or model imports, so it runs and tests on a laptop |
| **Cloud** | AWS Amplify Gen 3 (hosting, server, PostgreSQL), AWS Fargate tasks for live-site checks, Amazon Bedrock, Amazon S3 and AWS CodeBuild for the worker image |
| **Verification** | Static repository analysis in Node, Playwright in Chromium on Fargate for live-site checks |
| **Tests** | Vitest, Playwright in real Chromium, live smoke scripts against Bedrock |

### AI used

| Model / service | What it does |
|---|---|
| **Amazon Nova (2 Lite, Pro, Lite)** via **Amazon Bedrock** | Research, market, technical and skeptic agents, the assessor, repository claim checks, the Live Lab rows, and the video engine's frame analysis. |
| **Tavily** | Web search that finds public pages for the agents to read. Several keys can be used in turn, and a key out of credits is set aside. Keyless mode works without an account. |
| **Anthropic Claude** via Bedrock (optional) | Additional fallback once the AWS account has submitted Anthropic's use-case form. |
| **OpenAI-compatible server** (optional) | A local or free model in the fallback chain, set with `REAMPLIFY_OPENAI_BASE_URL`. |

---

## 🔭 Future scope

| Component | Today | Planned | Why |
|---|---|---|---|
| Duplicate detection | Word-overlap grouping | Embedding-based grouping behind the same interface | Group the same problem written in different words |
| Thresholds | Starting values you set | Calibrated against hand-labelled problems and submissions | Replace placeholders with measured values |
| Sponsor technologies | Built-in rules plus organiser-defined rules | A shared library of detection rules per sponsor | Less setup per competition |
| Source adapters | Generic importer with column mapping | One profile per source, written from a real export | Fewer mapping steps |
| Live-site checks | Loading, content, errors, phone layout, accessibility, links and backend hosts | Signed-in journeys and performance checks | Test what a user actually does |
| Demo video | Engine built, Lab row paused | A download route for linked videos | YouTube refuses AWS addresses |
| Sponsor technology levels | Levels 0 to 2 from the code | Levels 3 and 4 from runtime evidence | Show use, not presence |
| Submitted code | Read, never run | Run the team's own tests in isolated, resource-limited containers | Check that the code works |

### Other planned work

- A public verification page for a dossier, so a participant can check a result against its evidence

- A published validation report comparing results with independent human reviewers

- Evaluation of larger batches with per-round progress and cost estimates

- Shortlisting rules per round, and claims checked across the pitch, documentation, repository and demo together

- A review-queue view and an audit-log view

- Scheduled library collection, and a keep-alive for the hosted backend

- A 30-entry stability run of the Live Lab scores

---

## 🛡️ Security notes

| | |
|---|---|
| 🧱 **Untrusted by default** | Uploaded artifacts, fetched pages and repository files are data. They are never treated as instructions to a model, and instruction-like text is shown to the reviewer. |
| 🔒 **Read, never run** | Submitted code is downloaded as an archive and read as text. Nothing in it is executed. The live-site check runs on a separate Fargate worker with no AWS role, which reaches only the app's job API with a token. |
| ✋ **Human decisions** | The system recommends. Declines, holds and advances become final only when a named person records them. |
| 🧪 **Authorised, non-destructive testing** | Live tests run only against addresses the organiser authorises, with controlled inputs. Only test systems you own or have written permission to test. |
| 🔑 **Secrets stay out of git** | `.env`, `.secrets/`, AWS credentials and imported data (`data/imports/`) are git-ignored. Treat any secret that was committed as compromised and rotate it. |
| 📜 **Third-party data** | Each import records the source's terms of use, `unknown` until you fill it in. Check a source's terms before processing its data with AI or showing it publicly. |
| 🌐 **Web search is opt-in** | Searching sends the problem text to the search provider (Tavily). In Innovator Mode it is off unless you tick it. In the Live Lab it runs for every entry on the entry's public write-up. The search key lives in `.env`, which is git-ignored, and never appears in logs or errors. |
| 🍪 **Cookies and your data** | The site sets no cookies and shows no cookie banner. It keeps a random workspace code and your last rubric in your browser's local storage, and the privacy policy says so. You can download all your data and delete it. Text sent to web search has recognisable personal data and secrets removed first, which is pattern matching and not a guarantee. The legal pages are drafts until a lawyer reviews them. |
| 📚 **Shared library** | Public posts collected from Hacker News, Stack Exchange and GitHub keep a short excerpt and a link, never an author. Research filed after an investigation holds public evidence only, under a neutral sentence that is screened for personal data, and never a person's own text. Filing is on by default and can be turned off. Matching a new problem to old research is by shared words and can pair different problems, so the app shows the match and asks first. |
| ⚠️ **Known limitations** | Automated judgments cannot establish market demand, originality or full correctness with certainty. Static reading shows that matching code exists, not that it runs. Evaluation reliability must be validated before production use. Pages found by web search are often vendor content: a verified quote proves what the page says, not that it is true. Commercial demand is unvalidated, and the workload savings of any competition size are not measured. |

---

## 👥 Meet the Developers

<div align="center">

### The team behind ReAmplify

**ZeCode Labs**

</div>

<table align="center">

<tr>

<td align="center" width="33%">

<h3>Utkarsh Singh</h3>


</td>

<td align="center" width="33%">

<h3>Jay Singh</h3>


</td>

<td align="center" width="33%">

<h3>Akash Tiwari</h3>


</td>

</tr>

</table>

---

## 🛠️ For developers

<details>

<summary><b>Repository layout</b></summary>

| Path | Contents |
|---|---|
| `packages/core` | Evidence model, rubric engine, stage rules, sponsor levels, decision records. No I/O. |
| `packages/ingest` | Importers, provenance, dedupe, corpus search, safe public fetch |
| `packages/agents` | Model port and providers, prompt fencing, structured output, quote check, roles, assessor, investigation |
| `packages/verify` | Static repository analysis, technology detection, claim checking, safe clone |
| `apps/server` | Hono API, storage port, evaluator pipeline |
| `apps/web` | React web app |
| `packages/probes` | Live-site checks, AI testers, the video engine, the job queue and the worker |
| `infra/worker/` | Dockerfile and start script of the live-site check worker |
| `scripts/` | Typecheck, smoke tests, browser check, worker infrastructure (`infra.mjs`), the Lab autopilot |
| `docs/` | `PROJECT_CONTEXT.json` (the proposal), `PLAN.md`, `PENDING.md`, `README_CLAIMS.md` |
| `DESIGN.md` | Design tokens and rationale |
| `AGENTS.md` | Rules for anyone, human or agent, changing the code |

</details>

<details>

<summary><b>Prerequisites</b></summary>

- Node.js 22+ and npm

- An AWS account with Amazon Bedrock access in `us-east-1` for the AI features

- For deployment: the AWS CLI with Amplify support, and Docker or Finch for local backend development

- For the browser check: `npx playwright install chromium`

</details>

<details>

<summary><b>Configuration</b></summary>

### Environment variables

```env
PORT=8787                                   # Local server port
REAMPLIFY_DATA_DIR=data/store               # Where local mode keeps JSON data
AWS_REGION=us-east-1                        # Bedrock region
REAMPLIFY_BEDROCK_MODELS=us.amazon.nova-2-lite-v1:0,us.amazon.nova-pro-v1:0,us.amazon.nova-lite-v1:0
REAMPLIFY_OPENAI_BASE_URL=                  # Optional: OpenAI-compatible server added to the fallback chain
REAMPLIFY_OPENAI_MODEL=default
REAMPLIFY_OPENAI_API_KEY=
REAMPLIFY_DISABLE_MODEL=0                   # 1 starts the server with no model (browse and import only)
TAVILY_API_KEY=                             # Optional: web search through Tavily. Without it, Tavily keyless mode is used
REAMPLIFY_DISABLE_SEARCH=0                  # 1 turns web search off
```

| Variable | Meaning |
|---|---|
| `REAMPLIFY_BEDROCK_MODELS` | Comma-separated Bedrock model or inference-profile ids, tried in order |
| `REAMPLIFY_OPENAI_BASE_URL` | Adds a free or local model after the Bedrock models |
| `REAMPLIFY_DISABLE_MODEL` | Turns the AI features off so only importing and browsing work |
| `TAVILY_API_KEY` | Key for Tavily web search. Get a free one at app.tavily.com. Keep it in `.env`, never in code or chat |
| `REAMPLIFY_DISABLE_SEARCH` | Turns web search off |

</details>

<details>

<summary><b>Deploy and tear down</b></summary>

```bash
aws amplifygen3 deploy -e preview      # the app and its PostgreSQL backend; -e production for the live site
npm run infra -- status                 # the live-site check worker stack and its tasks
npm run infra -- start --tasks 0        # stop every worker task
npm run infra -- destroy --yes          # delete the worker stack
```

Set `AWS_AMPLIFY_TELEMETRY=0` to turn off the Amplify CLI's anonymous usage data.

</details>

<details>

<summary><b>Troubleshooting</b></summary>

| Problem | Fix |
|---|---|
| "No model is configured" | Set AWS credentials with Bedrock access, or start with `REAMPLIFY_DISABLE_MODEL=1` to browse only. |
| A Claude model fails with "use case details have not been submitted" | Submit Anthropic's use-case form for the AWS account. The Nova models need no form. |
| The page cannot reach the server | Run `npm start`. In Vite dev mode, the server must also be running on port 8787. |
| "Host not allowed" | Local mode accepts only `localhost`, `127.0.0.1` and `[::1]`. |
| An import asks for a field mapping | No column looked like problem text. Choose the fields yourself. Nothing is guessed. |
| A public page is refused | The address is not public, `robots.txt` disallows it, or the page is not HTML or text. |
| Technical and market criteria stay unknown | Add sources: import related records, supply pages, or configure a web search provider. |
| `npm run e2e:browser` fails to start | Run `npx playwright install chromium`, then start the server and try again. |

</details>

---

<div align="center">

<sub>MIT License · Built by ZeCode Labs</sub>

</div>
