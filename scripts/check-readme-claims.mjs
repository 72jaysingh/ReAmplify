// Release gate. Checks that README.md is honest about the repository before the repository is made public.
//   npm run release:check            README is truthful: unbuilt capabilities are labelled "in development" and nothing it names is missing
//   npm run release:check -- --strict   additionally requires every tracked capability to be built
import { existsSync, readFileSync } from "node:fs";
import { extractBlock, parseLedger, renderBlock } from "./readme-status.mjs";

const strict = process.argv.includes("--strict");
const readme = readFileSync("README.md", "utf8");
const ledger = existsSync("docs/README_CLAIMS.md") ? readFileSync("docs/README_CLAIMS.md", "utf8") : "";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const problems = [];
const lineOf = (needle) => readme.split(/\r?\n/).filter((l) => l.includes(needle));
const markedInDevelopment = (needle) => {
  const lines = lineOf(needle);
  return lines.length > 0 && lines.every((l) => /in development/i.test(l));
};

// 1. Ledger and the generated status block
const rows = parseLedger(ledger);
if (rows.length === 0) problems.push("docs/README_CLAIMS.md has no claim rows.");
const counts = { built: 0, partial: 0, planned: 0, confirm: 0 };
for (const r of rows) {
  counts[r.status]++;
  if (r.status === "confirm") problems.push(`needs a team decision, claim ${r.n}: ${r.claim}  (${r.note})`);
  else if (strict && r.status !== "built") problems.push(`claim ${r.n} is ${r.status}: ${r.claim}`);
}
const block = extractBlock(readme);
if (!block) problems.push("README.md has no generated status block. Run: npm run readme:status");
else if (block !== renderBlock(rows)) problems.push("README status block is out of date. Run: npm run readme:status");

// 2. Paths named in the README. A path that does not exist yet must be marked "in development" on the same line.
const paths = new Set();
for (const m of readme.matchAll(/<sub>(.*?)<\/sub>/g)) for (const p of m[1].matchAll(/`([^`]+)`/g)) paths.add(p[1].replace(/\/\*.*$/, ""));
for (const m of readme.matchAll(/src="(?!https?:)([^"]+)"/g)) paths.add(decodeURIComponent(m[1]));
for (const m of readme.matchAll(/\]\((?!https?:|#)([^)]+)\)/g)) paths.add(m[1]);
for (const m of readme.matchAll(/^\| `((?:packages|apps|infra|scripts|docs)[^`]*)` \|/gm)) paths.add(m[1]);
for (const p of ["DESIGN.md", "AGENTS.md"]) if (readme.includes(p)) paths.add(p);
for (const p of paths) if (!existsSync(p) && !markedInDevelopment(p)) problems.push(`README names a path that does not exist and is not marked "in development": ${p}`);

// 3. npm scripts named in the README
for (const m of readme.matchAll(/npm run ([\w:.-]+)([^`\n|]*)/g)) {
  const ok = /\s-w\s/.test(m[2])
    ? (() => {
        const ws = /-w\s+(\S+)/.exec(m[2])?.[1];
        const dir = ws === "@reamplify/web" ? "apps/web" : ws === "@reamplify/server" ? "apps/server" : null;
        return !!(dir && existsSync(`${dir}/package.json`) && JSON.parse(readFileSync(`${dir}/package.json`, "utf8")).scripts?.[m[1]]);
      })()
    : !!pkg.scripts?.[m[1]];
  if (!ok && !markedInDevelopment(m[0].split(/\s{2,}|#/)[0].trim())) problems.push(`README runs "npm run ${m[1]}" which is not defined and not marked "in development"`);
}

// 4. Placeholder links and the licence
const todo = [...new Set([...readme.matchAll(/#TODO-[a-z0-9-]+/g)].map((m) => m[0]))];
if (todo.length > 0) problems.push(`README still has ${todo.length} placeholder link(s) to fill in: ${todo.join(", ")}`);
if (/MIT License/.test(readme) && !existsSync("LICENSE")) problems.push("README says MIT License but there is no LICENSE file.");

const legalCfg = existsSync("apps/web/src/legal/config.ts") ? readFileSync("apps/web/src/legal/config.ts", "utf8") : "";
const legalTodo = (legalCfg.match(/\[TODO:[^\]]*\]/g) ?? []).length;
if (legalTodo > 0) problems.push(`legal pages still have ${legalTodo} [TODO] placeholder(s) in apps/web/src/legal/config.ts`);
if (/reviewedByLawyer:\s*false/.test(legalCfg)) problems.push("legal pages are marked as not reviewed by a lawyer (reviewedByLawyer: false)");
console.log(`Ledger: ${counts.built} built, ${counts.partial} partial, ${counts.planned} planned, ${counts.confirm} to confirm (${rows.length} claims). Mode: ${strict ? "strict" : "honest-status"}.`);
const unique = [...new Set(problems)];
if (unique.length === 0) {
  console.log(strict ? "Everything is built and the README matches the repository." : "README is honest about the repository. Unbuilt capabilities are labelled in development.");
} else {
  console.log(`\nNOT READY. ${unique.length} item(s) to fix before making the repository public:\n`);
  for (const p of unique) console.log(`  - ${p}`);
}
process.exit(unique.length ? 1 : 0);
