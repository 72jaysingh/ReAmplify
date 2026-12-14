/**
 * Facts the legal pages need and the code cannot know. Anything in square brackets starting with TODO is a blank
 * the team must fill in. `npm run release:check` refuses to pass while one remains.
 */
export const LEGAL = {
  product: "ReAmplify",
  team: "ZeCode Labs",
  documentVersion: "0.1",
  lastUpdated: "13 December 2026",
  contactEmail: "[TODO: contact email for privacy and legal questions]",
  grievanceOfficer: "[TODO: name and email of the person who handles complaints]",
  address: "[TODO: postal address, or say the project is online only]",
  governingLaw: "[TODO: governing law and the courts that can hear disputes]",
  logRetention: "[TODO: how long hosting logs are kept]",
  /** Set to true only after a qualified lawyer has reviewed these documents. While false, each page says so. */
  reviewedByLawyer: false,
} as const;
