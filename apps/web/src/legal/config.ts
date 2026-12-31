/**
 * Facts the legal pages need and the code cannot know. Anything in square brackets starting with TODO is a blank
 * the team must fill in. `npm run release:check` refuses to pass while one remains.
 */
export const LEGAL = {
  product: "ReAmplify",
  team: "ZeCode Labs",
  documentVersion: "0.1",
  lastUpdated: "31 December 2026",
  contactEmail: "jayom5797@gmail.com",
  grievanceOfficer: "Jay Singh, ZeCode Labs, jayom5797@gmail.com",
  address: "ReAmplify is online only and has no postal address",
  governingLaw: "These terms are governed by the laws of India. The courts at Mumbai, Maharashtra can hear disputes.",
  logRetention: "up to 30 days",
  /** Set to true only after a qualified lawyer has reviewed these documents. While false, each page says so. */
  reviewedByLawyer: false,
} as const;
