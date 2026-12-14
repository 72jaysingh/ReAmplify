/**
 * Turns a chosen file into text the importer understands. Word and PDF readers are loaded only when such a file is chosen,
 * so the first page load does not pay for them. Everything runs in the browser: the file itself is never uploaded.
 */
export type Format = "csv" | "json" | "markdown" | "text" | "html";
export interface Extracted { text: string; format: Format; note?: string }
const MAX_BYTES = 10 * 1024 * 1024;
export function detectFormat(name: string): Format {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv") return "csv";
  if (ext === "json" || ext === "ndjson" || ext === "jsonl") return "json";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "html" || ext === "htm") return "html";
  return "text";
}
/** Pasted text: treat it as JSON only when it parses as JSON, otherwise as plain text. */
export function guessPastedFormat(text: string): Format {
  const t = text.trim();
  if (t.startsWith("[") || t.startsWith("{")) {
    try {
      JSON.parse(t);
      return "json";
    } catch {
      return "text";
    }
  }
  return "text";
}
export async function extractFromFile(file: File): Promise<Extracted> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 10 MB. Split it or paste the part you need.`);
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "docx") {
    const mammoth = await import("mammoth/mammoth.browser");
    const out = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    if (!out.value.trim()) throw new Error("No text was found in this Word file.");
    return { text: out.value, format: "text", note: "Text read from the Word file. Tables and images are not read." };
  }
  if (ext === "doc") throw new Error("Old .doc files cannot be read. Save it as .docx, or copy the text and paste it.");
  if (ext === "pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.min.mjs");
    const worker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " ").trim());
    }
    const text = pages.filter(Boolean).join("\n\n");
    if (!text.trim()) throw new Error("No text was found in this PDF. It may be a scan of images, which this tool cannot read.");
    return { text, format: "text", note: "Text read from the PDF. Scanned pages without a text layer are not read." };
  }
  return { text: await file.text(), format: detectFormat(file.name) };
}