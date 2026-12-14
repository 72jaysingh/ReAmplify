import { describe, expect, it } from "vitest";
import { screenOutboundQuery } from "./index.js";

// Test values are fabricated: example domains, a documentation phone range, well-known test card numbers, an invalid-checksum card.
const kinds = (s: string) => screenOutboundQuery(s).redactions.map((r) => r.kind);

describe("screenOutboundQuery", () => {
  it("leaves an ordinary problem statement untouched", () => {
    const text = "Freelancers spend hours every month chasing late invoices by email and it hurts their cash flow.";
    expect(screenOutboundQuery(text)).toEqual({ query: text, redactions: [] });
  });

  it("removes email addresses and says it did", () => {
    const r = screenOutboundQuery("Interview with priya.sharma@example.com said invoices arrive late");
    expect(r.query).toBe("Interview with said invoices arrive late");
    expect(r.redactions).toEqual([{ kind: "email address", count: 1 }]);
  });

  it("removes phone numbers but not ordinary numbers in a sentence", () => {
    expect(kinds("call +91 98765 43210 today")).toContain("phone number");
    expect(kinds("call (555) 010-9999 today")).toContain("phone number");
    expect(kinds("We found 4500 complaints across 12 sources in 2026")).toEqual([]);
  });

  it("removes payment card numbers only when the checksum is valid", () => {
    expect(kinds("card 4242 4242 4242 4242 was declined")).toContain("payment card number");
    expect(kinds("card 4242 4242 4242 4241 was declined")).not.toContain("payment card number");
  });

  it("removes ID-number patterns, keys, tokens and passwords", () => {
    expect(kinds("Aadhaar 1234 5678 9012")).toContain("Aadhaar-style number");
    expect(kinds("PAN ABCDE1234F on file")).toContain("PAN-style number");
    expect(kinds("ssn 123-45-6789")).toContain("US social security number");
    expect(kinds("key AKIAABCDEFGHIJKLMNOP leaked")).toContain("access token or API key");
    expect(kinds("use tvly-abcdefghijklmnopqrstuvwxyz0123456789")).toContain("access token or API key");
    expect(kinds("bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop")).toContain("token (JWT)");
    expect(kinds("password: hunter2hunter2")).toContain("password");
    expect(kinds("-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----")).toContain("private key block");
  });

  it("never returns the removed text", () => {
    const secret = "tvly-SECRETSECRETSECRETSECRET1234";
    const r = screenOutboundQuery(`invoices ${secret} late and a@b.example`);
    expect(r.query).not.toContain(secret);
    expect(r.query).not.toContain("a@b.example");
    expect(r.query).toBe("invoices late and");
  });
});
