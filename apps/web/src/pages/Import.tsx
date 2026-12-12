import { useState } from "react";
import { api, describeError } from "../api";
import { href } from "../router";
import { Field, Notice } from "../ui";

type Format = "csv" | "json" | "markdown" | "text" | "html";
interface Report {
  fileName: string; format: Format; totalRows: number; imported: number;
  skipped: { rowIndex: number; reason: string }[]; warnings: string[]; needsMapping: boolean; availableFields: string[];
}
interface ImportResponse { report: Report; stored: number; flaggedRecords?: number; duplicateGroups: number }

function detectFormat(name: string): Format {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv") return "csv";
  if (ext === "json" || ext === "ndjson" || ext === "jsonl") return "json";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "html" || ext === "htm") return "html";
  return "text";
}

export function ImportPage() {
  const [fileName, setFileName] = useState("");
  const [content, setContent] = useState("");
  const [format, setFormat] = useState<Format>("csv");
  const [sourceName, setSourceName] = useState("");
  const [licenseNote, setLicenseNote] = useState("");
  const [kind, setKind] = useState<"documented_observation" | "hypothesis">("documented_observation");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [statementFields, setStatementFields] = useState<string[]>([]);
  const [titleField, setTitleField] = useState("");
  const [urlField, setUrlField] = useState("");

  async function onFile(f: File | undefined) {
    if (!f) return;
    setResult(null);
    setError(null);
    setFileName(f.name);
    setFormat(detectFormat(f.name));
    setSourceName((s) => s || f.name.replace(/\.[^.]+$/, ""));
    setContent(await f.text());
  }

  async function submit(withProfile: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<ImportResponse>("POST", "/api/imports", {
        fileName: fileName || "pasted.txt", content, format, sourceName, recordKind: kind,
        ...(licenseNote.trim() ? { licenseNote: licenseNote.trim() } : {}),
        ...(withProfile ? { profile: { id: "manual", sourceName, format, statementFields, ...(titleField ? { titleField } : {}), ...(urlField ? { urlField } : {}) } } : {}),
      });
      setResult(res);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const big = content.length > 200_000;
  const canSubmit = content.trim().length > 0 && sourceName.trim().length > 0 && !busy;

  return (
    <div>
      <h1>Import problem data</h1>
      <p className="lede">Bring in a file you downloaded or exported: complaints, problem statements, interview notes. Each record keeps where it came from, so every later claim can be traced to it.</p>

      <form className="card" onSubmit={(e) => { e.preventDefault(); void submit(false); }}>
        <Field label="File" hint="CSV, JSON, Markdown, plain text or saved HTML. Nothing leaves this computer except the model calls you start later.">
          <input type="file" accept=".csv,.json,.ndjson,.jsonl,.md,.markdown,.txt,.html,.htm" onChange={(e) => void onFile(e.target.files?.[0])} />
        </Field>
        {content && (big ? <p className="small muted">Loaded {fileName}: {(content.length / 1000).toFixed(0)} KB (preview hidden for size).</p> : (
          <Field label="Contents" hint="You can edit or paste text here.">
            <textarea value={content} onChange={(e) => setContent(e.target.value)} spellCheck={false} className="mono" />
          </Field>
        ))}
        {!content && (
          <Field label="Or paste text" hint="Use this for a few records. For plain text, separate records with a line of three dashes.">
            <textarea value={content} onChange={(e) => { setContent(e.target.value); setFileName("pasted.txt"); setFormat("text"); }} />
          </Field>
        )}
        <div className="grid2">
          <Field label="Format">
            <select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
              <option value="csv">CSV</option><option value="json">JSON or NDJSON</option><option value="markdown">Markdown</option><option value="text">Plain text</option><option value="html">Saved HTML page</option>
            </select>
          </Field>
          <Field label="Source name" hint="Shown next to every record, for example the tool or site it came from.">
            <input type="text" value={sourceName} onChange={(e) => setSourceName(e.target.value)} />
          </Field>
        </div>
        <Field label="What these records are">
          <label className="check"><input type="radio" name="kind" checked={kind === "documented_observation"} onChange={() => setKind("documented_observation")} />From a source: complaints, posted problem statements, interview records</label>
          <label className="check"><input type="radio" name="kind" checked={kind === "hypothesis"} onChange={() => setKind("hypothesis")} />My own ideas or assumptions (stored as hypotheses, never as evidence)</label>
        </Field>
        <Field label="Terms of use" hint="What the source's terms allow, such as whether AI processing or public display is permitted. Leave blank if you have not checked: it is stored as “unknown”.">
          <textarea value={licenseNote} onChange={(e) => setLicenseNote(e.target.value)} style={{ minHeight: 64 }} />
        </Field>
        <button className="btn" type="submit" disabled={!canSubmit}>{busy ? "Importing…" : "Import"}</button>
      </form>

      {error && <Notice kind="error">{error}</Notice>}

      {result?.report.needsMapping && (
        <form className="card" onSubmit={(e) => { e.preventDefault(); void submit(true); }}>
          <h2>Which fields hold the problem?</h2>
          <p>No column looked like problem text, and guessing would risk importing the wrong thing. Choose the fields.</p>
          <Field label="Problem text (choose one or more)">
            {result.report.availableFields.map((f) => (
              <label className="check" key={f}><input type="checkbox" checked={statementFields.includes(f)} onChange={(e) => setStatementFields((s) => (e.target.checked ? [...s, f] : s.filter((x) => x !== f)))} />{f}</label>
            ))}
          </Field>
          <div className="grid2">
            <Field label="Title field (optional)"><select value={titleField} onChange={(e) => setTitleField(e.target.value)}><option value="">None</option>{result.report.availableFields.map((f) => <option key={f}>{f}</option>)}</select></Field>
            <Field label="Link field (optional)"><select value={urlField} onChange={(e) => setUrlField(e.target.value)}><option value="">None</option>{result.report.availableFields.map((f) => <option key={f}>{f}</option>)}</select></Field>
          </div>
          <button className="btn" type="submit" disabled={statementFields.length === 0 || busy}>Import with these fields</button>
        </form>
      )}

      {result && !result.report.needsMapping && (
        <div className="card" aria-live="polite">
          <h2>Imported {result.stored} of {result.report.totalRows} row(s)</h2>
          <ul>
            <li>{result.duplicateGroups} group(s) of near-duplicate statements (word-overlap match only: the same problem in different words is not detected).</li>
            {result.flaggedRecords ? <li><strong>{result.flaggedRecords} record(s) contain text that reads like instructions to an AI.</strong> They were kept as data and flagged.</li> : null}
            <li>{result.report.skipped.length} row(s) skipped.</li>
          </ul>
          {result.report.warnings.filter((w) => !/reads like instructions/.test(w)).map((w, i) => <Notice key={i} kind="warn">{w}</Notice>)}
          {result.report.skipped.length > 0 && (
            <details><summary>Skipped rows</summary><ul>{result.report.skipped.slice(0, 50).map((s) => <li key={s.rowIndex}>Row {s.rowIndex + 1}: {s.reason}</li>)}</ul></details>
          )}
          <a className="btn" href={href("innovator", "problems")}>Go to problems</a>
        </div>
      )}
    </div>
  );
}
