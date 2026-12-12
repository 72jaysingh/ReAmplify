import Papa from "papaparse";
import { parse as parseHtmlDoc } from "node-html-parser";
import type { SourceFormat } from "./types.js";

export type Row = Record<string, string>;

export interface ParsedFile {
  rows: Row[];
  warnings: string[];
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(stringify).filter(Boolean).join("; ");
  return JSON.stringify(value);
}

export function parseCsv(content: string): ParsedFile {
  const warnings: string[] = [];
  const result = Papa.parse<Record<string, unknown>>(content.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const singleColumn = (result.meta.fields?.length ?? 0) <= 1;
  for (const e of result.errors) {
    // A one-column file has no delimiter to detect. That is not a problem with the file.
    if (e.code === "UndetectableDelimiter" && singleColumn) continue;
    warnings.push(`CSV row ${e.row ?? "?"}: ${e.message}`);
  }
  const rows = result.data.map((r) => {
    const row: Row = {};
    for (const [k, v] of Object.entries(r)) if (k) row[k] = stringify(v);
    return row;
  });
  return { rows, warnings };
}

function getPath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, value);
}

export function parseJson(content: string, jsonPath?: string): ParsedFile {
  const warnings: string[] = [];
  const text = content.replace(/^\uFEFF/, "").trim();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // Newline-delimited JSON
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    try {
      data = lines.map((l) => JSON.parse(l));
      warnings.push("Parsed as newline-delimited JSON.");
    } catch (e) {
      throw new Error(`Not valid JSON or NDJSON: ${(e as Error).message}`);
    }
  }
  let array: unknown = jsonPath ? getPath(data, jsonPath) : data;
  if (!Array.isArray(array) && array && typeof array === "object") {
    const arrays = Object.entries(array as Record<string, unknown>).filter(([, v]) => Array.isArray(v));
    if (arrays.length === 1) {
      array = arrays[0]?.[1];
      warnings.push(`Records found under key '${arrays[0]?.[0]}'.`);
    } else {
      array = [array];
      warnings.push("JSON is a single object. Treated as one record.");
    }
  }
  if (!Array.isArray(array)) throw new Error(jsonPath ? `No array at '${jsonPath}'.` : "JSON has no array of records.");
  const rows = array.map((item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const row: Row = {};
      for (const [k, v] of Object.entries(item as Record<string, unknown>)) row[k] = stringify(v);
      return row;
    }
    return { text: stringify(item) };
  });
  return { rows, warnings };
}

/** Splits on level 1 and 2 headings. Text before the first heading becomes its own record. */
export function parseMarkdown(content: string): ParsedFile {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  const rows: Row[] = [];
  let title = "";
  let body: string[] = [];
  const flush = () => {
    const text = body.join("\n").trim();
    if (title || text) rows.push({ title, text });
    body = [];
  };
  for (const line of lines) {
    const m = /^(#{1,2})\s+(.*)$/.exec(line);
    if (m) {
      flush();
      title = (m[2] ?? "").trim();
    } else body.push(line);
  }
  flush();
  const warnings = rows.length > 1 ? [] : ["No level 1 or 2 headings found. Whole file treated as one record."];
  return { rows, warnings };
}

/** Splits on lines of `---` or on two or more blank lines. Heuristic: a different layout needs a profile or manual splitting. */
export function parseText(content: string): ParsedFile {
  const blocks = content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n\s*---+\s*\r?\n|(?:\r?\n){3,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const warnings = blocks.length > 1 ? ["Split into records on '---' lines or blank-line gaps. Check the count."] : [];
  return { rows: blocks.map((text) => ({ text })), warnings };
}

/** A saved web page becomes one record: its title and visible text. */
export function parseHtml(content: string): ParsedFile {
  const root = parseHtmlDoc(content);
  for (const el of root.querySelectorAll("script, style, noscript, template")) el.remove();
  const title = (root.querySelector("title")?.text ?? root.querySelector("h1")?.text ?? "").trim();
  const text = root.structuredText.replace(/\n{3,}/g, "\n\n").trim();
  return { rows: text ? [{ title, text }] : [], warnings: ["HTML treated as one document. Split it manually if it lists many items."] };
}

export function parseByFormat(format: SourceFormat, content: string, jsonPath?: string): ParsedFile {
  switch (format) {
    case "csv":
      return parseCsv(content);
    case "json":
      return parseJson(content, jsonPath);
    case "markdown":
      return parseMarkdown(content);
    case "text":
      return parseText(content);
    case "html":
      return parseHtml(content);
  }
}
