// Runs `tsc --noEmit` for every workspace that has a tsconfig.json. Exits non-zero on any error.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const roots = ["packages", "apps"];
const projects = [];
for (const root of roots) {
  if (!existsSync(root)) continue;
  for (const name of readdirSync(root)) {
    const dir = join(root, name);
    if (existsSync(join(dir, "tsconfig.json"))) projects.push(dir);
  }
}

let failed = 0;
for (const dir of projects) {
  const r = spawnSync("npx", ["tsc", "-p", dir, "--noEmit"], { stdio: "inherit", shell: true });
  console.log(`${r.status === 0 ? "ok  " : "FAIL"} ${dir}`);
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
