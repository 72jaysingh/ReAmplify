import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Pool } from "pg";
/**
 * Versioned, encrypted secrets for the check workers (table public.probe_secrets). Every save is a new version; delete only marks the
 * current one deleted; restore copies an earlier version forward as a new one, so the history only grows.
 * Encryption: AES-256-GCM with a 32-byte key (PROBES_SECRETS_KEY, 64 hex characters), a fresh 12-byte IV per version.
 */
export interface SecretVersion { version: number; createdAt: string; deletedAt: string | null; meta: Record<string, unknown> }
interface Row { version: number; ciphertext: string; iv: string; tag: string; meta: Record<string, unknown>; createdAt: string; deletedAt: string | null }
export interface SecretRows {
  list(name: string): Promise<Row[]>;
  insert(name: string, r: Row): Promise<void>;
  markDeleted(name: string, version: number, at: string): Promise<void>;
}
export class SecretStore {
  private readonly key: Buffer;
  constructor(private readonly rows: SecretRows, keyHex: string, private readonly now: () => Date = () => new Date()) {
    if (!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error("PROBES_SECRETS_KEY must be 64 hex characters (32 bytes).");
    this.key = Buffer.from(keyHex, "hex");
  }
  private seal(plain: string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.key, iv);
    const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return { ciphertext: ct.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64") };
  }
  private open(r: Row): string {
    const d = createDecipheriv("aes-256-gcm", this.key, Buffer.from(r.iv, "base64"));
    d.setAuthTag(Buffer.from(r.tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(r.ciphertext, "base64")), d.final()]).toString("utf8");
  }
  async versions(name: string): Promise<SecretVersion[]> {
    return (await this.rows.list(name)).sort((a, b) => b.version - a.version).map((r) => ({ version: r.version, createdAt: r.createdAt, deletedAt: r.deletedAt, meta: r.meta }));
  }
  /** The newest version that is not deleted. */
  private async currentRow(name: string): Promise<Row | null> {
    return (await this.rows.list(name)).filter((r) => !r.deletedAt).sort((a, b) => b.version - a.version)[0] ?? null;
  }
  async current(name: string): Promise<{ text: string; version: SecretVersion } | null> {
    const r = await this.currentRow(name);
    return r ? { text: this.open(r), version: { version: r.version, createdAt: r.createdAt, deletedAt: null, meta: r.meta } } : null;
  }
  async save(name: string, text: string, meta: Record<string, unknown>): Promise<SecretVersion> {
    const next = Math.max(0, ...(await this.rows.list(name)).map((r) => r.version)) + 1;
    const row: Row = { version: next, ...this.seal(text), meta, createdAt: this.now().toISOString(), deletedAt: null };
    await this.rows.insert(name, row);
    return { version: next, createdAt: row.createdAt, deletedAt: null, meta };
  }
  /** Marks the current version deleted. The previous version, if any, becomes current. Returns the version deleted. */
  async remove(name: string): Promise<number | null> {
    const r = await this.currentRow(name);
    if (!r) return null;
    await this.rows.markDeleted(name, r.version, this.now().toISOString());
    return r.version;
  }
  /** Copies an earlier version (deleted or not) forward as the newest version. */
  async restore(name: string, version: number): Promise<SecretVersion | null> {
    const r = (await this.rows.list(name)).find((x) => x.version === version);
    if (!r) return null;
    return this.save(name, this.open(r), { ...r.meta, restoredFrom: version });
  }
}
export class MemorySecretRows implements SecretRows {
  private readonly m = new Map<string, Row[]>();
  async list(name: string) { return (this.m.get(name) ?? []).map((r) => ({ ...r })); }
  async insert(name: string, r: Row) { this.m.set(name, [...(this.m.get(name) ?? []), r]); }
  async markDeleted(name: string, version: number, at: string) { const r = (this.m.get(name) ?? []).find((x) => x.version === version); if (r) r.deletedAt = at; }
}
export class PostgresSecretRows implements SecretRows {
  constructor(private readonly pool: () => Promise<Pool>) {}
  async list(name: string): Promise<Row[]> {
    const r = await (await this.pool()).query("select version, ciphertext, iv, tag, meta, created_at, deleted_at from public.probe_secrets where name = $1", [name]);
    return r.rows.map((x: { version: number; ciphertext: string; iv: string; tag: string; meta: Record<string, unknown>; created_at: Date | string; deleted_at: Date | string | null }) => ({ version: x.version, ciphertext: x.ciphertext, iv: x.iv, tag: x.tag, meta: x.meta, createdAt: new Date(x.created_at).toISOString(), deletedAt: x.deleted_at ? new Date(x.deleted_at).toISOString() : null }));
  }
  async insert(name: string, r: Row) {
    await (await this.pool()).query("insert into public.probe_secrets (name, version, ciphertext, iv, tag, meta, created_at) values ($1, $2, $3, $4, $5, $6, $7)", [name, r.version, r.ciphertext, r.iv, r.tag, JSON.stringify(r.meta), r.createdAt]);
  }
  async markDeleted(name: string, version: number, at: string) {
    await (await this.pool()).query("update public.probe_secrets set deleted_at = $3 where name = $1 and version = $2 and deleted_at is null", [name, version, at]);
  }
}
