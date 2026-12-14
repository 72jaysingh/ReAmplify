import { href } from "../router";
import { LEGAL } from "./config";
import { LegalDoc, Sec } from "./Legal";

export function AiUsePage() {
  return (
    <LegalDoc
      title="How AI results work"
      summary={`${LEGAL.product} uses AI models to read evidence and propose scores. This page says what the AI does, what checks surround it, and where results can be wrong. Read it before you rely on a result.`}
    >
      <Sec id="rule" title="The rule">
        <p><strong>Do not use a result directly.</strong> AI can be wrong, and so can the sources it reads. Check the quoted sources, use your own judgement, and let a person decide. {LEGAL.product} gives recommendations. It does not make decisions.</p>
      </Sec>

      <Sec id="does" title="What the AI does">
        <ul>
          <li>Four AI roles (research, market, technical and skeptic) read the sources you gave it, and the pages found if you opted in to web search, and report findings with quotes.</li>
          <li>An assessor proposes a score for each criterion from those quotes, or says the evidence is not enough.</li>
          <li>The models used are Amazon Nova models through Amazon Bedrock. A fallback to another model may be configured when you run the software yourself.</li>
        </ul>
      </Sec>

      <Sec id="checks" title="The checks around it">
        <table>
          <thead><tr><th>Check</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td data-label="Check"><strong>Verified quotes</strong></td><td data-label="What it does">A finding counts as evidence only if its quote appears word for word in the source it cites. Anything else is dropped and listed.</td></tr>
            <tr><td data-label="Check"><strong>Unknown stays unknown</strong></td><td data-label="What it does">A criterion with no valid evidence is shown as unknown, never as zero and never as a guess. Results show a lowest and a highest possible score.</td></tr>
            <tr><td data-label="Check"><strong>Hypotheses are not evidence</strong></td><td data-label="What it does">The AI's own reasoning is labelled and can never back a score.</td></tr>
            <tr><td data-label="Check"><strong>Independent evidence</strong></td><td data-label="What it does">For criteria about the real world, a submission's own documents cannot prove themselves.</td></tr>
            <tr><td data-label="Check"><strong>The verdict is computed, not asked for</strong></td><td data-label="What it does">A rubric engine turns the checked evidence into the ruling. A model cannot set it.</td></tr>
            <tr><td data-label="Check"><strong>Untrusted input</strong></td><td data-label="What it does">Imported text, pages, documents and code are treated as data. Text that tries to instruct the AI is flagged and ignored.</td></tr>
            <tr><td data-label="Check"><strong>A person decides</strong></td><td data-label="What it does">Recommendations are never final. A named person records the decision and the reason. Overrides are marked, and appeals are recorded.</td></tr>
          </tbody>
        </table>
      </Sec>

      <Sec id="limits" title="Where results can still be wrong">
        <ul>
          <li><strong>A true quote is not a true claim.</strong> A verified quote proves what a page says. Pages found by web search are often written by companies that sell something.</li>
          <li><strong>Missing sources.</strong> If relevant evidence was not imported or found, the result cannot account for it. Market demand and originality cannot be established with certainty by automation.</li>
          <li><strong>Reading is not running.</strong> Checking code by reading it can show that matching code exists. It does not show that the code works. Technology use is rated by the strongest evidence found, and reading code can reach “integrated” at most.</li>
          <li><strong>Model mistakes and bias.</strong> Models can misread, overlook, or favour certain wording, languages or styles. We try to reduce this with the checks above and by not rewarding polish over substance, but we cannot remove it.</li>
          <li><strong>Similar problems are not always matched.</strong> Duplicate detection compares words. The same problem written in different words may not be grouped.</li>
          <li><strong>Reliability is not yet validated.</strong> Agreement with human reviewers has not been measured. Do not treat results as proven accurate.</li>
        </ul>
      </Sec>

      <Sec id="data" title="What happens to your data">
        <p>The text being analysed is sent to Amazon Bedrock. If you opt in to web search, up to the first 200 characters of the problem, with personal data removed where we can recognise it, is sent to Tavily. Details and retention are in the <a href={href("legal", "privacy")}>Privacy policy</a>. We do not use your content to train models.</p>
      </Sec>

      <Sec id="challenge" title="Challenging a result">
        <p>Every result lists its sources and the rubric version it used. If you disagree, open the quoted source, change the rubric or add evidence and run it again, or ask for a review. If you are a participant in a competition, ask the organiser for a human review and use the appeal route they provide. Complaints about the service: {LEGAL.grievanceOfficer}.</p>
      </Sec>
    </LegalDoc>
  );
}
