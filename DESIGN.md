---
version: alpha
name: ReAmplify dark editorial
description: Visual system. The neutrals, radii, button recipe and type scale were measured from computed styles on resend.com/home (2026-12-20). The violet accent, the status colours, the fonts and every word are ReAmplify's own. Change the tokens below and the UI follows, because apps/web/src/styles.css reads them as CSS variables.
dial: ENERGY 3 / RHYTHM 3 / MOTION 2
colors:
  paper: "#000000"
  surface: "#080909"
  surface-2: "#121415"
  ink: "#F0F0F0"
  white: "#FFFFFF"
  muted: "#A1A4A5"
  rule: "rgba(217, 237, 254, 0.145)"
  rule-strong: "rgba(214, 235, 253, 0.19)"
  field-border: "#6C6C6C"
  accent: "#A78BFA"
  accent-hover: "#BBA5FC"
  accent-tint: "#1C1235"
  on-accent: "#000000"
  verified: "#3DDC97"
  verified-tint: "#041E12"
  unknown: "#FFC446"
  unknown-tint: "#1F1808"
  reject: "#FF7A8C"
  reject-tint: "#2D040B"
  hypothesis: "#C4C7C8"
  hypothesis-tint: "#171717"
  focus: "#FFC446"
typography:
  display:
    fontFamily: "'Newsreader Variable', 'Iowan Old Style', Georgia, serif"
    fontSize: "clamp(44px, min(7vw, 11.5vh), 96px)"
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: -0.03em
  section-title:
    fontFamily: "'Newsreader Variable', 'Iowan Old Style', Georgia, serif"
    fontSize: "clamp(34px, 4.6vw, 56px)"
    fontWeight: 300
    lineHeight: 1.08
    letterSpacing: -0.03em
  h3:
    fontFamily: "'Newsreader Variable', 'Iowan Old Style', Georgia, serif"
    fontSize: 20px
    fontWeight: 400
  body:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.55
  lede:
    fontSize: 18px
    lineHeight: 1.5
  mono:
    fontFamily: "'IBM Plex Mono', 'Cascadia Mono', Consolas, monospace"
    fontSize: 13px
rounded:
  sm: 8px
  md: 16px
  lg: 24px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
---
# ReAmplify dark editorial

Status: direction changed on 2026-12-20 at the owner's request, from the warm-paper "case file" look to a black editorial look measured from resend.com/home. Dial: ENERGY 3 / RHYTHM 3 / MOTION 2.

## What is taken from the reference, with the measured values

| Part | Reference value | Used here |
|---|---|---|
| Page ground | `#000000` | `--paper` |
| Body text | `#F0F0F0` | `--ink` |
| Secondary text | `#A1A4A5` | `--muted` |
| Borders | `rgba(214,235,253,0.19)` and `rgba(217,237,254,0.145)` | `--rule-strong`, `--rule` |
| Heading fill | gradient, to bottom right, white at 30% to white at 50% opacity | `--fade-text` |
| Buttons | `linear-gradient(104deg, rgba(253,253,253,.05) 5%, rgba(240,240,228,.1))`, 2px faint border, 16px radius, white 600 text, 48px high (40px in the header) | `.btn`, `--glass` |
| Panels | 1px border, 24px radius | `--r-lg` |
| Header | 58px high, hairline below | `--header-h` |
| Section rhythm | 96px of padding above and below each section | `clamp(56px, 8vw, 96px)` |
| Display size | 96px on 96px lines, -0.01em; section titles 56px | `clamp(...)` up to 96px and 56px |

The reference's tertiary grey `#6C6C6C` is 4.0:1 on black, so it fails AA for text. It is used for field borders only (3.8:1). Secondary text uses `#A1A4A5` (8.4:1).

## The `sample/` folder

`sample/` holds saved copies of two third-party sites (resend.com and neundex.com) for study. It is git-ignored and must stay that way: it is not our code and some of it (fonts, a 3D scene, avatars, customer logos) is licensed to others. Nothing in it is imported by the app. What was read from it and rewritten in our own CSS and TSX:

- Motion timings from the reference's keyframes: text slides up 16px over 1 s, and a three-dot loader. All stop under `prefers-reduced-motion`.
- The glass button's hover (solid white, dark text, a three-layer soft white glow) and its lighter fill in the sticky header. The grain on the button is our own SVG noise filter, not the reference's texture file.
- A hairline of light on the top edge of two panels, with a faint cone under it.
- `text-wrap: balance` on headings, a black `theme-color` and a dark `color-scheme` so the page never flashes white.
- A "Copy agent prompt" action. The reference copies a prompt for its own product. Ours copies a prompt that sends a reviewer to our `/llms.txt` and demo endpoint.
- From neundex: nothing was used. It is a portfolio on GSAP, Lenis and Swup, and its content has no bearing on this product.

Left out on purpose: the Spline 3D cube (`cube.splinecode`, needs their runtime and licence), Domaine, ABC Favorit and Inter, the customer logos and avatars, and the testimonial.

Not taken: the reference's copy, logo, logo bar, testimonial, code samples and fonts. Its headline face (Domaine) and heading face (ABC Favorit) are commercial fonts. Every word on the site is ReAmplify's own.

A cube video the owner saved from the reference site was used in the first hero. Its licence was never established, so it has been removed from `apps/web/public` and nothing references it. The saved copies stay in the git-ignored `sample/` folder.

## Rules that come from the product, not from taste

1. **Unknown looks different from zero.** An unscored criterion is drawn with diagonal amber hatching. A score of 0 is a solid empty bar. The two must never look alike. The hatch is the identity motif: it appears in the score bar, the "unknown" cell and under the word "unknown" in the landing headline.
2. **No single-number score.** Results show an interval (lowest possible to highest possible) with the qualify and reject thresholds marked on it.
3. **Hypotheses look different from evidence.** The hypothesis chip has a dashed border and a grey tone.

## Why each major choice

- Black ground: copied from the reference as asked. It also lets the hatched unknown parts stand out. A light theme is not shipped. If one is added later, both themes must pass the same checks.
- Violet accent: the one brand hue. It marks links, focus-adjacent states, the active tab and the solid part of the score bar. The amber, green, red and grey exist only inside status marks and the score bar, so they never read as decoration.
- Thin serif at display size: it gives the hero its weight without a second typeface. Body text stays in a plain sans for tables and forms.
- Glow: the solid part of the score bar and the violet sky at the top of the hero are the only glows.
- Backdrop blur: the sticky header only.

## Colour

Measured as WCAG contrast ratios on 2026-12-20: ink on black 18.4, muted on black 8.4, muted on a panel 7.9, accent on black 7.7, accent on a panel 7.3, verified, unknown, reject, hypothesis and accent on their own tints 9.9, 11.1, 7.4, 10.5 and 6.5, field border on black 3.8, focus ring on black 13.2. All text pairs pass AA (4.5) and all non-text pairs pass 3.0. `rule` and `rule-strong` are decoration only.

Status colours are always paired with a word, never colour alone: Verified, Partly verified, Unverified, Unknown, Hypothesis, Self-reported, Not applicable.

## Typography

Fonts are self-hosted from npm packages, so no request leaves the site and the content security policy stays `font-src 'self'`. All are SIL Open Font License 1.1.

| Role | Font | Why |
|---|---|---|
| Display, headings, wordmark, quoted evidence | Newsreader (variable, optical size axis) | At large sizes the optical axis gives thin strokes and high contrast. At 17 to 20 px it stays readable for quotes |
| Body, tables, forms | IBM Plex Sans | Plain and legible at 14 to 16 px in dense tables |
| Identifiers, code | IBM Plex Mono | Same family as the body, so hashes and ids sit evenly in a line |

## Hero and navigation (2026-12-24)

Reworked to follow a reference the owner supplied: a centred headline under a violet sky, and a dark tab that hangs from the top edge with the links inside it.

- **Sky.** Built in layers: a violet glow from the top edge that breathes; 15 light beams, each with its own height, brightness and breathing time; a blurred copy of the same beams behind them (the bloom); a slow sweep of light; film grain; the beams and stars shifting a little against the pointer (parallax, no spotlight); and 72 stars placed by a seeded generator, so the sky is identical on every visit. Only opacity and transform change, so the browser can run it on the graphics card (measured at a steady 60 frames a second in a software-rendered browser). It stops while the hero is off screen. Under reduced motion and on touch screens, the beams stay still and the grain and sweep are off. The reason for the stars: sparse points of light in the dark, evidence in the unknown. They are decoration and hidden from assistive technology.
- **Headline.** Centred, white fading to lilac, with `unknown` in amber and the hatched underline (the identity motif stays). Two lines on desktop, three on a phone.
- **Under the buttons.** The reference has a row of partner logos. This product has no partners, so a row of logos would be a made-up claim. In its place: the words a result is written in (Verified, Partly verified, Unknown, Hypothesis, Not applicable), with the line "Results are written in words, never colour alone".
- **Left out on purpose.** The small pill above the headline, because the headline already says what it would say.
- **Navigation tab (900 px and wider).** The links sit in a black tab that hangs from the top edge. Its sides slant out where it meets the edge (two skewed blocks), and its outline is a chain of one-pixel drop shadows so it follows the whole shape. The logo is on the left and the call-to-action on the right. The sliding glass pill from before moves inside the tab.
- **Narrower screens.** Between 720 and 899 px the links sit in a black pill in one row. On a phone, the brand and Sample button share the first row and the links get a black band below it. Both exist so the grey links stay readable over the glow.
- **The cube is gone.** The hero no longer uses the cube video, so the file (whose licence was never established) is no longer shipped.

Measured text contrast on the real pixels behind each element, with the text hidden so the background could be read, at 1440, 1024, 768, 390 and 360 px wide: 45 of 45 pass (4.5 for body text, 3 for the large headline).

One mistake worth remembering: a `body` background paints over elements with a negative `z-index`, which hid the whole sky. The page colour is on `html` for that reason.
## Layout

Inner pages are one column up to 1148 px. The landing page is 1280 px wide, and its sections differ in composition on purpose. On phones the header shows the brand and the Sample button on one row and the four tabs on a scrolling row below. Touch targets are at least 44 px high. Checked at 1920, 1440, 1366, 1280, 1024, 768, 390 and 360 px wide: no horizontal overflow, and on every one the headline and both buttons sit inside the first screen.

## Motion

Bars fill once when their values change (0.5 s). Links and buttons change colour in 0.15 s. The sky, the sliding pill in the navigation, and the wave are the only continuous motion, and all of it stops or jumps under prefers-reduced-motion.

## Components

The logo is the owner's own artwork (see Logo below). Panels have a 1 px border and a 24 px radius. Buttons use a 16 px radius, not a pill. The ruling is the one panel that takes its colour from the verdict. Evidence ledger entries are collapsed to one line (kind, stance, claim) and open to show the quote and provenance. A compact ruling sticks below the header once the full ruling has scrolled away. The footer has an about column and three link groups (use it, legal, your data), each pointing to a page that exists.

## Section titles

Every section title on the landing page is one line, in one size (22px on phones up to 46px), one weight (600) and one face, with a fading hairline under it. The size is set so the longest title still fits one line from 320 px up to 1920 px wide. The line is a pseudo-element, because `text-decoration` cannot be seen on text that has a gradient fill.

The program call (curl and Node.js examples, a copy button and an agent prompt) was removed from the guide page and from the landing page on 2026-12-24 at the owner's request. The endpoints themselves (POST /api/demo/investigate and /evaluate) and the plain-text guide at /llms.txt still exist and are still documented there.

## Shared library page (2026-12-24)

Rebuilt around two views of the same page, with a search bar always on top.

- **Before a search.** Search bar; "What it holds today" as three tiles (collected posts with a bar and legend per source, earlier research topics with how often they were reused, and when the newest post was retrieved); earlier research as rows, each with its verdict, evidence count, reuse count and a "Find posts" button that runs a search for that topic; and a plain two-column statement of what is kept and what never is (names of authors, contact details, anyone's own problem text).
- **After a search.** A heading with the match count and the words searched; a note that says whether the list is complete ("Best matches first, from N collected posts") or cut off (the server returns at most 20, and the page says there may be more); a filter and order rail with per-source counts; and cards. Each card shows the source, when it was posted, a link that opens the original in a new tab, the excerpt with the matched words marked, any score, comment and view counts the post has, its tags, when it was retrieved, and the terms noted for that source. Focus moves to the results heading, so keyboard and screen reader users land on the results.
- **Honest about gaps.** Ordering by comments puts posts that have no comment count last and says that a missing count is not treated as zero. An empty library shows zeros, a plain "empty for now" card and a search hint that says a search will find nothing yet, instead of pretending. A search with no matches explains why (a post must share several of the words) and how to widen it.
- **States.** Loading (the three dots, and the Search button says "Searching" and is off), an error with a retry button, an empty library, and no matches. A late answer to an old search is ignored, so results never show for words the reader has already replaced.
- **Source colours** are the violet scale plus a pale grey, always with the source's name and count beside the swatch, so colour is never the only signal.
- **Not shown on purpose.** No made-up numbers: everything on the page comes from `/api/library` and `/api/library/search`. The only added code is the word-marking in the excerpt, which marks words that start with the same stem as a search word (so "invoices" also marks "invoice").
## Landing page

In order: the centred headline under the violet sky, with the words a result is written in; a slider that adds and removes evidence, with a styled slider and a big statement that updates with it (the range itself is drawn by the bar beside it, and a soft circle sits in the corner of the panel); how a ruling is built, in five stages with figures read from the recorded sample; a real recorded ruling; three real evidence entries with quote, source, retrieval time and hash; the two modes, in panels of equal height, each with a drawing (the criteria of the sample drawn by weight, and one example round with the product's status words); the rules the judge cannot break; what exists today against what is in development; and a closing call to action.

All figures below the slider come from `/api/sample/dossier`. Each of those sections has a loading state and an error state with a retry. The slider demo is labelled as an illustration, and its scores and thresholds are stated to be made up. Nothing on the page may state a number or a capability that is not in `docs/README_CLAIMS.md`. There is no logo bar, no testimonial, no statistic and no FAQ, because none would be real.

## Metal and wave effects

Two libraries from libraries.dev (details and the checks that were made are in `docs/THIRD_PARTY.md`):

- **Liquid metal ring** on the two main call-to-action buttons only ("Judge a problem" in the hero and "Add a problem to judge" in the closing panel). Silver, because the site's one hue is violet and a rainbow preset would add colours. Pinned to the dark theme. The ring is an overlay with pointer events off, so the link underneath keeps working.
- **Distortion wave** on the recorded-ruling panel. The panel starts on the problem statement the sample was recorded for, and a button sends a violet wave up through it that leaves the recorded ruling behind. A second button returns to the problem. The view that is not showing is inert and hidden from assistive technology.

Both are separate downloads that load after the page is up. Until they arrive, and if a download fails, the plain button and the plain ruling show. Without WebGL 2 the plain version shows too, and under reduced motion the wave crossfades and the ring stops moving. They are deliberately not used on the Innovator form or the result page: the wave pictures the page while it runs, which is wrong for a form someone is typing into.

## Logo (2026-12-25, replaces the circle logo)
The logo is the linked-citations mark from the owner's landing design (`linked-citations.svg`): two quotation-mark shapes, one off-white `#faf9ff` and one violet `#ad75ff`, the second rotated 180 degrees. The name beside it is Inter Bold.
- **Files.** `apps/web/public/brand/logo-mark.svg` (the mark, copied unmodified), `favicon.svg` (the owner's favicon, copied unmodified), and `favicon-32.png` and `apple-touch-icon.png` rendered from that favicon. README copies are in `assets/brand/`: the mark, and the mark with the name for dark and light backgrounds.
- **Name in the README files.** The name is drawn as outlines traced from the Inter Bold file shipped with the landing design, because GitHub shows an SVG without web fonts. Tracking matches the site header (-1.2 px at 21 px).
- **Light backgrounds.** The off-white half of the mark and the name cannot be read on white, so the light README copy uses the site's ink colour `#13121a` for both. The violet half is unchanged.
- **Where each is used.** Home page header and footer: the landing design's own markup. Other pages: `BrandLockup` in `Logo.tsx` (the mark image with the name as text, 30 px header, 34 px footer). The particle version (`ParticleLogo`, from the landing's `particles.js`) is used where there is room for it: the closing section of the home page and the page-not-found page. At header size the particles cannot form the shape, so headers keep the flat mark.
- **Accessible name.** The mark sits next to the written name, so it is decorative and has an empty alt text.
## Innovator and Evaluator pages (2026-12-24)

Reading this as: two working surfaces (intake and review) for people judging problems and competition submissions, in the dark editorial language of the rest of the site, ENERGY 2 / RHYTHM 3 / MOTION 1. Working pages are calmer than the landing page: no hero effects, no WebGL, motion only on hover and in the loaders. All behaviour and every visible text that `scripts/e2e-browser.mjs` reads are unchanged. Styles are in the "Working pages" block at the end of `styles.css`, prefixed `wk-` or named for the part they style (`rnd-rules`, `pd-prov`, `choice`, `wk-agents`: the plain names were already taken by the landing page).

- **Shared parts** (`ui.tsx`): `PageHead` (way back, tags, the one h1, one sentence), `Loading` (dots plus words), `LoadError` (message plus "Try again"), `Segmented` (real radio inputs). Reason: every list and detail page now has all three states (R-27), and the same head keeps pages recognisable.
- **Problems.** The writing surface is the focal point and sits in a violet-edged panel (the one place the page asks for action). The choice "what are these?" is two cards, each with a word chip: "Never evidence" and "Can back a score". Reason: it is the one choice that changes what a record may be used for, so it is shown, not tucked in a radio list. A file can be chosen or dropped on the dashed zone. The list is a ledger of rows in the serif face, with a filter group (All, Documented, Hypotheses) and a count that comes from the loaded list.
- **A problem.** Statement and provenance on the left, the Investigate form on the right (stacked after the statement on a phone). Past investigations sit under the statement. While agents run, the four role names show with the three-dot loader. It does not claim per-agent progress because the server reports none.
- **Dossier.** The ruling is two columns: the verdict and reasons, and the bounds bar with coverage. Each scored criterion gets a small solid bar, an unknown criterion keeps its amber hatched cell, so "unknown is not zero" is visible row by row. The evidence ledger has a filter (All, Documented, Hypotheses) with real counts. On the dossier page a section index sits beside the content at 1100 px and wider. Inside an evaluation the dossier leaves out its own AI notice, because the page already has one.
- **Competitions.** The sample evaluation leads, with what it does listed as plain sentences. Competitions and the new-competition form sit side by side.
- **A competition.** Rounds are tiles that show what each round requires. The new-round form is a column of panels with a sticky "This round" summary: criteria in use, total weight, minimum coverage, artifact counts and a bar with the decline and advance lines in points (derived from the form values, no invented numbers). The three-way artifact choice (Not allowed, Allowed, Required) is a segmented control. A warning appears if the decline line is above the advance line. It does not block the form.
- **A round.** Requirements as chips, submissions as rows (team, artifacts, recommendation, decision state, actions).
- **An evaluation.** The system's recommendation and the person's decision are two separate panels side by side. Reason: the product recommends and a named person decides, and the layout says so.
- **Checked.** Mocked-API run in Edge: 40 interaction checks pass (add, filter, kind cards, busy state, ledger filter, evidence link, section index, round form, decision), no horizontal overflow at 1440 and 390 px, no console errors, visible focus on the drop zone and segmented controls. `npm run e2e:browser` was not run (it needs working Bedrock credentials).

## Result page: the dossier (2026-12-24)

Analysis of the first version, and what changed. Reading this as: the page a person reads after an investigation, to decide whether to trust it, dark editorial language, ENERGY 2 / RHYTHM 3 / MOTION 1.

- **The ruling was not the first thing.** An amber AI notice sat above an amber ruling and an amber limits box, so three things competed in one colour. The AI notice is now neutral (it keeps its place above the result and its wording). Amber is left for the ruling when it is "unknown" and for real limits.
- **The page title was the word "Dossier".** The title is now the problem that was judged, with a "Dossier" tag, the date and the rubric version above it, and a link to investigate again with another rubric (the page had no way forward).
- **The ruling gave a verdict but not what it rested on.** It now states the range in one line ("Between 69 and 84 of 100 points. Qualify at 70."), keeps the bounds bar, and adds a strip with one block per criterion, as wide as its weight. A solid fill is the score out of 10 and a hatched block is unknown. The caption names the unknown criteria and their weight, computed from the data. Reason: the one thing a reader needs is how much of the ruling is still open, and that is the identity motif (unknown is not zero) at page scale.
- **What would change the ruling was at the bottom.** It was the most useful content and sat under 17 evidence items. It now follows the ruling and limits.
- **Evidence ids were six hash fragments per criterion.** Evidence items are numbered once in ledger order (#1 to #n). Criteria cite those numbers, the ledger shows them, and the full id stays in the entry and as a tooltip. The citation links still open and scroll to their entry.
- **Unknown criteria said "Needs:" in grey.** They now carry an "Evidence needed" line in the unknown colour.
- **Section index.** It marks the section being read.
- Behaviour, texts used by the e2e script and the sticky compact ruling are unchanged. The same view is used by the Sample page and inside an evaluation.

## Small-screen audit (2026-12-24)

Every route (landing, problems, a problem, dossier, competitions, a competition, a round, an evaluation, library, guide, sample, the four legal pages, cookie settings, data, an unknown address) was loaded in Edge at 320x640, 390x844, 844x390, 568x320 and 768x1024 with touch emulation under 768 px. The page was measured for sideways scroll, any element past the right edge, controls under 44 px, form fields under 16 px (iOS zooms them), text under 12 px, and the open cookie card. Pages with data were run on mocked API responses that include a 135-character unbroken word, a long competition name and a long file path.

- **Found fine:** no page scrolls sideways at any width, nothing sits past the right edge, no form field is under 16 px, no text is under 12 px, no console errors.
- **Fixed, controls under 44 px:** small buttons (40 px), footer links (40 px), the contents links on legal pages (32 px), the file picker (40 px), the "Open the whole ledger" link (25 px), the evidence citation numbers (28 px) and the two checkbox columns of the new-round criteria table (20 px). Applied for widths under 900 px and for coarse pointers.
- **Fixed, layout:** the two "What are these?" cards squeezed their text into a narrow column on a phone, so the chip now drops under the text. The criteria table used a whole card per row, so a row is now two lines (use and name, then weight and independent evidence).
- **Fixed, cookie card:** it covered 80% of a 320x640 screen with "Accept all" cut off. Under 520 px the three buttons share one row and the text is a little smaller. It now covers 55% at 320x640 and 36% at 390x844. In a 568x320 landscape phone it is still 80% of the height. It scrolls and can be dismissed with "Not now".
- **Fixed, unknown address:** `#/nope/nothing` showed the Competitions page under no tab. It now shows "That page does not exist" with links to the real pages, and the tab title says so.
- **Left as is:** links inside running text (the source links in the evidence ledger) stay inline, because enlarging them would break the sentence. The tab row on a phone scrolls sideways and the last tab is partly cut at 320 px, which shows there is more. The recorded-ruling card on the landing page has empty space until the wave is shown, by design.
- **Not tested:** real devices, iOS Safari, Android Chrome (only Edge with touch emulation), and the pages that need a working model (`npm run e2e:browser`).
