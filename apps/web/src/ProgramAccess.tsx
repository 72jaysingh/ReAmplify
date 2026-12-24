import { useState } from "react";

/** The ways to run ReAmplify without a browser: the real call as curl and Node.js, and a prompt for an AI reviewer. Shown on the guide page. */
/** Copies text and reports the result. Clipboard access can be refused, and then the caller says so. */
export function useCopy() {
  const [state, setState] = useState<"" | "yes" | "no">("");
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setState("yes");
    } catch {
      setState("no");
    }
  }
  return { state, copy, reset: () => setState("") };
}

export const CopyMark = () => (
  <svg className="mark" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true" focusable="false">
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.8" />
    <path d="M10.5 3.6V3.5a1.8 1.8 0 0 0-1.8-1.8H3.5a1.8 1.8 0 0 0-1.8 1.8v5.2a1.8 1.8 0 0 0 1.8 1.8h.1" />
  </svg>
);

/** A prompt for an AI reviewer. It points at the guide and endpoints that exist on this server, and asks for a report that checks the product's own rules. */
export function AgentHandoff() {
  const { state, copy } = useCopy();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const prompt = `Test ReAmplify at ${origin}.\n1. Read ${origin}/llms.txt first. It lists every page and endpoint.\n2. Open ${origin}/#/sample and read the recorded ruling.\n3. Run one investigation: POST ${origin}/api/demo/investigate with {"problem":"<20 to 600 characters>"}.\nReport: the verdict, the score range, which criteria stayed unknown and why, and whether every score points to a quote with a source. Say if any number is missing a source.`;
  return (
    <div className="agent">
      <div>
        <h3>Hand it to an AI reviewer</h3>
        <p>The plain-text guide lists every page and endpoint. The prompt sends an agent to it and asks for a report on the product's own rules.</p>
      </div>
      <div className="agent-actions">
        <code className="agent-url">{origin}/llms.txt</code>
        <button type="button" className="btn small" onClick={() => void copy(prompt)}><CopyMark />{state === "yes" ? "Copied" : "Copy agent prompt"}</button>
      </div>
      <p className="small" role="status" style={{ gridColumn: "1 / -1" }}>{state === "yes" ? "The prompt is on the clipboard." : state === "no" ? "The browser did not allow copying. Open the guide and read it by hand." : ""}</p>
    </div>
  );
}
/** The real call, with the address of the server the visitor is on. The request is the one the endpoint itself documents. */
export function ProgramAccess() {
  const [tab, setTab] = useState<"curl" | "node">("curl");
  const { state: copied, copy: copyText, reset } = useCopy();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const problem = "Small businesses spend hours each week reconciling supplier invoices by hand.";
  const curl = `curl -X POST ${origin}/api/demo/investigate \\\n  -H "content-type: application/json" \\\n  -d '{"problem":"${problem}"}'`;
  const node = `const res = await fetch("${origin}/api/demo/investigate", {\n  method: "POST",\n  headers: { "content-type": "application/json" },\n  body: JSON.stringify({\n    problem: "${problem}",\n  }),\n});\nconst dossier = await res.json();\nconsole.log(dossier.result.verdict);`;
  const text = tab === "curl" ? curl : node;
  return (
    <>
      <div className="code">
        <div className="code-bar">
          <div className="code-tabs" role="group" aria-label="Language">
            <button type="button" className="code-tab" aria-pressed={tab === "curl"} onClick={() => { setTab("curl"); reset(); }}>curl</button>
            <button type="button" className="code-tab" aria-pressed={tab === "node"} onClick={() => { setTab("node"); reset(); }}>Node.js</button>
          </div>
          <button type="button" className="btn small secondary" onClick={() => void copyText(text)}><CopyMark />Copy</button>
        </div>
        <pre tabIndex={0} aria-label={`${tab === "curl" ? "curl" : "Node.js"} example`}><code>{text}</code></pre>
        <div className="code-note">
          <p role="status">{copied === "yes" ? "Copied to the clipboard." : copied === "no" ? "The browser did not allow copying. Select the text and copy it by hand." : "No account, cookie or key is needed. Nothing is stored."}</p>
          <p>A run takes 10 to 60 seconds. Within about 20 seconds the answer is the result. Otherwise the reply is HTTP 202 with a <code>statusUrl</code> to poll every 10 seconds. A GET on the same address describes the call.</p>
        </div>
      </div>
      <dl className="fields">
        <div><dt>result.verdict</dt><dd>Qualified, Rejected, or Requires further investigation.</dd></div>
        <div><dt>result.lowerBound, upperBound</dt><dd>The score range. It is never a single number.</dd></div>
        <div><dt>result.criteria</dt><dd>A score or Unknown for every criterion, with the evidence behind it.</dd></div>
      </dl>
      <AgentHandoff />
    </>
  );
}

