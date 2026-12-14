import { useState } from "react";
import { STORED_ITEMS, type Decision } from "../consent";
import { chooseConsent, useConsent } from "../consentStore";
import { forgetCsrfToken } from "../api";
import { href } from "../router";
import { fmtDate } from "../ui";

const OPTIONS: { value: Decision; title: string; body: string; effect: string }[] = [
  {
    value: "all",
    title: "Accept all",
    body: "Necessary cookie and storage, plus preferences such as the last rubric you used.",
    effect: "Everything works. Your preferences are remembered on this device.",
  },
  {
    value: "necessary",
    title: "Only necessary",
    body: "Only the cookie that secures actions, and the record of this choice.",
    effect: "Everything works. Nothing optional is stored, so settings are not remembered.",
  },
  {
    value: "none",
    title: "Reject all",
    body: "No cookie is set. Only the record of this choice is kept, so you are not asked again on every page.",
    effect: "You can read and browse. Actions that change data, such as importing or deciding, are blocked until you change this.",
  },
];

export function CookieSettingsPage() {
  const consent = useConsent();
  const [pick, setPick] = useState<Decision>(consent?.decision ?? "necessary");
  const [saved, setSaved] = useState(false);

  function save() {
    chooseConsent(pick);
    forgetCsrfToken();
    setSaved(true);
  }

  return (
    <div className="legal">
      <h1>Cookie settings</h1>
      <p className="lede">
        Choose what ReAmplify may store in your browser. Rejecting is as easy as accepting, and you can change your mind at any time. Withdrawing a choice removes what it covered straight away.
      </p>
      <p>
        <strong>Current choice: </strong>
        {consent ? (
          <>
            {OPTIONS.find((o) => o.value === consent.decision)?.title}, chosen {fmtDate(consent.decidedAt)}.
          </>
        ) : (
          "none yet. You will be asked on your first visit to a page that stores something."
        )}
      </p>

      <form className="card" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend><h2 style={{ marginTop: 0 }}>Your choice</h2></legend>
          {OPTIONS.map((o) => (
            <label key={o.value} className="radio-card">
              <input type="radio" name="decision" value={o.value} checked={pick === o.value} onChange={() => { setPick(o.value); setSaved(false); }} />
              <span>
                <strong>{o.title}</strong>
                <span className="block">{o.body}</span>
                <span className="block muted small">{o.effect}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button className="btn" type="submit">Save choice</button>
        {saved && <p role="status" className="small" style={{ marginTop: 12 }}>Saved. {pick === "none" ? "The cookie was removed." : pick === "necessary" ? "Stored preferences were removed." : "Preferences will be remembered."}</p>}
      </form>

      <div className="card">
        <h2>What can be stored</h2>
        <table>
          <thead><tr><th>Name</th><th>Type</th><th>Category</th><th>Purpose</th><th>How long</th></tr></thead>
          <tbody>
            {STORED_ITEMS.map((i) => (
              <tr key={i.name}>
                <td data-label="Name"><code>{i.name}</code></td>
                <td data-label="Type">{i.kind}</td>
                <td data-label="Category">{i.category}</td>
                <td data-label="Purpose">{i.purpose}</td>
                <td data-label="How long">{i.duration}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">There are no analytics, advertising, social media or other third-party cookies. The app loads nothing from other websites. Details: <a href={href("legal", "cookies")}>Cookie policy</a>.</p>
        <p className="small muted">Your browser can also block cookies. If it blocks the necessary cookie, actions that change data are refused by the server, and you will see a message that says so.</p>
      </div>
    </div>
  );
}
