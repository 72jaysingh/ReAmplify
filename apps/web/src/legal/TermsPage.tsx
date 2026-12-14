import { href } from "../router";
import { LEGAL } from "./config";
import { LegalDoc, Sec } from "./Legal";

export function TermsPage() {
  return (
    <LegalDoc
      title="Terms and conditions"
      summary={`These terms apply when you use the hosted ${LEGAL.product} service run by ${LEGAL.team}. Please read them. By using the service you agree to them. If you run ${LEGAL.product} yourself from the source code, the software licence in section 9 applies instead.`}
    >
      <Sec id="service" title="What the service is">
        <p>{LEGAL.product} helps people decide whether a problem is worth solving (Innovator Mode) and helps organisers review competition submissions (Evaluator Mode). It collects evidence, asks AI models to analyse it, and shows results with their sources and uncertainty.</p>
        <p>It is a decision-support tool. It gives recommendations. It does not make decisions, and a named person is responsible for every decision. It does not give legal, financial, professional or admissions advice.</p>
      </Sec>

      <Sec id="who" title="Who may use it">
        <p>You must be at least 18. If you use the service for an organisation, you confirm that you may accept these terms for it. You must give accurate information when you sign up (hosted service) and keep your sign-in details private. You are responsible for what happens under your account.</p>
      </Sec>

      <Sec id="content" title="Your content">
        <p>You keep ownership of everything you add: imports, ideas, notes, submissions, rubrics and decisions. You give us a limited licence to store and process it, only to provide the service to you (including sending it to the AI and search services described in the <a href={href("legal", "privacy")}>Privacy policy</a>) and to keep it safe.</p>
        <p>You confirm that you have the right to add your content and that doing so does not break the law, a contract, someone's rights or the terms of the place you got it from. In particular:</p>
        <ul>
          <li>Data exported from another tool or website stays subject to that service's terms. Check whether you may process it with AI or show it to others.</li>
          <li>If your content includes personal data about other people, you are responsible for having a lawful basis to use it and for informing them where the law requires.</li>
          <li>If you run a competition, you are responsible for telling participants that AI assists the evaluation, that a person makes the decision, and how to ask for a review.</li>
        </ul>
      </Sec>

      <Sec id="use" title="Acceptable use">
        <p>Do not use the service to:</p>
        <ul>
          <li>test, scan or attack a website, application or system you do not own or do not have written permission to test. Live checks may only be pointed at systems you are allowed to test, and must stay non-destructive;</li>
          <li>upload malware, or content that is unlawful, infringing, defamatory or that exposes someone's private data;</li>
          <li>try to get around limits, quotas or security controls, or put unreasonable load on the service;</li>
          <li>insert text meant to manipulate the AI or the scoring of someone else's work;</li>
          <li>fetch pages in ways their owners forbid, or collect data in breach of the source's terms;</li>
          <li>rely on a result as the only basis for a decision that significantly affects a person, such as admission, employment, funding or disqualification. A person must review it;</li>
          <li>process sensitive data the service is not designed for, such as health records, government ID numbers, payment cards, or passwords and keys.</li>
        </ul>
        <p>We may limit, suspend or remove access, and delete content, if you break these rules or put the service or others at risk.</p>
      </Sec>

      <Sec id="ai" title="AI results and your responsibility">
        <p>Results are produced with AI models. They can be wrong, incomplete, outdated or biased. A quote that was checked against its source proves what the source says, not that the source is true. Pages found on the web are often written by companies that sell something.</p>
        <p>You must check the sources a result cites, apply your own judgement, and take responsibility for what you decide. Do not present a result as an official, verified or final judgement. Read <a href={href("legal", "ai")}>How AI results work</a> for the safeguards and the limits.</p>
      </Sec>

      <Sec id="thirdparty" title="Other services and content">
        <p>The service relies on other providers, including Amazon Web Services and, if you use web search, Tavily. It may show or quote content from third-party websites and repositories. That content belongs to its owners and their terms apply to it. We do not control those providers or sites and are not responsible for them or for their availability.</p>
        <p>{LEGAL.product} is not affiliated with, sponsored or endorsed by Amazon Web Services. Product and company names belong to their owners.</p>
      </Sec>

      <Sec id="limits" title="Fair use and limits">
        <p>The service runs on free or low-cost plans. We may set quotas, rate limits and size limits, and change them. Free use is not a promise of free use in future.</p>
      </Sec>

      <Sec id="continuity" title="The service may change or end">
        <p>{LEGAL.product} is an early-stage project. Whether it continues, in what form, and for how long is not fixed, and that decision can change at any time. There is no guarantee of availability, support, performance or of any particular feature.</p>
        <ul>
          <li>We may change, add, limit, suspend or stop any part of the service, or the whole of it, or transfer it to someone else.</li>
          <li>Where practical, we will give notice in the app and on this page, and let you download your data before a closure. Closing the service does not entitle you to compensation.</li>
          <li>After a closure we will delete the data held in the hosted service, as the <a href={href("legal", "privacy")}>Privacy policy</a> says.</li>
          <li>Sections that by their nature should continue after the service ends, such as the disclaimers, the limit on liability and the governing law, do.</li>
        </ul>
      </Sec>

      <Sec id="opensource" title="Source code and licence">
        <p>The source code is published under the MIT Licence. That licence, not these terms, governs your use of the code. These terms govern the hosted service. The licence does not give you rights to the service's name or branding, or to any service run by us.</p>
      </Sec>

      <Sec id="warranty" title="No warranty">
        <p>The service is provided “as is” and “as available”. To the fullest extent the law allows, we give no warranty of any kind, including that it will be accurate, reliable, uninterrupted, error-free or fit for a particular purpose, or that results are correct.</p>
      </Sec>

      <Sec id="liability" title="Limit on liability">
        <p>To the fullest extent the law allows, {LEGAL.team} and the people who build the service are not liable for indirect or consequential loss, lost profits, lost data, lost opportunities, or any decision you or anyone else makes using a result. Our total liability for any claim about the service is limited to the amount you paid us for it in the 12 months before the claim. The service is currently free, so that amount is zero.</p>
        <p>Nothing in these terms limits liability that the law does not allow to be limited, or any rights you have as a consumer that cannot be waived.</p>
      </Sec>

      <Sec id="indemnity" title="If your use causes a claim">
        <p>You will compensate us for claims and costs that arise from your content, from your breach of these terms, or from your use of the service in breach of the law or of someone's rights.</p>
      </Sec>

      <Sec id="ending" title="Ending your use">
        <p>You may stop using the service at any time, and you can download and delete your data first in <a href={href("settings", "data")}>Your data</a>. We may suspend or end your access if you break these terms, if the law requires it, or to protect the service or other people.</p>
      </Sec>

      <Sec id="changes" title="Changes to these terms">
        <p>We may change these terms. The version and date are at the top. For a material change, we will show a notice in the app before it applies. If you keep using the service after the change takes effect, you accept it. If you do not accept a change, stop using the service and delete your data.</p>
      </Sec>

      <Sec id="law" title="Governing law and disputes">
        <p>{LEGAL.governingLaw}</p>
        <p>Please contact us first at {LEGAL.contactEmail}. Many problems can be solved without a dispute.</p>
      </Sec>

      <Sec id="general" title="General">
        <p>These terms, with the <a href={href("legal", "privacy")}>Privacy policy</a>, <a href={href("legal", "cookies")}>Cookie policy</a> and <a href={href("legal", "ai")}>How AI results work</a>, are the whole agreement between you and us about the service. If part of them is unenforceable, the rest still applies. If we do not enforce a right straight away, we have not given it up. You may not transfer your rights under these terms without our written permission. We may transfer ours as part of handing the service to another operator.</p>
      </Sec>

      <Sec id="contact" title="Contact and complaints">
        <p>Questions: {LEGAL.contactEmail}. Complaints: {LEGAL.grievanceOfficer}. Address: {LEGAL.address}.</p>
      </Sec>
    </LegalDoc>
  );
}
