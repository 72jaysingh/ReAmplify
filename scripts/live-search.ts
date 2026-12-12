// Live check of web search with the key from .env, then a real page fetch of the first result.
// Prints titles and URLs only. The key is never printed. Costs one Tavily credit.  Run: npx tsx scripts/live-search.ts
import { TavilySearch } from "@reamplify/agents";
import { fetchPublicPage } from "@reamplify/ingest";

try {
  process.loadEnvFile(".env");
} catch {
  console.log("(no .env file found: using keyless mode)");
}
const key = process.env.TAVILY_API_KEY;
const search = new TavilySearch(key ? { apiKey: key } : {});
console.log(`mode: ${search.mode}`);

const results = await search.search("freelancers late invoice payment reminders software problem", 5);
console.log(`results: ${results.length}`);
for (const r of results) console.log(` - ${r.title.slice(0, 70)} | ${r.url}`);

for (const r of results.slice(0, 3)) {
  try {
    const raw = await fetchPublicPage(r.url, { minIntervalMs: 0 });
    console.log(`fetched OK  ${new URL(r.url).host}: ${(raw.fields.text ?? "").length} chars, license note: ${raw.licenseNote}`);
  } catch (e) {
    console.log(`fetch refused ${new URL(r.url).host}: ${(e as Error).message}`);
  }
}
