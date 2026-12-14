import { describe, expect, it } from "vitest";
import { structuralFinding } from "./claims.js";
import type { RepoAnalysis, RepoFile } from "./analyze.js";
const file = (path: string, content = "x", isTest = false): RepoFile => ({ path, size: content.length, content, isTest });
const analysis = (files: RepoFile[], truncated = false): RepoAnalysis => ({ fileCount: files.length, testFileCount: files.filter((f) => f.isTest).length, totalBytes: 0, truncated, languages: {}, manifests: [], topLevel: [], hasCi: false, hasReadme: true, placeholderSignals: [], skipped: [], files });
const repo = analysis([file("index.js"), file("index.d.ts"), file("test.js", "x", true), file("readme.md"), file("license"), file(".github/workflows/ci.yml"), file("package.json", "{}")]);
describe("structuralFinding", () => {
  it("answers claims about tests, types, CI, README and licence from the file list, never above partially verified", () => {
    for (const [claim, file] of [["Includes an automated test file.", "test.js"], ["Ships TypeScript type definitions.", "index.d.ts"], ["Has a GitHub Actions workflow.", "ci.yml"], ["Has a README.", "readme.md"], ["Includes a licence.", "license"]] as const) {
      const f = structuralFinding(claim, repo);
      expect(f?.status, claim).toBe("partially_verified");
      expect(f?.detail, claim).toContain(file);
      expect(f?.detail, claim).toMatch(/Static reading does not show/);
    }
  });
  it("reports unverified, not absent, when the files read hold none", () => {
    const f = structuralFinding("Includes unit tests.", analysis([file("index.js")]));
    expect(f?.status).toBe("unverified");
    expect(f?.detail).toMatch(/not proof that it is absent/);
    expect(structuralFinding("Has type definitions.", analysis([file("index.js")]))?.status).toBe("unverified");
    expect(structuralFinding("Includes tests.", analysis([file("index.js")], true))?.detail).toMatch(/some files were not read/);
  });
  it("leaves claims about behaviour to the code reader", () => {
    expect(structuralFinding("Validates values against a JSON Schema.", repo)).toBeNull();
    expect(structuralFinding("Exports a function named isPlainObject.", repo)).toBeNull();
    expect(structuralFinding("Generates unit tests for your code automatically.", repo)).toBeNull();
    expect(structuralFinding("Reaches 95% test coverage.", repo)).toBeNull();
  });
});
import { checkClaimAgainstCode } from "./claims.js";
import type { ModelPort } from "@reamplify/agents";
describe("checkClaimAgainstCode", () => {
  const code = analysis([file("index.js", "export default function slugify(string, options) {\n\treturn string.toLowerCase();\n}"), file("license", "MIT License slugify upload")]);
  const model = (reply: object): ModelPort => ({ id: "fake", generate: async () => ({ text: JSON.stringify(reply), modelId: "fake" }) });
  it("accepts a verbatim quote even when the model names the file by a wrong id", async () => {
    const f = await checkClaimAgainstCode(model({ status: "implemented", fileId: "ce2ef4b8a01abcc2", quote: "export default function slugify(string, options) {", explanation: "x" }), "Converts a string to a slug.", code);
    expect(f.status).toBe("partially_verified");
    expect(f.detail).toContain("index.js");
  });
  it("still refuses a quote that is in none of the files shown", async () => {
    const f = await checkClaimAgainstCode(model({ status: "implemented", fileId: "index.js", quote: "function slugify(input) { upload(input) }", explanation: "x" }), "Converts a string to a slug.", code);
    expect(f.status).toBe("unverified");
  });
  it("never offers licence files as code to read", async () => {
    const f = await checkClaimAgainstCode(model({ status: "not_found", explanation: "x" }), "Uploads files to Amazon S3.", analysis([file("index.js", "export const a = 1;"), file("license", "MIT License. Uploads files to Amazon S3 are not covered.")]));
    expect(f.filesExamined).not.toContain("license");
  });
});