// Ports pages of the owner's UI export (ui/dist) into the app. Each page is rendered in its own shadow root by UiPage.tsx, so the
// design's class names and styles stay exactly as written and cannot clash with the app's styles.
//   node scripts/port-ui.mjs lab [sample evaluator innovator]
// Outputs: apps/web/public/ui/<page>.css, <page>.js, shared ui.css, switch.css, switch.js; apps/web/src/ui-pages/<page>.html
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
const SRC = "ui/dist/";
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
  const bodyId = html.match(/<body[^>]*\bid="([^"]+)"/)?.[1];
  return (bodyId ? `<div id="${bodyId}"></div>` : "") + links(b).trim() + "\n";
}

// shared parts
writeFileSync(OUT + "ui.css", `/* Shared styles of the owner's UI export (ui/dist/sample.css), ported by scripts/port-ui.mjs. */\n:host{display:block;min-height:100vh;background:#08080c}\n` + css(readFileSync(SRC + "sample.css", "utf8")));
writeFileSync(OUT + "switch.css", css(readFileSync(SRC + "sample-switch.css", "utf8")));
writeFileSync(OUT + "switch.js", wrap("switch", readFileSync(SRC + "sample-switch.js", "utf8")));

const pages = process.argv.slice(2);
for (const p of pages) {
  must(existsSync(SRC + p + ".html"), "no page " + p);
  writeFileSync(HTML_OUT + p + ".html", body(p + ".html"));
  const pageCss = existsSync(SRC + p + ".css") ? css(readFileSync(SRC + p + ".css", "utf8")) : "";
  const extraCss = existsSync(`scripts/ui-overrides/${p}.css`) ? readFileSync(`scripts/ui-overrides/${p}.css`, "utf8") : "";
  writeFileSync(OUT + p + ".css", pageCss + "\n" + extraCss);
  let js = readFileSync(SRC + p + ".js", "utf8");
  const ov = `scripts/ui-overrides/${p}.mjs`;
  if (existsSync(ov)) js = (await import(new URL("./ui-overrides/" + p + ".mjs", import.meta.url))).default(js);
  writeFileSync(OUT + p + ".js", wrap(p, js));
  console.log("ported", p);
}
