import { describe, expect, it } from "vitest";
import { independentOnly, problemExcerpt, toLibraryItem } from "./libraryItems.js";
const entry = (description: string) => ({ id: "abc", title: "T", authorName: "Someone", authorAlias: null, categories: ["social-good"], tags: [], githubUrl: null, liveUrl: null, videoUrl: null, projectUrl: "https://builder.aws.com/project/abc", description, publishedAt: "2026-12-10T00:00:00Z", updatedAt: null });
describe("problemExcerpt", () => {
  it("takes the section headed The problem, without its subtitle or links", () => {
    const d = "![x](a.png)\n## Intro\nHello there, this is an intro paragraph that is long enough to count as text.\n## The problem: prize pools lie\nEvery hackathon page leads with the [prize pool](http://x). It never leads with the number of valid submissions you face.\n## The solution\nWe built it.";
    expect(problemExcerpt(d)).toBe("Every hackathon page leads with the prize pool. It never leads with the number of valid submissions you face.");
  });
  it("falls back to the first real paragraph", () => {
    expect(problemExcerpt("# Title\n\nShort.\n\nSmall shops lose hours every week matching supplier invoices to orders by hand, and nobody checks the totals.")).toContain("Small shops lose hours");
  });
  it("shortens a long section at a sentence end", () => {
    const long = "## Problem\n" + "This is a sentence about a real problem people have. ".repeat(40);
    const out = problemExcerpt(long);
    expect(out.length).toBeLessThanOrEqual(600);
    expect(out.endsWith(".")).toBe(true);
  });
  it("returns nothing for an empty write-up", () => { expect(problemExcerpt("")).toBe(""); });
});
describe("toLibraryItem", () => {
  it("files the problem under livelab with a link, no author and no engagement", async () => {
    const i = await toLibraryItem(entry("## The problem\nPeople forget to renew licences and pay late fees because reminders live in five different places."), "2026-12-30T00:00:00Z");
    expect(i).toMatchObject({ id: "livelab:abc", source: "livelab", url: "https://builder.aws.com/project/abc", signals: {}, tags: ["social-good"] });
    expect(JSON.stringify(i)).not.toContain("Someone");
  });
  it("skips an entry with no problem text", async () => { expect(await toLibraryItem(entry("hi"), "2026-12-30T00:00:00Z")).toBeNull(); });
});
describe("independentOnly", () => {
  it("drops the Live Lab's own entries from evidence", () => { expect(independentOnly([{ source: "livelab" }, { source: "github" }])).toEqual([{ source: "github" }]); });
});