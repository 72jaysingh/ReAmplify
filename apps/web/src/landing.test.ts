import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The home page quotes numbers from the recorded sample review. They are typed into the page, so this test reads both
 * and fails when the sample is re-recorded without the page being updated. A quoted excerpt must also exist in the sample.
 */
const page = readFileSync(new URL("./landing/landing.html", import.meta.url), "utf8");
const raw = readFileSync(new URL("../../server/src/samples/sample-dossier.json", import.meta.url), "utf8");
const sample = JSON.parse(raw) as {
  sources: unknown[];
  evidence: unknown[];
  droppedFindings: unknown[];
  assessments: unknown[];
  result: { lowerBound: number; upperBound: number; unknownWeight: number; criteria: { status: string }[]; verdict: string };
};
const text = page.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("home page numbers match the recorded sample", () => {
  it("score range and unresolved points", () => {
    expect(text).toContain(`${sample.result.lowerBound}–${sample.result.upperBound}`);
    expect(text).toContain(`${sample.result.unknownWeight} unresolved`);
    expect(text).toContain(`${sample.result.lowerBound} supported`);
  });

  it("criteria with evidence", () => {
    const withEvidence = sample.result.criteria.filter((c) => c.status !== "unknown").length;
    expect(text).toContain(`${withEvidence} of ${sample.result.criteria.length}`);
  });

  it("source, evidence and dropped-finding counts", () => {
    expect(text).toContain(`${sample.sources.length} sources`);
    expect(text).toContain(`${sample.evidence.length} evidence items`);
    expect(text).toContain(`${sample.droppedFindings.length} findings dropped`);
  });

  it("the verdict is described as needing further investigation", () => {
    expect(sample.result.verdict).toBe("Requires further investigation");
    expect(text).toMatch(/needs further investigation|Investigate further/);
  });
});

describe("home page content that must stay true", () => {
  it("quotes only excerpts that exist in the sample", () => {
    const script = readFileSync(new URL("../public/landing/landing-effects.js", import.meta.url), "utf8");
    const quotes = [...script.matchAll(/\['“([^'”]+)”'/g)].map((m) => m[1]!);
    expect(quotes.length).toBeGreaterThanOrEqual(2);
    for (const q of quotes) expect(raw).toContain(q.slice(0, 60));
  });

  it("does not call sign-in or database storage planned", () => {
    expect(text).not.toMatch(/sign-in and database storage/i);
    expect(text).toContain("No sign-in required");
  });

  it("has no cookie links, since the site sets no cookie", () => {
    expect(text.toLowerCase()).not.toContain("cookie");
  });

  it("every in-page anchor scrolls instead of changing the route", () => {
    expect(page).not.toMatch(/<a [^>]*href="#[^/"]/);
  });
});
