# Third-party visual effects

Two packages from libraries.dev draw the two WebGL effects on the landing page. Both were read before they were added (2026-12-24). Fonts are listed separately in `FONT_LICENCES.md`.

| Package | Version | Licence | Used for | Size (gzip, loaded on demand) |
|---|---|---|---|---|
| `metal-fx` | 2.0.11 | MIT, and it includes Apache-2.0 code (see below) | A silver liquid-metal ring on the two main call-to-action buttons | 30 KB |
| `distortion-waves` | 0.1.0 | MIT | The wave that carries the problem statement into the recorded ruling | 27 KB |

Both are pinned to an exact version in `apps/web/package.json`, and the lockfile records their integrity hashes.

## What was checked before adding them

- No dependencies. React is the only peer dependency.
- No install scripts. The only npm script that runs on publish is `prepublishOnly`, which runs on the author's machine.
- The published code was searched for `eval`, `new Function`, workers, `WebSocket`, `sendBeacon`, `XMLHttpRequest`, cookies and storage. None is used.
- `distortion-waves` calls `fetch` in four places. All four copy stylesheets and images of the same page, so the wave can bend a picture of the page, with a 4 second timeout. This stays inside the site's `connect-src 'self'`.
- No request leaves the origin, and the browser reports no Content Security Policy violation (checked in a real browser).
- Without WebGL 2 both packages show the plain content. Under reduced motion the wave crossfades and the metal ring stops moving.

## Attribution that must stay with the project

`metal-fx` bundles the `liquidMetal` fragment shader and a vertex shader from **Paper Shaders**, by Paper Design, Inc., under the Apache License 2.0 (https://github.com/paper-design/shaders). Its `NOTICE` file says so. If this project is distributed with a bundled build, keep this paragraph with it. The shaders were not modified.

## What not to do

- Do not wrap the real Innovator form or the result page in a wave without a decision. The wave shows a picture of the page while it runs, so what animates inside stands still, and a form should not be pictured while someone types in it.
- Do not add the effects to more than the two buttons and the one panel. A metal ring on every button stops meaning anything.
