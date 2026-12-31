import { describe, expect, it } from "vitest";
import { classifyField, detectWall, isThirdPartyIdentityUrl, makeTestAccount, signUpEligibility, type FormField, type WallEvidence } from "./auth.js";

let n = 0;
const field = (o: Partial<FormField>): FormField => ({ idx: ++n, tag: "input", type: "text", name: "", id: "", label: "", placeholder: "", autocomplete: "", required: true, ...o });
const email = () => field({ type: "email", name: "email", label: "Email" });
const pw = () => field({ type: "password", name: "password", label: "Password" });
const confirm = () => field({ type: "password", name: "password2", label: "Confirm password" });
const form = (fields: FormField[], extra: { thirdPartyOnly?: boolean } = {}) => ({ fields, hasPassword: fields.some((f) => f.type === "password"), thirdPartyOnly: false, ...extra });

describe("field classes", () => {
  it("places common fields", () => {
    expect(classifyField(email())).toBe("email");
    expect(classifyField(field({ name: "username" }))).toBe("username");
    expect(classifyField(field({ placeholder: "Full name" }))).toBe("name");
    expect(classifyField(pw())).toBe("password");
    expect(classifyField(confirm())).toBe("confirm");
    expect(classifyField(field({ type: "checkbox", label: "I agree to the terms" }))).toBe("terms");
    expect(classifyField(field({ type: "tel" }))).toBe("phone");
    expect(classifyField(field({ label: "Card number" }))).toBe("payment");
    expect(classifyField(field({ label: "Invite code" }))).toBe("invite_code");
    expect(classifyField(field({ label: "6-digit one-time code" }))).toBe("otp");
    expect(classifyField(field({ label: "Date of birth" }))).toBe("personal");
    expect(classifyField(field({ label: "Favourite colour" }))).toBe("unknown");
  });
});

describe("signUpEligibility", () => {
  it("eligible: email + password + confirmation", () => expect(signUpEligibility(form([email(), pw(), confirm()])).result).toBe("eligible"));
  it("eligible: username + password", () => expect(signUpEligibility(form([field({ name: "username" }), pw()])).result).toBe("eligible"));
  it("eligible: with a name and a terms box", () => {
    expect(signUpEligibility(form([field({ label: "Full name" }), email(), pw(), field({ type: "checkbox", label: "I accept the terms" })])).result).toBe("eligible");
  });
  it("ineligible: phone", () => expect(signUpEligibility(form([email(), pw(), field({ type: "tel", label: "Phone" })]))).toMatchObject({ result: "ineligible", code: "phone" }));
  it("ineligible: card", () => expect(signUpEligibility(form([email(), pw(), field({ label: "Card number", required: false })]))).toMatchObject({ result: "ineligible", code: "payment" }));
  it("ineligible: invite code", () => expect(signUpEligibility(form([email(), pw(), field({ label: "Invite code" })]))).toMatchObject({ result: "ineligible", code: "invite_code" }));
  it("ineligible: one-time code", () => expect(signUpEligibility(form([email(), field({ label: "OTP" })]))).toMatchObject({ result: "ineligible", code: "otp" }));
  it("ineligible: personal data that is required", () => expect(signUpEligibility(form([email(), pw(), field({ label: "Home address" })]))).toMatchObject({ result: "ineligible", code: "personal_data" }));
  it("an optional phone field is left empty and does not block", () => expect(signUpEligibility(form([email(), pw(), field({ type: "tel", label: "Phone (optional)", required: false })])).result).toBe("eligible"));
  it("ineligible: only sign-in with another service", () => expect(signUpEligibility(form([], { thirdPartyOnly: true }))).toMatchObject({ result: "ineligible", code: "third_party_only" }));
  it("unknown (ours): a required field that cannot be placed", () => expect(signUpEligibility(form([email(), pw(), field({ label: "Favourite colour" })])).result).toBe("unknown"));
  it("unknown: no password form", () => expect(signUpEligibility(form([email()])).result).toBe("unknown"));
});

describe("test accounts", () => {
  it("uses example.com, is unique over 1,000 draws, and the password has 20 chars of all four classes", () => {
    const emails = new Set<string>(), passwords = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const a = makeTestAccount();
      expect(a.email).toMatch(/^reamplify-[0-9a-f]{8}@example\.com$/);
      expect(a.username).toMatch(/^rxtest[0-9a-f]{8}$/);
      expect(a.password).toHaveLength(20);
      expect(a.password).toMatch(/[A-Z]/); expect(a.password).toMatch(/[a-z]/); expect(a.password).toMatch(/[0-9]/); expect(a.password).toMatch(/[^A-Za-z0-9]/);
      emails.add(a.email); passwords.add(a.password);
    }
    expect(emails.size).toBe(1000);
    expect(passwords.size).toBe(1000);
  });
  it("refuses identity providers", () => {
    for (const u of ["https://accounts.google.com/signin", "https://github.com/login", "https://www.facebook.com/dialog", "https://login.microsoftonline.com/x", "https://appleid.apple.com/auth"]) expect(isThirdPartyIdentityUrl(u)).toBe(true);
    expect(isThirdPartyIdentityUrl("https://main.d1.amplifyapp.com/login")).toBe(false);
  });
});

const ev = (o: Partial<WallEvidence> = {}): WallEvidence => ({ ended: "needs_login", passwordField: true, authPath: true, authCalls: 0, flowEvidence: false, demo: "none", signUp: "absent", ...o });
describe("detectWall: tool evidence decides", () => {
  it("password field plus auth path, no way in, is a wall", () => expect(detectWall(ev()).verdict).toBe("wall"));
  it("a password field alone with no way in is a wall; 401/403 is only support", () => {
    const v = detectWall(ev({ authPath: false, authCalls: 2 }));
    expect(v.verdict).toBe("wall");
    expect(v.reason).toMatch(/2 call\(s\) answered 401 or 403/);
  });
  it("401/403 alone is not a wall", () => expect(detectWall(ev({ passwordField: false, authPath: false, authCalls: 3 })).verdict).toBe("unknown"));
  it("the model saying needs-login with no signal is unknown", () => expect(detectWall(ev({ passwordField: false, authPath: false })).verdict).toBe("unknown"));
  it("a Log in link on an open page (flow evidence) is not a wall", () => expect(detectWall(ev({ ended: "completed", passwordField: false, authPath: false, flowEvidence: true })).verdict).toBe("open"));
  it("an app that was never at a login is unknown, not open", () => expect(detectWall(ev({ ended: "other", passwordField: false, authPath: false })).verdict).toBe("unknown"));
  it("a demo account that was rejected is unknown", () => expect(detectWall(ev({ demo: "rejected" })).verdict).toBe("unknown"));
  it("a demo account that got in is open", () => expect(detectWall(ev({ demo: "accepted" })).verdict).toBe("open"));
  it("verification required after sign-up is a wall", () => expect(detectWall(ev({ signUp: "verification_required" })).verdict).toBe("wall"));
  it("verification required is a wall even when the page then shows no login form", () => expect(detectWall(ev({ signUp: "verification_required", passwordField: false, authPath: false, ended: "other" })).verdict).toBe("wall"));
  it("an ineligible sign-up with no demo is a wall", () => expect(detectWall(ev({ signUp: "ineligible" })).verdict).toBe("wall"));
  it("sign-up refused or unjudged is unknown", () => {
    expect(detectWall(ev({ signUp: "refused" })).verdict).toBe("unknown");
    expect(detectWall(ev({ signUp: "unknown" })).verdict).toBe("unknown");
  });
  it("a sign-up that got in is open", () => expect(detectWall(ev({ signUp: "success" })).verdict).toBe("open"));
});
