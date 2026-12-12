# Pending: items that need you

Blocking decisions are in `docs/PLAN.md` section 1 (D1 to D4). This file lists the rest.

## Data to provide
- [ ] One real sample export from each source, saved to `data/imports/` (git-ignored): BigIdeasDB, PainOnSocial, Smart India Hackathon problem statements, Y Combinator requests. Needed for Phase 2.
- [ ] Your own past problem-discovery records, split into problems you judged genuine and problems you rejected because a solution already existed. This is the ground truth for Phase 3 and Phase 10. Without it, "accuracy" cannot be measured.
- [ ] Terms check: may exported data from each tool be processed by AI and shown in a public demo? Record the answer per source here.

## Machine and account
- [ ] Upgrade AWS CLI v2 (installed 2.34.25 has no `amplifygen3` command). Required only if D1 selects Gen 3.
- [ ] Install Docker Desktop or Finch. Required only if D1 selects Gen 3.
- [ ] Choose a monthly budget alert threshold for the AWS account.
- [ ] Confirm the target AWS profile and region. Current default is region `us-east-1`. Several profiles exist on this machine, and the default identity has administrator access.
- [ ] Confirm Bedrock model access for the models used in Phase 3.

## Product
- [ ] Design direction for `DESIGN.md`: reference sites, mood, colours, or "propose three options".
- [ ] Final product name (D4).
- [ ] Judging criteria for the hackathon, if published. They decide how much weight Phase 9 deserves.
- [ ] One hackathon organiser or accelerator reviewer willing to describe their evaluation process. Evaluator-side pain has no firsthand evidence yet.

## Added during the build
- [ ] Web search provider and key (for example a free-tier search API). Without it the Research, Market and Technical agents can only read your imported records and pages you supply, so criteria such as software solvability stay unknown. The port exists (WebSearchPort). Verify the provider's current terms before wiring it.
- [ ] Submit Anthropic's use-case form for this AWS account. Claude models on Bedrock currently fail with "use case details have not been submitted". Only Amazon Nova models respond today (Nova 2 Lite, Nova Pro, Nova Lite). Order in the chain is a placeholder: nothing has been benchmarked.
- [ ] Approve or replace the provisional design in DESIGN.md.
- [ ] Confirm the rubric thresholds (qualify, reject, minimum coverage). The proposal gives criteria and weights only.
- [ ] Hand-labelled sample of near-duplicate problems, to tune the 0.8 similarity threshold.
- [ ] Decide how organisers' sponsor-technology rules are supplied (custom detection specs exist in code but have no UI).
- [ ] D1 to D4 in docs/PLAN.md section 1 are still open. Deployment (Phase 5) and the destroy script (Phase 10) wait on D1.

## Updated after reading the official hackathon rules
- [x] D1 and D2 are resolved (see docs/PLAN.md and docs/SUBMISSION_CHECKLIST.md).
- [ ] Run the signed AWS CLI installer once, in an administrator PowerShell (the Amplify skill and `aws amplifygen3` need a newer CLI than 2.34.25). Command is in the build notes.
- [ ] Pick ONE category tag for the submission.
- [ ] PainOnSocial and BigIdeasDB: say whether you have accounts. If yes, one export from each. If not, they are skipped.
- [ ] Approve the proposed scope cut (D3).
- [ ] Web search needs nothing yet: the Tavily adapter will start in keyless mode. An API key goes in `.env` as `TAVILY_API_KEY` only if the free limit is reached. Never paste keys in chat.
- Not needed now: Docker (only for running the Amplify backend on this computer), the Anthropic use-case form (Nova models work).