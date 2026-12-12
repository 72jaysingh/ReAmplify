// Release gate. Checks that README.md is true of the repository before it is made public.
//   npm run release:check
// Fails (exit 1) while any ledger row is not `built`, or when the README names a file, image, link target,
// npm script or license that does not exist. Run it before changing the repository from private to public.
import { existsSync, readFileSync } from "node:fs";

const readme = readFileSync("README.md", "utf8");
const ledger = existsSync("docs/README_CLAIMS.md") ? readFileSync("docs/README_CLAIMS.md", "utf8") : "";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const problems = [];

// 1. Ledger rows
const rows = [...ledger.matchAll(/^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(built|partial|planned|confirm)\s*\|\s*(.*?)\s*\|\s*$/gm)].map((m) => ({ n: m[1], claim: m[2], status: m[3], note: m[4] }));
if (rows.length === 0) problems.push("docs/README_CLAIMS.md has no claim rows.");
const counts = { built: 0, partial: 0, planned: 0, confirm: 0 };
for (const r of rows) {
  counts[r.status]++;
  if (r.status !== "built") problems.push(`claim ${r.n} is ${r.status}: ${r.claim}${r.note ? `  (${r.note})` : ""}`);
}

// 2. Files named in <sub> lines, images, and relative links
const paths = new Set();
for (const m of readme.matchAll(/<sub>(.*?)<\/sub>/g)) for (const p of m[1].matchAll(/`([^`]+)`/g)) paths.add(p[1].replace(/\/\*.*$/, ""));
for (const m of readme.matchAll(/src="(?!https?:)([^"]+)"/g)) paths.add(decodeURIComponent(m[1]));
for (const m of readme.matchAll(/\]\((?!https?:|#)([^)]+)\)/g)) paths.add(m[1]);
for (const m of readme.matchAll(/^\| `((?:packages|apps|infra|scripts|docs)[^`]*)` \|/gm)) paths.add(m[1]);
for (const p of ["DESIGN.md", "AGENTS.md"]) if (readme.includes(p)) paths.add(p);
for (const p of paths) if (!existsSync(p)) problems.push(`README names a path that does not exist: ${p}`);

// 3. npm scripts named in the README
for (const m of readme.matchAll(/npm run ([\w:.-]+)([^`\n|]*)/g)) {
  if (/\s-w\s/.test(m[2])) {
    const ws = /-w\s+(\S+)/.exec(m[2])?.[1];
    const dir = ws === "@reamplify/web" ? "apps/web" : ws === "@reamplify/server" ? "apps/server" : null;
    const wp = dir && existsSync(`${dir}/package.json`) ? JSON.parse(readFileSync(`${dir}/package.json`, "utf8")) : null;
    if (!wp?.scripts?.[m[1]]) problems.push(`README runs "npm run ${m[1]} -w ${ws}" but that script is not defined`);
  } else if (!pkg.scripts?.[m[1]]) problems.push(`README runs "npm run ${m[1]}" but package.json has no such script`);
}

// 4. Placeholder links
const todo = [...new Set([...readme.matchAll(/#TODO-[a-z0-9-]+/g)].map((m) => m[0]))];
if (todo.length > 0) problems.push(`README still has ${todo.length} placeholder link(s) to fill in: ${todo.join(", ")}`);

// 5. License
if (/MIT License/.test(readme) && !existsSync("LICENSE")) problems.push("README says MIT License but there is no LICENSE file.");

console.log(`Ledger: ${counts.built} built, ${counts.partial} partial, ${counts.planned} planned, ${counts.confirm} to confirm (${rows.length} claims).`);
const unique = [...new Set(problems)];
if (unique.length === 0) {
  console.log("README matches the repository. It is safe to make the repository public.");
} else {
  console.log(`\nNOT READY. ${unique.length} item(s) block making the repository public:\n`);
  for (const p of unique) console.log(`  - ${p}`);
}
process.exit(unique.length ? 1 : 0);
