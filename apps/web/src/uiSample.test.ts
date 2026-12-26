import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// The Sample page (ported from the owner's UI export) states the recorded run's numbers in its text. Its scores and evidence come from
// the recording at run time (GET /api/sample/dossier). This test fails when the recording and the text no longer agree.
const dossier = JSON.parse(readFileSync(new URL("../../server/src/samples/sample-dossier.json", import.meta.url), "utf8"));
const html = readFileSync(new URL("./ui-pages/sample.html", import.meta.url), "utf8");
const r = dossier.result;
describe("Sample page text matches the recorded dossier", () => {
  it("states the recorded score range, coverage and counts", () => {
    expect(html).toContain(`<div>${r.lowerBound}<span>–</span>${r.upperBound}</div>`);
    expect(html).toContain(`<b>${Math.round(r.coverage * 100)}%</b>Rubric coverage`);
    const scored = r.criteria.filter((c: { status: string }) => c.status === "scored").length;
    expect(html).toContain(`<b>${scored} <small>/ ${r.criteria.length}</small></b>Scored criteria`);
    expect(html).toContain(`<b>${dossier.evidence.length}</b>Evidence items`);
    expect(html).toContain(`<b>${dossier.sources.length}</b>Sources read`);
    expect(html).toContain(`Excluded findings <small>${dossier.droppedFindings.length}</small>`);
    expect(html).toContain(`<strong>${r.verdict}</strong>`);
  });
  it("names the two unknown criteria the What-if sliders change, with their weights", () => {
    const unknown = r.criteria.filter((c: { status: string }) => c.status === "unknown");
    expect(unknown.map((c: { name: string; weight: number }) => `${c.name} · ${c.weight} points`)).toEqual(["External independence · 10 points", "Global applicability · 5 points"]);
    expect(html).toContain(`Qualify at ${r.thresholds.qualify}`);
    expect(html).toContain(`Reject below ${r.thresholds.reject}`);
  });
});
