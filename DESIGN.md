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

# ReAmplify case file (provisional)

Status: proposed by the build agent so the interface could be built. The team has not approved it. If you have a direction (reference sites, mood, brand colours), replace the tokens above. Nothing else in the code needs to change.

## Direction

The product's output is a ruling backed by evidence, so the interface reads like a case file: warm paper, ink-dark text, a serif for headings, and a monospace face for identifiers. Statuses look like ink stamps, not app badges.

Two rules come from the product's principles, not from taste:

1. **Unknown looks different from zero.** An unscored criterion is drawn with diagonal hatching in the `unknown` colour. A score of 0 is a solid empty bar. The two must never look alike.
2. **No single-number score.** Results show an interval (lowest possible to highest possible) with the qualify and reject thresholds marked on it.

## Colour

Text pairs measured against their backgrounds (WCAG relative luminance): ink on paper 15.4, muted on paper 6.4, accent on surface 11.3, on-accent on accent 11.5, verified on its tint 6.9, unknown on its tint 7.0, reject on its tint 6.8, hypothesis on its tint 7.7. All pass AA (4.5). The focus ring is 4.5 against paper (3.0 needed for non-text). `rule` is decorative only. Form fields use `field-border`.

Status colours are always paired with a word, never colour alone: Verified, Partly verified, Unverified, Unknown, Hypothesis, Self-reported.

## Typography

Headings use a serif stack, body uses the system UI face, identifiers (evidence ids, hashes, file paths) use a monospace face. All three are system stacks, so there is no font download and no layout shift. Self-hosted fonts are a later choice for the team.

## Layout

One column up to 1100 px, 16 px page margins on mobile. Lists collapse to stacked rows at 390 px. Touch targets are at least 44 px high.

## Components

Chips carry a status word. The bounds bar shows lowest to highest possible points, with ticks for the reject and qualify thresholds. The evidence ledger lists each item with its kind, stance, role and quote, and links the quote to its source.
