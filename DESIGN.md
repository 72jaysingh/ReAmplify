---
version: alpha
name: ReAmplify case file
description: Provisional visual system. Proposed by the build agent, NOT approved by the team. Change the tokens below and the UI follows, because apps/web/src/styles.css reads them as CSS variables.
colors:
  paper: "#F6F2EA"
  surface: "#FFFDF8"
  ink: "#1E1B16"
  muted: "#5E574B"
  rule: "#D9D1C1"
  field-border: "#8F8570"
  accent: "#1F3A5F"
  accent-tint: "#DCE6F2"
  on-accent: "#FFFFFF"
  verified: "#245A33"
  verified-tint: "#E3EFE5"
  unknown: "#6B4400"
  unknown-tint: "#F6E7C1"
  reject: "#8E2424"
  reject-tint: "#F7DEDB"
  hypothesis: "#454545"
  hypothesis-tint: "#E9E6DF"
  focus: "#B4540A"
typography:
  display:
    fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.1
  h1:
    fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.2
  h2:
    fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0.06em
  mono:
    fontFamily: "'Cascadia Mono', Consolas, ui-monospace, monospace"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: 3px
  md: 6px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
---

# ReAmplify case file

Status: direction chosen by the owner on 2026-12-13 ("go with what you recommend", after three structurally different options were shown). The colour tokens above are still the build agent's proposal and have not had a separate team sign-off. Change a token and the UI follows.

## Direction

The product's output is a ruling backed by evidence, so the interface reads like a case file: warm paper, ink-dark text, a serif for headings, and a monospace face for identifiers. Statuses look like ink stamps, not app badges.

Two rules come from the product's principles, not from taste:

1. **Unknown looks different from zero.** An unscored criterion is drawn with diagonal hatching in the `unknown` colour. A score of 0 is a solid empty bar. The two must never look alike.
2. **No single-number score.** Results show an interval (lowest possible to highest possible) with the qualify and reject thresholds marked on it.

## Colour

Text pairs measured against their backgrounds (WCAG relative luminance): ink on paper 15.4, muted on paper 6.4, accent on surface 11.3, on-accent on accent 11.5, verified on its tint 6.9, unknown on its tint 7.0, reject on its tint 6.8, hypothesis on its tint 7.7. All pass AA (4.5). The focus ring is 4.5 against paper (3.0 needed for non-text). `rule` is decorative only. Form fields use `field-border`.

Status colours are always paired with a word, never colour alone: Verified, Partly verified, Unverified, Unknown, Hypothesis, Self-reported.

## Typography

Fonts are self-hosted from npm packages, so no request leaves the site and the content security policy stays `font-src 'self'`. All four are SIL Open Font License 1.1.

| Role | Font | Why |
|---|---|---|
| Headings, quotes | Newsreader (variable) | A text serif made for long reading. It suits quoted evidence and a case-file tone |
| Body, tables | IBM Plex Sans | Plain and legible at 13 to 15 px in dense tables |
| Identifiers | IBM Plex Mono | Same family as the body, so hashes and ids sit evenly in a line |
| Wordmark and landing headline | Outfit (variable) | A geometric display face. It is a stand-in for Sogea (below) |

**Sogea.** Sogea is a commercial display font by Pandeka Studio, sold on MyFonts and Creative Market. A download site (freefontdl.com) offers it free and calls it free for commercial use. That contradicts the foundry's own listings, so the free copy is not used. It may be used for the wordmark and the landing page headline only after a licence is bought from the foundry, and the licence receipt is recorded in `docs/FONT_LICENCES.md`. Until then the `--brand` CSS variable points at Outfit. Body, tables and forms never use it.

## Layout

One column up to 1100 px, 16 px page margins on mobile. Lists collapse to stacked rows at 390 px. Touch targets are at least 44 px high.

## Components

The logo mark is the bounds bar reduced to two parts: a solid part for what evidence backs and a hatched part for what is unknown. Sections sit on a 2 px ink rule instead of in boxes. The ruling is the one boxed object on a dossier. Evidence ledger entries are collapsed to one line (kind, stance, claim) and open to show the quote and provenance. A compact ruling sticks to the top of the window once the full ruling has scrolled away.

## Landing page

The empty route shows what the product is, how a ruling is built, the rules it cannot break, and what exists today against what is in development. The one illustration is labelled as an illustration, not a result. Nothing on it may state a number or a capability that is not in `docs/README_CLAIMS.md`.

Chips carry a status word. The bounds bar shows lowest to highest possible points, with ticks for the reject and qualify thresholds. The evidence ledger lists each item with its kind, stance, role and quote, and links the quote to its source.
