import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

/**
 * Storage port. Every call is scoped to an organisation, so isolation is part of the interface
 * and not something a caller can forget. Adapters: in-memory (tests), JSON files (local mode).
 * A Postgres adapter for the Amplify backend implements the same interface.
 */
export interface Store {
  put<T>(orgId: string, collection: string, id: string, value: T): Promise<void>;
  get<T>(orgId: string, collection: string, id: string): Promise<T | undefined>;
  list<T>(orgId: string, collection: string): Promise<T[]>;
  delete(orgId: string, collection: string, id: string): Promise<boolean>;
  /** Removes everything an organisation has stored. Returns how many records were removed. */
  deleteAll(orgId: string): Promise<number>;
}

const SAFE = /^[A-Za-z0-9][A-Za-z0-9_.@-]{0,199}$/;

export function assertSafeKey(kind: string, value: string): void {
  if (!SAFE.test(value) || value.includes("..")) throw new Error(`Unsafe ${kind}: ${JSON.stringify(value).slice(0, 60)}`);
}

export class MemoryStore implements Store {
  private readonly data = new Map<string, string>();
  private key(org: string, col: string, id: string) {
    assertSafeKey("org id", org);
    assertSafeKey("collection", col);
    assertSafeKey("id", id);
    return `${org}/${col}/${id}`;
  }
  async put<T>(org: string, col: string, id: string, value: T) {
    this.data.set(this.key(org, col, id), JSON.stringify(value));
  }
  async get<T>(org: string, col: string, id: string) {
    const v = this.data.get(this.key(org, col, id));
    return v === undefined ? undefined : (JSON.parse(v) as T);
  }
  async list<T>(org: string, col: string) {
    assertSafeKey("org id", org);
    assertSafeKey("collection", col);
    const prefix = `${org}/${col}/`;
    return [...this.data.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => JSON.parse(v) as T);
  }
  async delete(org: string, col: string, id: string) {
    return this.data.delete(this.key(org, col, id));
  }
  async deleteAll(org: string) {
    assertSafeKey("org id", org);
    const prefix = `${org}/`;
    let n = 0;
    for (const k of [...this.data.keys()]) if (k.startsWith(prefix)) { this.data.delete(k); n++; }
    return n;
  }
}

export class FileStore implements Store {
  private readonly base: string;
  constructor(baseDir: string) {
    this.base = resolve(baseDir);
  }
  private path(org: string, col: string, id?: string) {
    assertSafeKey("org id", org);
    assertSafeKey("collection", col);
    if (id !== undefined) assertSafeKey("id", id);
    const p = resolve(this.base, org, col, ...(id !== undefined ? [`${id}.json`] : []));
    if (!p.startsWith(this.base + sep)) throw new Error("Path escapes the store directory.");
    return p;
  }
  async put<T>(org: string, col: string, id: string, value: T) {
    const p = this.path(org, col, id);
    await mkdir(join(p, ".."), { recursive: true });
    await writeFile(p, JSON.stringify(value, null, 2), "utf8");
  }
  async get<T>(org: string, col: string, id: string) {
    try {
      return JSON.parse(await readFile(this.path(org, col, id), "utf8")) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw e;
    }
  }
  async list<T>(org: string, col: string) {
    const dir = this.path(org, col);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const out: T[] = [];
    for (const n of names.filter((x) => x.endsWith(".json"))) out.push(JSON.parse(await readFile(join(dir, n), "utf8")) as T);
    return out;
  }
  async deleteAll(org: string) {
    assertSafeKey("org id", org);
    const dir = resolve(this.base, org);
    if (!dir.startsWith(this.base + sep)) throw new Error("Path escapes the store directory.");
    let count = 0;
    let collections: string[] = [];
    try {
      collections = await readdir(dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return 0;
      throw e;
    }
    for (const col of collections) count += (await this.list(org, col)).length;
    await rm(dir, { recursive: true, force: true });
    return count;
  }
  async delete(org: string, col: string, id: string) {
    try {
      await rm(this.path(org, col, id));
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw e;
    }
  }
}
