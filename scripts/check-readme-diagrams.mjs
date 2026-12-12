// Parses every ```mermaid block in README.md with the real Mermaid parser in Chromium, so a broken diagram is caught before GitHub shows it.
// Needs network access once, to load Mermaid from a CDN. Run: npm run check:diagrams
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const md = readFileSync("README.md", "utf8");
const blocks = [...md.matchAll(/```mermaid\s*([\s\S]*?)```/g)].map((m) => m[1].replace(/\n\s*\n/g, "\n").trim());
if (blocks.length === 0) {
  console.log("No mermaid blocks found.");
  process.exit(1);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<html><body></body></html>");
await page.addScriptTag({ url: "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js" });
const results = await page.evaluate(async (list) => {
  window.mermaid.initialize({ startOnLoad: false });
  const out = [];
  for (let i = 0; i < list.length; i++) {
    try {
      await window.mermaid.parse(list[i]);
      const { svg } = await window.mermaid.render(`d${i}`, list[i]);
      out.push({ i, ok: true, svgBytes: svg.length });
    } catch (e) {
      out.push({ i, ok: false, error: String(e && e.message ? e.message : e).slice(0, 300) });
    }
  }
  return out;
}, blocks);
await browser.close();

let bad = 0;
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  diagram ${r.i + 1}${r.ok ? ` (rendered, ${r.svgBytes} bytes of SVG)` : `: ${r.error}`}`);
  if (!r.ok) bad++;
}
process.exit(bad ? 1 : 0);
