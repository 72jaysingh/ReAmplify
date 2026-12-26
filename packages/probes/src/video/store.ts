import { renameSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { ChangeEvent, StoredFrame } from "./frames.js";
import type { TextSpan } from "./text.js";
/**
 * The evidence index of one video: frames, text spans (speech and screen text) and change events, in one SQLite file with full-text
 * search (FTS5, BM25 ranking). It is built once, closed, and then only read: a rubric change searches it again without decoding the video.
 */
export class EvidenceIndex {
  private constructor(private readonly db: DatabaseSync) {}
  /** Builds into a temporary file and moves it into place when complete, so a crash never leaves a half-built index and a rerun replaces the old one. */
  static build(path: string, frames: StoredFrame[], spans: TextSpan[], changes: ChangeEvent[]): EvidenceIndex {
    const tmp = `${path}.building-${process.pid}`;
    rmSync(tmp, { force: true });
    const db = new DatabaseSync(tmp);
    db.exec(`
      create table frames (id text primary key, time_ms integer not null, path text not null, sha256 text not null, selection_reason text, same_as text);
      create table changes (id text primary key, start_ms integer not null, end_ms integer not null, type text not null, before_frame integer, after_frame integer, box text);
      create virtual table spans using fts5(span_id unindexed, source unindexed, start_ms unindexed, end_ms unindexed, frame_id unindexed, confidence unindexed, text, tokenize = 'porter unicode61');
    `);
    db.exec("begin");
    const f = db.prepare("insert into frames values (?, ?, ?, ?, ?, ?)");
    for (const x of frames) f.run(x.id, x.timeMs, x.path, x.sha256, x.selectionReason, x.sameAs ?? null);
    const c = db.prepare("insert into changes values (?, ?, ?, ?, ?, ?, ?)");
    for (const x of changes) c.run(x.id, x.startMs, x.endMs, x.type, x.beforeIndex, x.afterIndex, x.changedBox ? JSON.stringify(x.changedBox) : null);
    const s = db.prepare("insert into spans values (?, ?, ?, ?, ?, ?, ?)");
    for (const x of spans) s.run(x.id, x.source, x.startMs, x.endMs, x.frameId ?? null, x.confidence, x.text);
    db.exec("commit");
    db.close();
    rmSync(path, { force: true });
    renameSync(tmp, path);
    return EvidenceIndex.open(path);
  }
  static open(path: string): EvidenceIndex {
    return new EvidenceIndex(new DatabaseSync(path, { readOnly: true }));
  }
  /** Spans matching any of the words, best BM25 first. Words are quoted, so text in the video cannot inject search syntax. */
  search(words: string[], limit = 40): { spanId: string; rank: number }[] {
    const terms = [...new Set(words.map((w) => w.replace(/"/g, "").trim()).filter((w) => w.length > 1))];
    if (!terms.length) return [];
    const q = terms.map((w) => `"${w}"`).join(" OR ");
    return (this.db.prepare("select span_id as spanId, bm25(spans) as score from spans where spans match ? order by score limit ?").all(q, limit) as { spanId: string; score: number }[]).map((r, i) => ({ spanId: r.spanId, rank: i + 1 }));
  }
  close(): void {
    this.db.close();
  }
}
