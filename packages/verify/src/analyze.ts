import { lstat, open, readdir } from "node:fs/promises";
import { join, relative, sep, extname } from "node:path";

/**
 * Static repository analysis. It reads files and never executes anything from the repository.
 * Symlinks are skipped, so a repository cannot point the reader at files outside itself.
 */

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", ".nuxt", "venv", ".venv", "__pycache__", "vendor", "coverage", "target", ".idea", ".vscode", "cdk.out"]);
const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz", ".tar", ".jar", ".class", ".exe", ".dll", ".so", ".dylib", ".woff", ".woff2", ".ttf", ".eot", ".mp3", ".mp4", ".mov", ".wasm", ".lock", ".map"]);
const TEST_PATH = /(^|\/)(__tests__|__mocks__|tests?|spec|e2e|fixtures?|mocks?|stories)(\/|$)|\.(test|spec|stories)\.[cm]?[jt]sx?$|\.test-d\.[cm]?tsx?$|(^|\/)(test|tests|spec)\.[cm]?[jt]sx?$|_test\.(py|go)$|(^|\/)test_[^/]*\.py$/i;

export interface RepoFile {
  /** Path relative to the repository root, using forward slashes. */
  path: string;
  size: number;
  content: string;
  isTest: boolean;
}

export interface WalkLimits {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
}

export const DEFAULT_LIMITS: WalkLimits = { maxFiles: 3000, maxFileBytes: 200_000, maxTotalBytes: 25_000_000 };

export interface WalkResult {
  files: RepoFile[];
  skipped: { path: string; reason: string }[];
  truncated: boolean;
}

export async function walkRepo(root: string, limits: WalkLimits = DEFAULT_LIMITS): Promise<WalkResult> {
  const files: RepoFile[] = [];
  const skipped: WalkResult["skipped"] = [];
  let total = 0;
  let truncated = false;

  async function visit(dir: string): Promise<void> {
    if (truncated) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (truncated) return;
      const full = join(dir, e.name);
      const rel = relative(root, full).split(sep).join("/");
      if (e.isSymbolicLink()) {
        skipped.push({ path: rel, reason: "symlink" });
        continue;
      }
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        await visit(full);
        continue;
      }
      if (!e.isFile()) continue;
      if (BINARY_EXT.has(extname(e.name).toLowerCase())) continue;
      if (files.length >= limits.maxFiles || total >= limits.maxTotalBytes) {
        truncated = true;
        return;
      }
      const st = await lstat(full);
      if (st.size > limits.maxFileBytes) {
        skipped.push({ path: rel, reason: `larger than ${limits.maxFileBytes} bytes` });
        continue;
      }
      const fh = await open(full, "r");
      try {
        const buf = Buffer.alloc(st.size);
        await fh.read(buf, 0, st.size, 0);
        if (buf.subarray(0, 1024).includes(0)) {
          skipped.push({ path: rel, reason: "binary" });
          continue;
        }
        total += st.size;
        files.push({ path: rel, size: st.size, content: buf.toString("utf8"), isTest: TEST_PATH.test(rel) });
      } finally {
        await fh.close();
      }
    }
  }
  await visit(root);
  return { files, skipped, truncated };
}

export interface PlaceholderSignal {
  id: string;
  description: string;
  count: number;
  locations: { file: string; line: number; excerpt: string }[];
}

const SIGNALS: { id: string; description: string; re: RegExp }[] = [
  { id: "todo", description: "TODO, FIXME or XXX markers", re: /\b(TODO|FIXME|XXX)\b/ },
  { id: "not-implemented", description: "Code that says it is not implemented", re: /not\s+(yet\s+)?implemented|throw new Error\(\s*['"`]\s*(todo|unimplemented)/i },
  { id: "placeholder-text", description: "Placeholder or lorem ipsum text", re: /lorem ipsum|placeholder text|coming soon|to be implemented|replace (me|this) with/i },
  { id: "mock-or-fake-data", description: "Identifiers named mock, dummy, fake or stub outside test code", re: /\b(mock|dummy|fake|stub)[A-Za-z_]*\s*(=|\(|:)/i },
];

export function findPlaceholderSignals(files: RepoFile[]): PlaceholderSignal[] {
  const out: PlaceholderSignal[] = SIGNALS.map((s) => ({ id: s.id, description: s.description, count: 0, locations: [] }));
  for (const f of files) {
    if (f.isTest) continue;
    const lines = f.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] as string;
      if (line.length > 400) continue;
      SIGNALS.forEach((s, idx) => {
        if (s.re.test(line)) {
          const sig = out[idx] as PlaceholderSignal;
          sig.count++;
          if (sig.locations.length < 5) sig.locations.push({ file: f.path, line: i + 1, excerpt: line.trim().slice(0, 160) });
        }
      });
    }
  }
  return out.filter((s) => s.count > 0);
}

export interface Manifest {
  file: string;
  ecosystem: "npm" | "pip" | "other";
  dependencies: string[];
}

export function readManifests(files: RepoFile[]): Manifest[] {
  const out: Manifest[] = [];
  for (const f of files) {
    const name = f.path.split("/").at(-1) ?? "";
    if (name === "package.json") {
      try {
        const j = JSON.parse(f.content) as Record<string, Record<string, string> | undefined>;
        const deps = Object.keys({ ...(j.dependencies ?? {}), ...(j.devDependencies ?? {}), ...(j.peerDependencies ?? {}), ...(j.optionalDependencies ?? {}) });
        out.push({ file: f.path, ecosystem: "npm", dependencies: deps });
      } catch {
        out.push({ file: f.path, ecosystem: "npm", dependencies: [] });
      }
    } else if (name === "requirements.txt") {
      const deps = f.content
        .split(/\r?\n/)
        .map((l) => l.replace(/#.*/, "").trim())
        .filter(Boolean)
        .map((l) => (/^[A-Za-z0-9_.-]+/.exec(l)?.[0] ?? "").toLowerCase())
        .filter(Boolean);
      out.push({ file: f.path, ecosystem: "pip", dependencies: deps });
    } else if (name === "pyproject.toml") {
      const deps = [...f.content.matchAll(/^\s*"?([A-Za-z0-9_.-]+)\s*(?:[<>=!~\[;]|"|,|$)/gm)].map((m) => (m[1] as string).toLowerCase());
      out.push({ file: f.path, ecosystem: "pip", dependencies: deps });
    }
  }
  return out;
}

export interface RepoAnalysis {
  fileCount: number;
  testFileCount: number;
  totalBytes: number;
  truncated: boolean;
  languages: Record<string, number>;
  manifests: Manifest[];
  topLevel: string[];
  hasCi: boolean;
  hasReadme: boolean;
  placeholderSignals: PlaceholderSignal[];
  skipped: WalkResult["skipped"];
  files: RepoFile[];
}

const LANG: Record<string, string> = { ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript", ".py": "Python", ".go": "Go", ".java": "Java", ".rs": "Rust", ".rb": "Ruby", ".php": "PHP", ".cs": "C#", ".kt": "Kotlin", ".swift": "Swift", ".html": "HTML", ".css": "CSS", ".sql": "SQL" };

export async function analyzeRepo(root: string, limits?: WalkLimits): Promise<RepoAnalysis> {
  const walk = await walkRepo(root, limits);
  const languages: Record<string, number> = {};
  for (const f of walk.files) {
    const lang = LANG[extname(f.path).toLowerCase()];
    if (lang && !f.isTest) languages[lang] = (languages[lang] ?? 0) + 1;
  }
  const top = new Set<string>();
  for (const f of walk.files) top.add(f.path.split("/")[0] as string);
  return {
    fileCount: walk.files.length,
    testFileCount: walk.files.filter((f) => f.isTest).length,
    totalBytes: walk.files.reduce((s, f) => s + f.size, 0),
    truncated: walk.truncated,
    languages,
    manifests: readManifests(walk.files),
    topLevel: [...top].sort().slice(0, 40),
    hasCi: walk.files.some((f) => /^\.github\/workflows\/|^\.gitlab-ci\.yml$|^amplify\.ya?ml$|^buildspec\.ya?ml$/.test(f.path)),
    hasReadme: walk.files.some((f) => /^readme(\.[a-z]+)?$/i.test(f.path)),
    placeholderSignals: findPlaceholderSignals(walk.files),
    skipped: walk.skipped,
    files: walk.files,
  };
}
