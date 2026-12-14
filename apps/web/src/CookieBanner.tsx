import { chooseConsent, useConsent } from "./consentStore";

/**
 * First-visit choice. The three buttons look the same on purpose: rejecting is as easy as accepting,
 * nothing is pre-selected, and the page stays readable underneath.
 */
export function CookieBanner() {
  const consent = useConsent();
  if (consent) return null;
  return (
    <section className="banner" role="region" aria-labelledby="cookie-banner-title">
      <h2 id="cookie-banner-title">Cookies and browser storage</h2>
      <p>
        ReAmplify uses one cookie that is strictly necessary to keep actions that change data secure, and browser storage to remember this choice.
        With your permission it also remembers your preferences, such as the last rubric you used. It uses no analytics, advertising or tracking cookies.
      </p>
      <p>
        If you reject all, you can still read and browse, but actions that change data are blocked. You can change your choice at any time in{" "}
        <a href="#/settings/cookies">Cookie settings</a>. <a href="#/legal/cookies">Cookie policy</a>
      </p>
      <div className="banner-actions">
        <button type="button" className="btn secondary" onClick={() => chooseConsent("none")}>Reject all</button>
        <button type="button" className="btn secondary" onClick={() => chooseConsent("necessary")}>Only necessary</button>
        <button type="button" className="btn secondary" onClick={() => chooseConsent("all")}>Accept all</button>
      </div>
    </section>
  );
}
