import { STORED_ITEMS } from "../consent";
import { href } from "../router";
import { LEGAL } from "./config";
import { LegalDoc, Sec } from "./Legal";

export function CookiePolicyPage() {
  return (
    <LegalDoc
      title="Cookie policy"
      summary={`This page lists every cookie and item of browser storage ${LEGAL.product} uses, what it is for, and how long it lasts. You choose in Cookie settings, and you can change your choice at any time.`}
    >
      <Sec id="what" title="What we store">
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
        <p>This list is generated from the same table the app uses to decide what to store, so it cannot drift from what the code does.</p>
      </Sec>

      <Sec id="none" title="What we do not use">
        <p>No analytics, advertising, social media, fingerprinting or other third-party cookies. The app loads no scripts, fonts, images or frames from other websites, and its content rules forbid it.</p>
      </Sec>

      <Sec id="categories" title="The two categories">
        <ul>
          <li><strong>Necessary.</strong> Needed to keep the service secure and to remember your choice. These do not need your consent. You can still refuse the cookie: the server then refuses actions that change data, and tells you why. Reading and browsing keep working.</li>
          <li><strong>Preferences.</strong> Remember settings you chose. These are stored only if you choose “Accept all”, and removed as soon as you change that choice.</li>
        </ul>
      </Sec>

      <Sec id="choices" title="Your choices">
        <table>
          <thead><tr><th>Choice</th><th>Necessary cookie</th><th>Preferences</th><th>Actions that change data</th></tr></thead>
          <tbody>
            <tr><td data-label="Choice">Accept all</td><td data-label="Necessary cookie">Set when needed</td><td data-label="Preferences">Stored</td><td data-label="Actions that change data">Work</td></tr>
            <tr><td data-label="Choice">Only necessary</td><td data-label="Necessary cookie">Set when needed</td><td data-label="Preferences">Not stored</td><td data-label="Actions that change data">Work</td></tr>
            <tr><td data-label="Choice">Reject all</td><td data-label="Necessary cookie">Not set, and removed</td><td data-label="Preferences">Not stored</td><td data-label="Actions that change data">Blocked, with a message that links to Cookie settings</td></tr>
          </tbody>
        </table>
        <p>If you make no choice, the site works and uses only the strictly necessary items above, because those need no consent. The choice card floats in the corner and can be closed with Not now.</p>
      <p>Rejecting is as easy as accepting, and the buttons look the same. Change your choice in <a href={href("settings", "cookies")}>Cookie settings</a>, linked in the footer of every page. We ask again if this list changes.</p>
        <p>Your browser also lets you block or delete cookies and storage. If it blocks the necessary cookie, the server refuses actions that change data, with a message that says why.</p>
      </Sec>

      <Sec id="hosted" title="The hosted service">
      <p>The hosted service has no sign-in. Instead, your browser keeps a random workspace code in local storage so the server can find your saved work. It is listed above as necessary. If you reject all, the code is not created and actions that save work are blocked.</p>
      </Sec>

      <Sec id="law" title="Why this works as it does">
        <p>In the EU and UK, storing or reading information on your device needs your consent unless it is strictly necessary for a service you asked for, and consent must be freely given, specific and as easy to withdraw as to give. European data protection authorities treat a banner without an equally easy way to refuse as non-compliant. India's Digital Personal Data Protection Act requires clear consent for processing personal data, with withdrawal as easy as giving it. We follow those standards in how the choices above are presented and applied.</p>
      </Sec>

      <Sec id="contact" title="Questions">
        <p>Write to {LEGAL.contactEmail}. More about how we handle data: <a href={href("legal", "privacy")}>Privacy policy</a>.</p>
      </Sec>
    </LegalDoc>
  );
}
