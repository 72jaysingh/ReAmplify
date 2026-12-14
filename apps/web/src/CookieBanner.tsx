import { useState } from "react";
import { chooseConsent, useConsent } from "./consentStore";
/**
 * A floating card, not a wall. Nothing is blocked while it is open or after it is closed: until a choice is made, only strictly
 * necessary storage is used. The three buttons look the same on purpose, so rejecting is as easy as accepting.
 */
export function CookieBanner() {
  const consent = useConsent();
  const [minimised, setMinimised] = useState(false);
  if (consent) return null;
  if (minimised) {
    return (
      <button type="button" className="banner-pill" onClick={() => setMinimised(false)} aria-label="Open cookie choices">
        Cookie choices
      </button>
    );
  }
  return (
    <section className="banner" role="region" aria-labelledby="cookie-banner-title">
      <div className="banner-head">
        <h2 id="cookie-banner-title">Cookies and browser storage</h2>
        <button type="button" className="banner-close" onClick={() => setMinimised(true)} title="Close this card for now and keep using the site">Not now</button>
      </div>
      <p>
        You can use everything without choosing. Until you do, ReAmplify stores only what it needs to work: a security cookie for actions that change data, and a random code that finds your saved work.
        With your permission it also remembers preferences such as your last rubric. No analytics, advertising or tracking.
      </p>
      <p>
        If you reject all, you can still read and browse, but actions that save data are blocked. Change your mind any time in <a href="#/settings/cookies">Cookie settings</a>. <a href="#/legal/cookies">Cookie policy</a>
      </p>
      <div className="banner-actions">
        <button type="button" className="btn secondary" onClick={() => chooseConsent("none")}>Reject all</button>
        <button type="button" className="btn secondary" onClick={() => chooseConsent("necessary")}>Only necessary</button>
        <button type="button" className="btn secondary" onClick={() => chooseConsent("all")}>Accept all</button>
      </div>
    </section>
  );
}