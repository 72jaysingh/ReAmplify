import { href } from "../router";
import { LEGAL } from "./config";
import { LegalDoc, Sec } from "./Legal";

export function PrivacyPage() {
  return (
    <LegalDoc
      title="Privacy policy"
      summary={`This policy explains what personal data ${LEGAL.product} handles, why, who else sees it, how long it is kept, and what you can do about it. ${LEGAL.product} is an early-stage project. Parts that describe the hosted service are marked, because that service is still being prepared.`}
    >
      <Sec id="who" title="Who is responsible">
        <p>{LEGAL.team} (“we”) decides how personal data is used in the hosted service. If you run {LEGAL.product} yourself, on your own computer or server, you are responsible for that copy and we receive nothing from it.</p>
        <ul>
          <li>Contact for privacy questions and requests: {LEGAL.contactEmail}</li>
          <li>Person who handles complaints: {LEGAL.grievanceOfficer}</li>
          <li>Address: {LEGAL.address}</li>
        </ul>
      </Sec>

      <Sec id="modes" title="Two ways to use the product">
        <table>
          <thead><tr><th>Way</th><th>Where your data lives</th><th>What we see</th></tr></thead>
          <tbody>
            <tr>
              <td data-label="Way"><strong>Local or self-hosted</strong></td>
              <td data-label="Where your data lives">On your own machine, as JSON files in the folder <code>data/store</code>. The local server listens on your computer only (127.0.0.1) and has no sign-in.</td>
              <td data-label="What we see">Nothing. The only data that leaves your machine is what you ask for: model calls, optional web search, pages and repositories you point it at (section 5).</td>
            </tr>
            <tr>
              <td data-label="Way"><strong>Hosted service</strong> (preview)</td>
              <td data-label="Where your data lives">In our own cloud account on Amazon Web Services, in the United States (US East, N. Virginia).</td>
              <td data-label="What we see">Technically, we can reach the data we host. We use that access only to run, secure and support the service.</td>
            </tr>
          </tbody>
        </table>
      </Sec>

      <Sec id="data" title="What we handle, and why">
        <table>
          <thead><tr><th>Data</th><th>Examples</th><th>Why</th></tr></thead>
          <tbody>
            <tr><td data-label="Data">Content you add</td><td data-label="Examples">Imported files and records, your ideas, interview notes, web addresses, competition rounds, rubrics, submitted documents, repository links, claimed features</td><td data-label="Why">To analyse, score and show results. This is the service.</td></tr>
            <tr><td data-label="Data">Results made from your content</td><td data-label="Examples">Dossiers, quoted evidence, scores, recommendations, evaluation reports</td><td data-label="Why">To show you results and keep an audit trail of how they were reached.</td></tr>
            <tr><td data-label="Data">Reviewer decisions</td><td data-label="Examples">The name you type, the decision, your reason, the time, appeals</td><td data-label="Why">To record who decided what, and why.</td></tr>
            <tr><td data-label="Data">Your saved work (hosted service)</td><td data-label="Examples">Problem statements and the text of files you add, results, rubrics, competitions, submissions and decisions, stored under a random workspace code held in your browser</td><td data-label="Why">So your work is still there next time. There is no sign-in and no account, so no email address or password is collected.</td></tr>
            <tr><td data-label="Data">Technical data</td><td data-label="Examples">IP address, browser type, time and address of each request, errors</td><td data-label="Why">To run and secure the service. In the hosted service this is produced by the hosting provider.</td></tr>
            <tr><td data-label="Data">Browser storage</td><td data-label="Examples">A random workspace code and the rubric you used last, kept on your device and never in a cookie. See "Browser storage" below.</td><td data-label="Why">To find your saved work again and to preselect your last rubric.</td></tr>
            <tr><td data-label="Data">Messages to us</td><td data-label="Examples">Emails, complaints, requests about your data</td><td data-label="Why">To reply and to keep a record of requests.</td></tr>
          </tbody>
        </table>
        <p>We do not sell personal data. We do not use it for advertising. We do not use analytics or tracking tools, and the app loads no scripts from other websites.</p>
      </Sec>

      <Sec id="others" title="Personal data about other people">
        <p>Your content may include personal data about other people, for example interviewees, competition participants, or people named in a document you import. You are responsible for having the right to use it in {LEGAL.product} and for telling those people where the law requires it.</p>
        <p>If you run a competition, tell participants that AI assists the evaluation, that a named person makes each decision, and how they can ask for a review. Avoid adding sensitive data (health details, government ID numbers, payment cards, passwords or keys) unless you must. The service is not designed for it.</p>
        <p>Data you import from another service stays subject to that service's terms. Check them before you process the data here. We record the terms you tell us about with each import, and “unknown” if you did not.</p>
      </Sec>

      <Sec id="ai" title="AI and other services that receive data">
        <p>These services receive data only when you use the feature that needs them.</p>
        <table>
          <thead><tr><th>Service</th><th>What is sent</th><th>When</th><th>What to know</th></tr></thead>
          <tbody>
            <tr>
              <td data-label="Service">Amazon Bedrock, with Amazon Nova models (Amazon Web Services)</td>
              <td data-label="What is sent">The text being analysed: the problem, quotes from sources, submitted documents, excerpts of code</td>
              <td data-label="When">Whenever you run an investigation or an evaluation</td>
              <td data-label="What to know">AWS states that prompts and outputs are not used to train these models and are not shared with model providers. Depending on the account's data-retention setting, AWS may keep data for safety and abuse prevention.</td>
            </tr>
            <tr>
              <td data-label="Service">Groq (AI model host), only when the operator has turned it on</td>
              <td data-label="What is sent">The same text as for Amazon Bedrock</td>
              <td data-label="When">Whenever you run an investigation or an evaluation while Groq is turned on. Bedrock is the fallback if Groq refuses or fails</td>
              <td data-label="What to know">Groq's own terms and privacy policy apply. We have not yet verified how long Groq keeps prompts or whether it uses them to improve models, so do not send material you would not want a third-party AI host to receive.</td>
            </tr>
            <tr>
              <td data-label="Service">Tavily (web search)</td>
              <td data-label="What is sent">Up to the first 200 characters of the problem, after we remove text that looks like an email address, phone number, ID number, payment card, key or password</td>
              <td data-label="When">Only when you tick “Also search the web for sources”</td>
              <td data-label="What to know">Tavily's own terms and privacy policy apply to what it receives. Our removal of personal data is a safety net, not a guarantee: it cannot recognise a name or a health condition.</td>
            </tr>
            <tr>
              <td data-label="Service">Public websites</td>
              <td data-label="What is sent">A page request from our server. The site sees our server's IP address and the user agent “ReAmplifyResearchBot”</td>
              <td data-label="When">For addresses you give us, and for search results when you opt in to search</td>
              <td data-label="What to know">We respect <code>robots.txt</code>, read static pages only, and refuse private network addresses.</td>
            </tr>
            <tr>
              <td data-label="Service">GitHub</td>
              <td data-label="What is sent">A request to download a public repository you point to</td>
              <td data-label="When">When you submit a repository link to be checked</td>
              <td data-label="What to know">The code is read as text and never run. The downloaded copy is deleted after the check.</td>
            </tr>
          </tbody>
        </table>
        <p>{LEGAL.product} gives recommendations. It does not make decisions about people on its own. A named person records every decision, and you can see and challenge how a result was reached (<a href={href("legal", "ai")}>How AI results work</a>).</p>
      </Sec>

      <Sec id="sharing" title="Who else can see your data">
        <ul>
          <li>Amazon Web Services, which hosts the service and provides the AI models.</li>
          <li>Tavily, only when you use web search.</li>
          <li>A person or authority, if the law requires us to share data, or to protect someone's safety, rights or property.</li>
        </ul>
        <p>We do not sell or rent personal data.</p>
      </Sec>

      <Sec id="transfers" title="Where data is processed">
        <p>The hosted service runs in the United States (AWS US East, N. Virginia). Tavily describes its infrastructure as primarily in the United States. If you are outside the United States, your data is therefore transferred there. Where the law requires safeguards for a transfer, we rely on the standard contractual terms of those providers.</p>
      </Sec>

      <Sec id="retention" title="How long we keep data">
        <ul>
          <li><strong>Local or self-hosted:</strong> until you delete it. Use <a href={href("settings", "data")}>Your data</a>, or delete the <code>data/store</code> folder.</li>
          <li><strong>Hosted service:</strong> until you delete it, or until the service ends (section 14). Deleted data is removed from active storage. Copies that the hosting provider keeps in backups, if any, are removed on its normal schedule.</li>
          <li><strong>Hosting logs:</strong> {LEGAL.logRetention}</li>
          <li><strong>Browser storage:</strong> on your device until you delete your data on the Your data page or clear your browser data.</li>
        </ul>
      </Sec>

      <Sec id="rights" title="Your rights and how to use them">
        <p>Whatever your location, you can use these tools in the app: <a href={href("settings", "data")}>download a copy of your data and delete all of it</a> at any time.</p>
        <p>You can also ask us, at the contact address above, to:</p>
        <ul>
          <li>tell you what personal data we hold about you and who it was shared with;</li>
          <li>correct data that is wrong or incomplete;</li>
          <li>erase your data, or limit how we use it;</li>
          <li>give you your data in a portable format;</li>
          <li>stop using data that we use on the basis of our own interests.</li>
        </ul>
        <p>In India, the Digital Personal Data Protection Act, 2023 gives you rights of access, correction, erasure, grievance redressal and nomination, and you may complain to the Data Protection Board of India once it is operating. In the European Economic Area and the United Kingdom, you may complain to your local data protection authority. We aim to answer a request within 30 days, and we may need to confirm who you are first.</p>
        <p>Most of the Act's duties are being phased in, with the main obligations scheduled to apply from 13 May 2027. We are building to meet them ahead of that date. This policy does not claim that we are already legally compliant.</p>
      </Sec>

      <Sec id="children" title="Children">
        <p>{LEGAL.product} is for people aged 18 and over. We do not knowingly collect data from children. If you believe a child has given us data, contact us and we will delete it.</p>
      </Sec>

      <Sec id="security" title="How we protect data">
        <ul>
          <li>Actions that change data are protected against requests forged by other websites, and the app sets strict content rules so a page can only load its own resources.</li>
          <li>Imported text, fetched pages, submitted documents and repository files are treated as untrusted data. They are never followed as instructions, code is only read and never run, and requests to private network addresses are refused.</li>
          <li>Secrets are kept out of code, logs and error messages.</li>
          <li>Hosted service: connections use HTTPS. There is no sign-in. Your saved work is kept apart from everyone else's by a random workspace code that your browser sends and the server checks on every request. Anyone who learns your code could read your saved work, so it is never shown in the address bar or in links. Deleting your data on the Your data page removes the work and the code. The database is private and is reached only by the server.</li>
        </ul>
        <p>No system is completely secure. If a breach affects your personal data, we will tell the people and authorities that the law requires us to tell.</p>
      </Sec>

      <Sec id="storage" title="Browser storage">
        <p>The service sets no cookies and uses no analytics, advertising or third-party trackers. It keeps two items in your browser's local storage. The first is a random workspace code (<code>reamplify.workspace</code>). It tells the server which saved work is yours, since there is no sign-in, and the page sends it to this service in a request header. The second is the id of the rubric you used last (<code>reamplify.prefs</code>), which is preselected next time. Both stay until you delete your data on the <a href={href("settings", "data")}>Your data</a> page or clear your browser data. We do not ask for consent because the workspace code is strictly necessary to give you back the work you saved, and the rubric id is a setting you chose by using it. This text is a draft and has not been reviewed by a lawyer.</p>
      </Sec>

      <Sec id="changes" title="Changes to this policy">
        <p>We will change this policy as the project changes. The version and date are at the top of the page. If a change affects what is stored in your browser, we ask for your choice again. For material changes to the hosted service, we will show a notice in the app.</p>
      </Sec>

      <Sec id="continuity" title="If the project changes or ends">
        <p>{LEGAL.product} is an early-stage project. Whether it continues, in what form, and for how long is not fixed, and that decision can change. We may change, pause or stop the hosted service, or hand it to someone else.</p>
        <ul>
          <li>If we close the hosted service, we will say so in the app and on this page where practical, and you will be able to download your data until the closing date.</li>
          <li>After closing, we will delete the data held in the hosted service, except what the law requires us to keep.</li>
          <li>If the service moves to another operator, we will tell you first. Your data continues to be used only as this policy says, unless you agree to new terms.</li>
          <li>The open-source code stays available under its licence even if the hosted service stops.</li>
        </ul>
      </Sec>

      <Sec id="contact" title="Contact and complaints">
        <p>Write to {LEGAL.contactEmail}. For complaints, write to {LEGAL.grievanceOfficer}. If we do not resolve your complaint, you may take it to the data protection authority that applies to you.</p>
      </Sec>
          <Sec id="library" title="The shared library">
        <p>To avoid paying for the same research twice, the hosted service keeps a shared library. It holds two things, and it is meant to hold no personal information.</p>
        <ul>
          <li><strong>Collected public posts.</strong> A short excerpt, the title, the link and the retrieval date of public posts from Hacker News, Stack Exchange and GitHub issues. We do not keep author names or profile links. The link is the attribution. The terms we noted for each source are shown with each post.</li>
          <li><strong>Earlier research topics.</strong> After you investigate a problem, the public evidence found for it (quotes from public pages and posts, with their links) can be filed under a neutral one-sentence description of the problem. A model writes that sentence, and it is checked again for email addresses, phone numbers, ID numbers, payment cards, keys and passwords. If the check finds any, nothing is filed. Your own text, the records you imported, your decisions and your names are never filed.</li>
        </ul>
        <p>Filing is on by default and you can turn it off on the <a href={href("settings", "data")}>Your data</a> page. Items already filed are not linked to you or to your workspace, so we cannot find or remove them on request. If you see something in the library that should not be there, tell us at {LEGAL.contactEmail} and we will remove it.</p>
        <p>When someone later investigates a similar problem, the app may offer this earlier research. They choose whether to use it. Matching is by shared words, so it can pair different problems, and the app says so.</p>
      </Sec>
</LegalDoc>
  );
}
