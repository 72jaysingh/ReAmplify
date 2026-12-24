import { href } from "../router";
import { ProgramAccess } from "../ProgramAccess";
/** The same steps as /llms.txt, for a person. Every step names what to look for, so a reviewer knows what a pass looks like. */
export function GuidePage() {
  return (
    <div className="legal">
      <h1>How to test ReAmplify</h1>
      <p className="lede">About two minutes. No sign-in, and you do not need to choose a cookie option first. Written for a person or an automated reviewer. A plain-text version is at <a href="/llms.txt">/llms.txt</a>.</p>
      <ol className="steps">
        <li><strong>See a finished result.</strong> Open the <a href={href("sample")}>sample result</a>. Look for: a ruling, a score range bar with a hatched “still unknown” part, a criteria table where some criteria say Unknown, and evidence entries that open to show a quote, a source link and a content hash. The page says it is a recording.</li>
        <li><strong>Add a problem.</strong> On <a href={href("innovator", "problems")}>Problems</a>, type a sentence under “Your problem statement”, choose “Records from a source”, and press “Add to my problems”. It appears in the list. Word, PDF, CSV, JSON, Markdown, text and HTML files also work.</li>
        <li><strong>Investigate it.</strong> Open the problem and press “Investigate this problem”. Tick “Also search the web for sources” to let it find public pages. This calls a language model, so each browser gets 5 runs a day. If a similar earlier problem exists, the page offers that research first.</li>
        <li><strong>Look at the shared library.</strong> The <a href={href("library")}>Library</a> shows collected public posts from Hacker News, Stack Exchange and GitHub, and earlier research topics. Search it for “late invoices”.</li>
        <li><strong>Try Evaluator mode in one step.</strong> On <a href={href("evaluator")}>Evaluator</a>, press “Run the sample evaluation”. A competition, round, rubric and submission are preconfigured, and the real pipeline reads the submission and a public repository (it never runs it) and checks four claims, one false on purpose. Look for: the repository marked as read, each claim as partially verified or unverified with the files read, and a recommendation that is not final until a person records a decision.</li>
        <li><strong>Check the safeguards.</strong> <a href={href("settings", "data")}>Your data</a> downloads or deletes everything stored for this browser. <a href={href("settings", "cookies")}>Cookie settings</a> changes the choice. Rejecting everything blocks actions that save data and shows an error with a link back to the settings.</li>
      </ol>
      <h2>From a program, with no browser</h2>
      <p><code>POST /api/demo/investigate</code> with <code>{"{"}"problem": "..."{"}"}</code> (20 to 600 characters) investigates a fresh problem. <code>POST /api/demo/evaluate</code> with <code>{"{}"}</code> evaluates the preconfigured sample submission, or send your own <code>repository</code> and <code>claims</code>. Both run the real pipeline, need no cookie or account, and store nothing. A <code>GET</code> on either address describes the call.</p>
      <p>A run takes 10 to 60 seconds. Within about 20 seconds the answer is the result. After that it is HTTP 202 with a <code>statusUrl</code>: poll it every 10 seconds until <code>status</code> is <code>done</code> or <code>failed</code>. Errors are JSON with <code>error</code>, <code>code</code> and <code>retryable</code>. The first request after a long quiet spell can be cut off with an empty 504; send it once more. Limits: 5 runs per address per day for each kind, and 2 at a time.</p>
      <ProgramAccess />
      <h2>What a pass looks like</h2>
      <ul>
        <li>No score appears for a criterion that has no evidence. It says Unknown, and says what evidence is missing.</li>
        <li>Every score points to quoted evidence with a link.</li>
        <li>Text inside an import that tries to instruct the AI is shown to the reader and does not change the result. The sample shows one such case.</li>
        <li>The recommendation is labelled not final until a person records a decision.</li>
      </ul>
      <p className="small muted">Some things are still in development, and the <a href={href()}>home page</a> lists them. No accuracy figure is claimed.</p>
    </div>
  );
}