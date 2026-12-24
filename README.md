<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/reamplify-logo-with-name-on-dark.svg">
  <img src="assets/brand/reamplify-logo-with-name.svg" alt="ReAmplify" width="240">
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

<img src="https://img.shields.io/badge/AWS%20Amplify-hosting%20%C2%B7%20auth%20%C2%B7%20data-FF9900?style=flat-square" alt="AWS Amplify" />

<img src="https://img.shields.io/badge/Amazon%20Bedrock-Nova-232F3E?style=flat-square" alt="Amazon Bedrock" />

<img src="https://img.shields.io/badge/Playwright-browser%20checks-2EAD33?style=flat-square" alt="Playwright" />

</p>

[**Run it**](#-run-it) · [**Two modes**](#-two-modes) · [**Features**](#-what-reamplify-does) · [**Architecture**](#-architecture) · [**Tech stack**](#-tech-stack) · [**Future scope**](#-future-scope) · [**Team**](#-meet-the-developers) · [**For developers**](#-for-developers)

<br />

<img src="assets/screenshots/innovator-dossier.png" alt="A ReAmplify dossier: a ruling, a score interval with hatched unknown, a criteria table and the evidence ledger" width="100%" />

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
| `npm run e2e:browser` | Drives the whole UI in real Chromium against a running server. Makes real Bedrock calls. |
| `npm run deploy` | In development. Deploys the app and its backend to your AWS account through Amplify. |
| `npm run aws:status` | In development. Lists every AWS resource the project created and what it costs to keep. |
| `npm run aws:destroy` | In development. Shows what will be deleted, asks you to type a confirmation, then removes every tagged resource. |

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

Both modes use the same engine, the same evidence rules and the same audit trail. Switch with the tabs in the header.

---

## 🗺️ Project status

<!-- status:start (generated by `npm run readme:status` from docs/README_CLAIMS.md, do not edit by hand) -->

**52 of 82 tracked capabilities are available today.** Everything else is in development and listed below, so nothing in this README is presented as working when it is not. The full evidence is in [`docs/README_CLAIMS.md`](docs/README_CLAIMS.md).

| Capability | Status |
|---|---|
| BigIdeasDB and PainOnSocial exports import, with terms recorded per source | 🟡 Partly available |
| Smart India Hackathon and Y Combinator problem files import | 🟡 Partly available |
| GitHub issues and research publications through official APIs | 🟡 Partly available |
| The user can edit a rubric (criteria, weights, thresholds, rules) and each change makes a new version | 🟡 Partly available |
| Shortlisting rules per round | 🚧 In development |
| Claims are correlated across pitch, documentation, repository and demo | 🟡 Partly available |
| Live application testing in an isolated browser worker | 🚧 In development |
| Runtime verification from redacted logs and service metadata | 🚧 In development |
| Quality checks: performance, accessibility, security, regression | 🚧 In development |
| Untrusted code runs in isolated, resource-limited containers | 🚧 In development |
| Sponsor technology levels 3 and 4 from runtime evidence | 🚧 In development |
| Organisers can add their own technologies with detection rules | 🟡 Partly available |
| A service outage during a check is retried and sent for review | 🟡 Partly available |
| Demo video verification (captions, frames, OCR, interaction sequences, correlation, timestamped findings, fallbacks) | 🚧 In development |
| A human review queue | 🟡 Partly available |
| An audit log of evidence, rubric hash and overrides | 🟡 Partly available |
| `npm run deploy` deploys to AWS through Amplify | 🚧 In development |
| `npm run aws:status` and `npm run aws:destroy` | 🚧 In development |
| All AWS resources are tagged, none retained, nothing bills while idle | 🚧 In development |
| Anthropic Claude models as an optional fallback | 🟡 Partly available |
| OpenAI-compatible server in the fallback chain | 🟡 Partly available |
| `npm run dev -w @reamplify/web` | 🟡 Partly available |
| Team: Utkarsh Singh, Jay Singh, Akash Tiwari, each with GitHub, LinkedIn and Portfolio links | 🟡 Partly available |
| A published validation report and a public verification page | 🚧 In development |
| The wordmark and landing headline use the Sogea font | 🚧 In development |
| Daily limits on model-backed actions (per workspace and overall) protect a public demo from a large bill | 🟡 Partly available |
| Groq is the first model, rotated over several keys, with Bedrock as the fallback when `GROQ_API_KEYS` is set | 🟡 Partly available |
| Collection runs on a schedule | 🚧 In development |
| The hosted app stays awake through the judging period | 🚧 In development |
| A slow run answers 202 with a job to poll instead of being cut off, and errors say what failed and whether to retry | 🟡 Partly available |

<!-- status:end -->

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

<img src="assets/screenshots/dossier-mobile-390px.png" alt="The same dossier on a 390 pixel wide screen" width="260" />

</div>

### Evaluator Mode

#### 6 · Competitions and rounds

<sub>`apps/server/src/app.ts`</sub>

Each round is configured independently: stage, required and allowed artifacts, scoring criteria and weights, mandatory technologies and their minimum level, whether a demo video may stand in for a deployment, and shortlisting rules.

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

- Correlates claims across the pitch, the documentation, the repository and the demo.

- Does not judge a submission on pitch quality alone.

#### 8 · Technical verification

<sub>`packages/verify`</sub>

| Check | What it does |
|---|---|
| **Repository analysis** | Reads the code without running it. Maps claimed features to files, finds placeholders, mocks and stubs outside tests, lists dependencies. Symlinks are skipped and read limits apply. |
| **Live application testing** | Checks the deployment is up, runs permitted user journeys in a browser, tests documented APIs with controlled inputs. Only against addresses the organiser authorises, and only non-destructive actions. |
| **Runtime verification** | Reads redacted logs, test results and authorised service metadata to confirm that required operations actually ran. |
| **Quality checks** | Performance, accessibility, security and regression checks, only where the round requires them and inside the approved scope. |

Untrusted code runs only in isolated, resource-limited containers with restricted network access and no production credentials. Static reading alone reports "partly verified" at most, because matching code does not prove it works.

#### 9 · Sponsor technology verification

<sub>`packages/core/src/sponsor.ts`, `packages/verify/src/tech.ts`</sub>

| Level | Name | Evidence that supports it |
|:-:|---|---|
| 0 | Absent | None found |
| 1 | Declared | The participant says they use it, or a dependency is listed |
| 2 | Integrated | Non-test code references the technology and calls it |
| 3 | Operationally demonstrated | Authorised runtime records or an observed run show it working |
| 4 | Material contribution | A reviewed judgement, on top of level 3, that the solution depends on it |

The organiser sets the minimum level and whether it affects eligibility, scoring or both. A declaration is never treated as use. A service outage during a check is retried and sent for review, not held against the participant. Organisers can add their own technologies with detection rules.

#### 10 · Demo video verification

<sub>`packages/verify`</sub>

When a round accepts video, ReAmplify checks what the recording can and cannot show.

| Channel | What it extracts |
|---|---|
| **Audio and captions** | Spoken claims from authorised captions, supplied transcripts or speech recognition. Narration alone is not proof of function. |
| **Frames and OCR** | Visible interfaces, text and data. Tells slides and screenshots apart from a working application. |
| **Interaction sequences** | Inputs, actions and outputs over time, compared with the proposal and the required features. |
| **Cross-artifact correlation** | The recording against the source code, documentation and deployment evidence. Reports contradictions and missing evidence. |

Findings are linked to timestamps and marked **Demonstrated**, **Partially demonstrated**, **Not demonstrated** or **Inconclusive**. Links that cannot be read fall back to a direct upload or a supplied transcript. A transcript cannot establish what was visible.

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

<img src="assets/screenshots/evaluator-recommendation.png" alt="An evaluation: a recommendation marked not final, a decision form, artifacts and the quality dossier" width="100%" />

</div>

### Cloud operation

#### 12 · One-command teardown

<sub>`scripts/`, `infra/` (in development)</sub>

In development. Every AWS resource is tagged with the project, none is set to retain on delete, and nothing bills while idle. `npm run aws:status` lists what exists. `npm run aws:destroy` previews the deletion, asks for a typed confirmation and removes only resources carrying the project tag.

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
        LIVE["Live app tests<br/>isolated browser worker"]
        RUN["Runtime evidence<br/>logs, metadata"]
        VID["Demo video analysis<br/>captions, frames, OCR"]
        TECH["Sponsor technology<br/>levels 0 to 4"]
    end
    IND[("Independent evidence<br/>organisation's imported sources")]
    subgraph Layers["Decision layers"]
        L1["Eligibility and compliance"]
        L2["Problem and solution quality"]
        L3["Implementation verification"]
    end
    REC["Recommendation<br/>advance / hold / decline"]
    HUM["Human review queue<br/>named decision, reason, appeals"]
    AUD[("Audit log<br/>rubric hash, evidence, overrides")]
    O --> SUB --> RULES
    RULES --> DOC & REPO & LIVE & RUN & VID
    REPO & RUN & VID & DOC --> TECH
    IND --> DOC
    DOC --> L2
    TECH --> L1
    REPO & LIVE & RUN & VID --> L3
    L1 & L2 & L3 --> REC --> HUM --> AUD
    classDef main fill:#1F3A5F,stroke:#142840,color:#ffffff;
    classDef soft fill:#DCE6F2,stroke:#1F3A5F,stroke-width:2px,color:#1E1B16;
    classDef warn fill:#F6E7C1,stroke:#6B4400,stroke-width:2px,color:#1E1B16;
    class RULES,REC,HUM main;
    class DOC,REPO,LIVE,RUN,VID,TECH,L1,L2,L3,SUB soft;
    class IND,AUD warn;
```

### Diagram 3 · Complete system on AWS

Both modes on one deployment. Everything inside the project tag can be removed with one command.

```mermaid
flowchart LR
    BU([💡 Innovator])
    EV([⚖️ Organiser])
    subgraph Amp["AWS Amplify"]
        direction TB
        HOST["Hosting<br/>React web app"]
        AUTH["Workspace code<br/>scopes every query"]
        DATA[("PostgreSQL<br/>row-level security<br/>rubrics, evidence, decisions")]
    end
    subgraph Core["Shared evidence engine (TypeScript)"]
        direction TB
        ENG["Rubric engine<br/>packages/core"]
        ING["Ingestion<br/>packages/ingest"]
        AG["Agents<br/>packages/agents"]
        VER["Verification<br/>packages/verify"]
    end
    subgraph Work["Asynchronous workers"]
        direction TB
        FN["Functions<br/>research workflows"]
        SBX["Isolated containers<br/>untrusted code, browser tests,<br/>video frames, OCR"]
    end
    S3[("Artifact storage<br/>private, encrypted")]
    BR["Amazon Bedrock<br/>Nova models"]
    EXT["Public sources<br/>GitHub, publications,<br/>pages (robots.txt)"]
    DEL["Teardown<br/>aws:destroy removes<br/>every tagged resource"]
    BU & EV --> HOST --> AUTH --> DATA
    HOST --> FN
    FN --> ENG & ING & AG
    FN --> SBX --> VER
    AG <--> BR
    ING --> EXT
    FN & SBX <--> S3
    FN & SBX --> DATA
    DEL -.-> Amp & Work & S3
    classDef main fill:#1F3A5F,stroke:#142840,color:#ffffff;
    classDef soft fill:#DCE6F2,stroke:#1F3A5F,stroke-width:2px,color:#1E1B16;
    classDef cloud fill:#FFF3E0,stroke:#FF9900,stroke-width:2px,color:#232F3E;
    class ENG,ING,AG,VER main;
    class BU,EV,EXT,DEL soft;
    class HOST,AUTH,DATA,FN,SBX,S3,BR cloud;
```

### How the parts talk to each other

| Link | Mechanism |
|---|---|
| Browser ↔ API | JSON over HTTPS. There is no sign-in. Every request carries a random workspace code that the server checks, and the server scopes every query by it. Local mode uses loopback only and rejects unknown `Host` and `Origin` headers. |
| API ↔ storage | A storage port with an adapter per backend: in-memory for tests, JSON files for local mode, PostgreSQL for the deployed app. Every call takes the workspace id. |
| Engine ↔ models | A model port with a fallback chain and a per-run call budget. Provider order is set by environment variable. |
| Prompts ↔ untrusted text | Imported text, fetched pages, submitted documents and repository files are fenced as data with a random marker generated per call. They never appear in the instruction part of a prompt. |
| Verification ↔ submitted code | Code is read as text. Anything that must run is started in an isolated, resource-limited container with restricted network access. |

---

## 🧰 Tech stack

| Area | Technology |
|---|---|
| **Language** | TypeScript (strict) everywhere, npm workspaces |
| **Web app** | React 19, Vite, plain CSS with design tokens from `DESIGN.md`. No UI framework. |
| **API** | Hono, Zod request validation, storage port with org scoping |
| **Engine** | Pure TypeScript package with no AWS or model imports, so it runs and tests on a laptop |
| **Cloud** | AWS Amplify (hosting, auth, PostgreSQL data), Lambda functions, ephemeral container tasks, S3, Amazon Bedrock |
| **Verification** | Static analysis in Node, Playwright for browser journeys, isolated containers for untrusted code |
| **Tests** | Vitest, Playwright in real Chromium, live smoke scripts against Bedrock |

### AI used

| Model / service | What it does |
|---|---|
| **Amazon Nova (2 Lite, Pro, Lite)** via **Amazon Bedrock** | Research, market, technical and skeptic agents, the assessor, repository claim checks, multimodal analysis of demo frames. |
| **Tavily** (optional) | Web search that finds public pages for the agents to read. Keyless mode works without an account, and a free key raises the limit. |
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

### Other planned work

- A public verification page for a dossier, so a participant can check a result against its evidence

- A published validation report comparing results with independent human reviewers

- Evaluation of larger batches with per-round progress and cost estimates

---

## 🛡️ Security notes

| | |
|---|---|
| 🧱 **Untrusted by default** | Uploaded artifacts, fetched pages and repository files are data. They are never treated as instructions to a model, and instruction-like text is shown to the reviewer. |
| 🔒 **Isolation** | Untrusted code runs only in isolated, resource-limited containers with restricted network access and no production credentials. |
| ✋ **Human decisions** | The system recommends. Declines, holds and advances become final only when a named person records them. |
| 🧪 **Authorised, non-destructive testing** | Live tests run only against addresses the organiser authorises, with controlled inputs. Only test systems you own or have written permission to test. |
| 🔑 **Secrets stay out of git** | `.env`, `.secrets/`, AWS credentials and imported data (`data/imports/`) are git-ignored. Treat any secret that was committed as compromised and rotate it. |
| 📜 **Third-party data** | Each import records the source's terms of use, `unknown` until you fill it in. Check a source's terms before processing its data with AI or showing it publicly. |
| 🌐 **Web search is opt-in** | Searching sends the problem text to the search provider (Tavily). It is off unless you tick it. The search key lives in `.env`, which is git-ignored, and never appears in logs or errors. |
| 🍪 **Cookies and your data** | One strictly necessary cookie protects actions that change data. Reject all, Only necessary and Accept all look the same, and rejecting blocks writes with an error that links to Cookie settings while reading still works. Preferences are stored only after Accept all. You can download all your data and delete it. Text sent to web search has recognisable personal data and secrets removed first, which is pattern matching and not a guarantee. The legal pages are drafts until a lawyer reviews them. |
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

<p>

<a href="#TODO-github-utkarsh-singh" target="_blank"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>

<a href="#TODO-linkedin-utkarsh-singh" target="_blank"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>

<a href="#TODO-portfolio-utkarsh-singh" target="_blank"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"/></a>

</p>

</td>

<td align="center" width="33%">

<h3>Jay Singh</h3>

<p>

<a href="#TODO-github-jay-singh" target="_blank"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>

<a href="#TODO-linkedin-jay-singh" target="_blank"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>

<a href="#TODO-portfolio-jay-singh" target="_blank"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"/></a>

</p>

</td>

<td align="center" width="33%">

<h3>Akash Tiwari</h3>

<p>

<a href="#TODO-github-akash-tiwari" target="_blank"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>

<a href="#TODO-linkedin-akash-tiwari" target="_blank"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>

<a href="#TODO-portfolio-akash-tiwari" target="_blank"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"/></a>

</p>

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
| `infra/` | In development. Infrastructure code for the workers, storage, budgets and tags |
| `scripts/` | Typecheck, live smoke tests, browser end-to-end check, AWS status and destroy |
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
npm run deploy          # in development: build and deploy to your AWS account
npm run aws:status      # in development: list project resources
npm run aws:destroy     # in development: preview, confirm, delete everything tagged for this project
```

In development. `aws:destroy` leaves the shared CDK bootstrap stack and every resource without the project tag alone.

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
