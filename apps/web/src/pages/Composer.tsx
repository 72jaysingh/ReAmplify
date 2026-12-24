import { useState, type DragEvent } from "react";
import { api, describeError } from "../api";
import { Chip, Field, Notice } from "../ui";
import { extractFromFile, guessPastedFormat, type Format } from "../extract";
interface Report {
  fileName: string; format: Format; totalRows: number; imported: number;
  skipped: { rowIndex: number; reason: string }[]; warnings: string[]; needsMapping: boolean; availableFields: string[];
}
interface ImportResponse { report: Report; stored: number; flaggedRecords?: number; duplicateGroups: number }
/**
 * One place to bring problem statements in: type or paste, or choose (or drop) a Word, PDF, CSV, JSON, Markdown, text or HTML file.
 * The format is detected, so the usual case needs no settings. Source, kind and terms sit under "Settings".
 * The kind choice is two cards because it is the one choice that changes what a record may be used for.
 */
export function Composer({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [format, setFormat] = useState<Format>("text");
  const [note, setNote] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [licenseNote, setLicenseNote] = useState("");
  const [kind, setKind] = useState<"documented_observation" | "hypothesis">("hypothesis");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [fields, setFields] = useState<string[]>([]);
  const [titleField, setTitleField] = useState("");
  const [urlField, setUrlField] = useState("");
  const [dragging, setDragging] = useState(false);
  async function onFile(f: File | undefined) {
    if (!f) return;
    setResult(null);
    setError(null);
    setNote("");
    try {
      const out = await extractFromFile(f);
      setText(out.text);
      setFormat(out.format);
      setFileName(f.name);
      setNote(out.note ?? "");
    } catch (e) {
      setError(describeError(e));
    }
  }
  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    void onFile(e.dataTransfer.files[0]);
  }
  async function submit(withProfile: boolean) {
    setBusy(true);
    setError(null);
    const fmt = fileName ? format : guessPastedFormat(text);
    const source = sourceName.trim() || (fileName ? fileName.replace(/\.[^.]+$/, "") : "Typed or pasted");
    try {
      const res = await api<ImportResponse>("POST", "/api/imports", {
        fileName: fileName || "pasted.txt", content: text, format: fmt, sourceName: source, recordKind: kind,
        ...(licenseNote.trim() ? { licenseNote: licenseNote.trim() } : {}),
        ...(withProfile ? { profile: { id: "manual", sourceName: source, format: fmt, statementFields: fields, ...(titleField ? { titleField } : {}), ...(urlField ? { urlField } : {}) } } : {}),
      });
      setResult(res);
      if (!res.report.needsMapping) {
        setText("");
        setFileName("");
        setNote("");
        onDone();
      }
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }
  const canSubmit = text.trim().length >= 3 && !busy;
  return (
    <div className="composer">
      <form onSubmit={(e) => { e.preventDefault(); void submit(false); }}>
        <div className="cmp-grid">
          <div className="cmp-write">
            <Field label="Your problem statement" hint="Type or paste one problem or many. Separate several with a line of three dashes. A JSON export pasted here is read as JSON.">
              <textarea value={text} onChange={(e) => { setText(e.target.value); if (fileName) setFileName(""); }} rows={9} />
            </Field>
          </div>
          <div className="cmp-side">
            <label className={dragging ? "drop over" : "drop"} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
              <span className="drop-title">Or choose a file</span>
              <input type="file" accept=".docx,.pdf,.csv,.json,.ndjson,.jsonl,.md,.markdown,.txt,.html,.htm" onChange={(e) => void onFile(e.target.files?.[0])} />
              <small>Word (.docx), PDF, CSV, JSON, Markdown, text or saved HTML, up to 10 MB. You can also drop a file here. The file is read in your browser and only its text is sent.</small>
            </label>
            {note && <p className="small muted">{note}</p>}
            <fieldset className="kind">
              <legend>What are these?</legend>
              <label className={kind === "hypothesis" ? "pick on" : "pick"}>
                <input type="radio" name="kind" checked={kind === "hypothesis"} onChange={() => setKind("hypothesis")} />
                <span className="pick-body"><strong>My own idea or assumption.</strong> Kept as a hypothesis, never as evidence.</span>
                <Chip tone="hypothesis">Never evidence</Chip>
              </label>
              <label className={kind === "documented_observation" ? "pick on" : "pick"}>
                <input type="radio" name="kind" checked={kind === "documented_observation"} onChange={() => setKind("documented_observation")} />
                <span className="pick-body"><strong>Records from a source:</strong> complaints, posted problem statements, interview notes.</span>
                <Chip tone="verified">Can back a score</Chip>
              </label>
            </fieldset>
          </div>
        </div>
        <details className="settings">
          <summary>Settings</summary>
          <div className="grid2">
            <Field label="Source name" hint="Shown next to every record. Defaults to the file name.">
              <input type="text" value={sourceName} onChange={(e) => setSourceName(e.target.value)} />
            </Field>
            <Field label="Format" hint="Detected for you. Change it only if the import reads the file wrongly.">
              <select value={fileName ? format : guessPastedFormat(text)} onChange={(e) => { setFormat(e.target.value as Format); if (!fileName) setFileName("pasted.txt"); }}>
                <option value="csv">CSV</option><option value="json">JSON or NDJSON</option><option value="markdown">Markdown</option><option value="text">Plain text</option><option value="html">Saved HTML page</option>
              </select>
            </Field>
          </div>
          <Field label="Terms of use" hint="What the source's terms allow, such as AI processing or public display. Blank is stored as unknown.">
            <textarea value={licenseNote} onChange={(e) => setLicenseNote(e.target.value)} style={{ minHeight: 64 }} />
          </Field>
        </details>
        <div className="cmp-actions">
          <button className="btn" type="submit" disabled={!canSubmit}>{busy ? "Adding…" : "Add to my problems"}</button>
          {fileName ? <span className="small muted">Ready to add: <span className="mono">{fileName}</span></span> : null}
        </div>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
      {result?.report.needsMapping && (
        <form className="mapping" onSubmit={(e) => { e.preventDefault(); void submit(true); }}>
          <h3>Which fields hold the problem?</h3>
          <p>No column looked like problem text, and guessing would risk importing the wrong thing. Choose the fields.</p>
          <Field label="Problem text (choose one or more)">
            {result.report.availableFields.map((f) => (
              <label className="check" key={f}><input type="checkbox" checked={fields.includes(f)} onChange={(e) => setFields((s) => (e.target.checked ? [...s, f] : s.filter((x) => x !== f)))} />{f}</label>
            ))}
          </Field>
          <div className="grid2">
            <Field label="Title field (optional)"><select value={titleField} onChange={(e) => setTitleField(e.target.value)}><option value="">None</option>{result.report.availableFields.map((f) => <option key={f}>{f}</option>)}</select></Field>
            <Field label="Link field (optional)"><select value={urlField} onChange={(e) => setUrlField(e.target.value)}><option value="">None</option>{result.report.availableFields.map((f) => <option key={f}>{f}</option>)}</select></Field>
          </div>
          <button className="btn" type="submit" disabled={fields.length === 0 || busy}>Add with these fields</button>
        </form>
      )}
      {result && !result.report.needsMapping && (
        <div className="import-result" aria-live="polite">
          <p><strong>Added {result.stored} of {result.report.totalRows} row(s).</strong> They appear in the list below.</p>
          <ul className="small">
            <li>{result.duplicateGroups} group(s) of near-duplicate statements (word-overlap match only: the same problem in different words is not detected).</li>
            {result.flaggedRecords ? <li><strong>{result.flaggedRecords} record(s) contain text that reads like instructions to an AI.</strong> They were kept as data and flagged.</li> : null}
            <li>{result.report.skipped.length} row(s) skipped.</li>
          </ul>
          {result.report.warnings.filter((w) => !/reads like instructions/.test(w)).map((w, i) => <Notice key={i} kind="warn">{w}</Notice>)}
          {result.report.skipped.length > 0 && (
            <details><summary>Skipped rows</summary><ul>{result.report.skipped.slice(0, 50).map((s) => <li key={s.rowIndex}>Row {s.rowIndex + 1}: {s.reason}</li>)}</ul></details>
          )}
        </div>
      )}
    </div>
  );
}
