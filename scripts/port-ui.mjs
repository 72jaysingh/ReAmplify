// Ports pages of the owner's UI export (ui/dist) into the app. Each page is rendered in its own shadow root by UiPage.tsx, so the
// design's class names and styles stay exactly as written and cannot clash with the app's styles.
//   node scripts/port-ui.mjs lab evaluator innovator report
// Outputs: apps/web/public/ui/<page>.css, <page>.js, shared ui.css, switch.css, switch.js; apps/web/src/ui-pages/<page>.html
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
const SRC = "ui/";
const OUT = "apps/web/public/ui/";
const HTML_OUT = "apps/web/src/ui-pages/";
mkdirSync(OUT, { recursive: true });
mkdirSync(HTML_OUT, { recursive: true });
const must = (c, m) => { if (!c) throw new Error(m); };

/** Fonts are declared once for the whole document (landing.css), because @font-face inside a shadow root is not applied by every browser. */
function css(text) {
  let t = text.replace(/@font-face\{[^}]*\}/g, "");
  t = t.replace(/body:has\(dialog\[open\]\)\{[^}]*\}/g, ""); // page scroll lock: the dialog is modal already
  t = t.replace(/(^|[},])\s*:root(?=[\s{,])/g, "$1:host").replace(/(^|[},])\s*html(?=[\s{,])/g, "$1:host").replace(/(^|[},])\s*body(?=[\s{,:])/g, "$1:host");
  t = t.replace(/(?<![\w-])Inter(?![\w-])/g, "LpInter").replace(/(?<![\w-])Display(?![\w-])/g, "LpDisplay");
  return t;
}

/** Links of the export point at its own .html files or at the hosted app; in the app they are hash routes. */
const ROUTES = [
  [/href="(?:\.\/)?innovator\.html"/g, 'href="#/innovator/problems"'],
  [/href="(?:\.\/)?evaluator\.html(#[^"]*)?"/g, 'href="#/evaluator"'],
  [/href="(?:\.\/)?sample\.html(#[^"]*)?"/g, 'href="#/sample"'],
  [/href="(?:\.\/)?lab\.html"/g, 'href="#/lab"'],
  [/href="(?:\.\/)?library\.html"/g, 'href="#/library"'],
  [/href="(?:\.\/)?guide\.html"/g, 'href="#/guide"'],
  [/href="(?:\.\/)?privacy\.html(#[^"]*)?"/g, 'href="#/legal/privacy"'],
  [/href="(?:\.\/)?terms\.html(#[^"]*)?"/g, 'href="#/legal/terms"'],
  [/href="(?:\.\/)?ai\.html(#[^"]*)?"/g, 'href="#/legal/ai"'],
  [/href="(?:\.\/)?data\.html"/g, 'href="#/settings"'],
  [/href="(?:\.\/)?operator\.html"/g, 'href="#/operator"'],
  [/href="(?:\.\/)?index\.html"/g, 'href="#/"'],
  [/href="\.\/#how"/g, 'href="#/"'],
  [/href="\.\/"/g, 'href="#/"'],
  [/href="https:\/\/reamplify\.amplify\.app\/#\/([^"]*)"/g, 'href="#/$1"'],
];
function links(html) {
  let t = html;
  for (const [re, to] of ROUTES) t = t.replace(re, to);
  // the cookie pages were removed: the site sets no cookie
  t = t.replace(/<a href="#\/legal\/cookies">[^<]*<\/a>/g, "").replace(/<a href="#\/settings\/cookies">[^<]*<\/a>/g, "");
  t = t.split('src="linked-citations.svg"').join('src="/brand/logo-mark.svg"');
  return t;
}

/** Removes the header and footer code every page script carries (menu toggle, footer signature); siteChrome.ts does both once, for every page. */
function unchrome(name, code) {
  let c = code;
  const cut = (re, what) => { must((c.match(new RegExp(re.source, "g")) ?? []).length === 1, `${name}.js: expected one ${what}`); c = c.replace(re, ""); };
  cut(/function menu\((\w+)\)\{\$\('nav'\)[^\n]*\n/, "menu function");
  cut(/\$\('menu'\)\.onclick=[^\n]*\n/, "menu button");
  cut(/document\.addEventListener\('click',e=>\{if\(!e\.target\.closest\('header'\)\)menu\(false\)\}\);\n/, "menu outside click");
  cut(/document\.addEventListener\('keydown',e=>\{if\(e\.key==='Escape'\)menu\(false\)\}\);\n/, "menu Escape");
  cut(/const signature=document\.querySelector\('\.signature'\);\n[\s\S]*?signature\.onpointerleave=[^\n]*\n?/, "footer signature");
  c = c.replace(",.finish,.signature')", ",.finish')");
  return c;
}
/** Wraps a page script so it runs against its shadow root and can be stopped when the page goes away. */
function wrap(name, code) {
  let c = code;
  c = c.replace(/document\.addEventListener\('visibilitychange'/g, "__on(document,'visibilitychange'");
  c = c.split("document.getElementById(").join("__root.getElementById(");
  c = c.split("document.querySelectorAll(").join("__root.querySelectorAll(");
  c = c.split("document.querySelector(").join("__root.querySelector(");
  c = c.split("document.addEventListener(").join("__on(__root,");
  c = c.split("window.addEventListener(").join("__on(window,");
  c = c.split("document.activeElement").join("(__root.activeElement||document.body)");
  return `/* Ported from the owner's UI export (ui/dist/${name}.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI[${JSON.stringify(name)}] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
${c}
return () => __offs.forEach((f) => f());
};
})();
`;
}

export function body(file) {
  const html = readFileSync(SRC + file, "utf8");
  const start = html.indexOf(">", html.indexOf("<body")) + 1;
  let b = html.slice(start, html.lastIndexOf("</body>"));
  b = b.replace(/<script[\s\S]*?<\/script>/g, "");
  // The site header, footer and skip link are shared (site-header.html, site-footer.html, apps/web/src/siteChrome.ts), so each page drops its copy.
  for (const [re, what] of [[/<a class="skip"[^>]*>[^<]*<\/a>\s*/, "skip link"], [/<header[\s\S]*?<\/header>\s*/, "header"], [/<footer[\s\S]*?<\/footer>\s*/, "footer"]]) {
    must((b.match(new RegExp(re.source, "g")) ?? []).length === 1, `${file}: expected one ${what}`);
    b = b.replace(re, "");
  }
  const bodyId = html.match(/<body[^>]*\bid="([^"]+)"/)?.[1];
  return (bodyId ? `<div id="${bodyId}"></div>` : "") + links(b).trim() + "\n";
}

// The one site header and footer, from the export's Evaluator page. The footer's spotlight is the landing's wider one (owner's change, 2026-12-25).
{
  const html = readFileSync(SRC + "evaluator.html", "utf8");
  const header = html.match(/<header[\s\S]*?<\/header>/)?.[0];
  const footer = html.match(/<footer[\s\S]*?<\/footer>/)?.[0];
  must(header && footer, "evaluator.html: header or footer not found");
  writeFileSync(HTML_OUT + "site-header.html", links(header.replace(' aria-current="page"', "")) + "\n");
  const wide = '<radialGradient id="sheen" r=".36" cy="0.2273" gradientTransform="scale(1 2.2)">';
  must(footer.includes('<radialGradient id="sheen" r=".28">'), "evaluator.html: footer spotlight not found");
  writeFileSync(HTML_OUT + "site-footer.html", links(footer.replace('<radialGradient id="sheen" r=".28">', wide)) + "\n");
}
// shared parts
writeFileSync(OUT + "ui.css", `/* Shared styles of the owner's UI export (ui/dist/sample.css), ported by scripts/port-ui.mjs. */\n:host{display:block;min-height:100vh;background:#08080c}\n` + css(readFileSync(SRC + "sample.css", "utf8")) + "\n" + readFileSync("scripts/ui-overrides/ui.css", "utf8"));
writeFileSync(OUT + "switch.css", css(readFileSync(SRC + "sample-switch.css", "utf8")));
// The split button can sit in a standalone header (its own shadow root), so it listens on the document for outside clicks and Escape,
// and decides "inside" from the event's path: a click inside a shadow root reaches the document with the host as its target.
{
  let sw = wrap("switch", readFileSync(SRC + "sample-switch.js", "utf8"));
  const swaps = [["__on(__root,'keydown',", "__on(document,'keydown',"], ["__on(__root,'pointerdown',e=>{if(!box.contains(e.target))set(false)},true);", "__on(document,'pointerdown',e=>{if(!e.composedPath().includes(box))set(false)},true);"]];
  for (const [from, to] of swaps) { must(sw.includes(from), "switch: missing " + from); sw = sw.replace(from, to); }
  writeFileSync(OUT + "switch.js", sw);
}
// The standalone header and footer (landing and the app's own pages) sit on that page's background.
writeFileSync(OUT + "site.css", ":host{display:block;min-height:0;background:transparent}\n:host(.rx-site-header){position:relative;z-index:30}\n");

/** Pages built from another page of the export: the one report page (sample, investigation result, evaluation report) uses the sample report's design. */
const FROM = { report: "sample" };
/** The suite pages (Privacy, Terms, AI use, Data, Guide, Library) share one stylesheet and one script in the export (suite.css, suite.js), and two of them add explore.css/explore.js (+ book.js). */
const SUITE = { privacy: [], terms: [], ai: [], data: [], guide: ["explore"], library: ["explore", "book"] };
const pages = process.argv.slice(2);
for (const p of pages) {
  const src = FROM[p] ?? p;
  must(existsSync(SRC + src + ".html"), "no page " + src);
  const ov0 = existsSync(`scripts/ui-overrides/${p}.mjs`) ? await import(new URL("./ui-overrides/" + p + ".mjs", import.meta.url)) : {};
  let pageHtml = body(src + ".html");
  if (SUITE[p]) pageHtml = `<div data-page="${p}" class="suite-page">` + pageHtml.trim() + "</div>\n";
  if (ov0.html) pageHtml = ov0.html(pageHtml);
  writeFileSync(HTML_OUT + p + ".html", pageHtml);
  const pageCss = SUITE[p] ? [readFileSync(SRC + "suite.css", "utf8"), ...SUITE[p].filter((x) => existsSync(SRC + x + ".css")).map((x) => readFileSync(SRC + x + ".css", "utf8"))].map(css).join("\n").replace(/\[data-page=(\w+)\]/g, '[data-page="$1"]').replace(/:host:not\(\[data-page="?(\w+)"?\]\)/g, ".suite-page:not([data-page=\"$1\"])")
    : FROM[p] ? "" : existsSync(SRC + p + ".css") ? css(readFileSync(SRC + p + ".css", "utf8")) : "";
  const extraCss = existsSync(`scripts/ui-overrides/${p}.css`) ? readFileSync(`scripts/ui-overrides/${p}.css`, "utf8") : "";
  writeFileSync(OUT + p + ".css", pageCss + "\n" + extraCss);
  let js;
  if (SUITE[p]) {
    const rd = (f) => readFileSync(SRC + f + ".js", "utf8").replace(/\r\n/g, "\n");
    js = unchrome(p, rd("suite").split("document.body.dataset.page").join(JSON.stringify(p))) + "\n" + SUITE[p].map(rd).join("\n");
  } else js = unchrome(src, readFileSync(SRC + src + ".js", "utf8").replace(/\r\n/g, "\n"));
  if (ov0.default) js = ov0.default(js);
  writeFileSync(OUT + p + ".js", wrap(p, js));
  console.log("ported", p);
}
