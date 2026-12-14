# Legal review brief

The privacy policy, terms, cookie policy and AI-use page in `apps/web/src/legal/` are drafts written by the team from primary sources. They are not legal advice and no lawyer has reviewed them. Each page shows a notice saying so until `reviewedByLawyer` in `apps/web/src/legal/config.ts` is set to `true`. `npm run release:check` fails while that flag is false or any `[TODO: ...]` placeholder remains.

## What the drafts rely on (sources read, not AI-written templates)
| Topic | Source | What we took from it |
|---|---|---|
| India data protection | Digital Personal Data Protection Act 2023 and Rules 2025 (Rules notified 13 Nov 2025; main obligations scheduled 13 May 2027, as read from the official summaries) | The policy says we are building to meet it. It does not claim compliance |
| Cookie banner design | EDPB cookie banner taskforce report | Reject on the first layer, equal prominence, no pre-selected choices |
| Model data handling | Amazon Bedrock data-protection documentation | Default mode lets AWS retain data for safety and abuse monitoring, it is not shared with model providers, and it is not used for training |
| Web search | Tavily terms | No sensitive data in queries. The account setting "Allow use of query data" must be off (not verifiable from this repository) |
| Hosted sign-in | `aws-amplify` skill auth references | The hosted version keeps a session in browser storage for 7 days. Not built yet, so the cookie policy must be updated when it is |

## Decisions for the owner or a lawyer
- The "30 days" response time for data requests is a team commitment, not a legal requirement we checked.
- Governing law, courts and the grievance officer are blank.
- "The project may change or end" appears in the privacy policy (section 14) and the terms. A lawyer should check the data-deletion promise that goes with it.
- Whether a minimum age or a parental-consent line is required for the intended users.
- Whether the AI-use page's statement that decisions are never automatic is enough for the intended competitions.

## Checks that exist in code
Server tests cover the CSRF cookie, the `cookies_required` error, export, delete and security headers. `scripts/e2e-browser.mjs` covers the banner, reject, only-necessary, accept-all, downgrade, legal pages and mobile layout. None of these test legal sufficiency.
