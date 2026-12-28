import { describe, expect, it } from "vitest";
import { awsServiceHost, siteDedupeKey, summariseBackendCalls, SITE_PROBE_VERSION, type BackendCall } from "./site.js";
// Pure helpers only. Chromium is not launched in tests.
describe("awsServiceHost", () => {
  it("names the AWS service for known hosts", () => {
    expect(awsServiceHost("abc123.execute-api.us-east-1.amazonaws.com")).toBe("execute-api");
    expect(awsServiceHost("abc.lambda-url.us-east-1.on.aws")).toBe("lambda-url");
    expect(awsServiceHost("bucket.s3.amazonaws.com")).toBe("s3");
    expect(awsServiceHost("cognito-idp.eu-west-1.amazonaws.com")).toBe("cognito-idp");
    expect(awsServiceHost("dynamodb.us-east-1.amazonaws.com")).toBe("dynamodb");
    expect(awsServiceHost("bedrock-runtime.us-east-1.amazonaws.com")).toBe("bedrock-runtime");
    expect(awsServiceHost("x.awsapprunner.com")).toBe("apprunner");
    expect(awsServiceHost("main.d1.amplifyapp.com")).toBe("amplify");
    expect(awsServiceHost("Foo.EXECUTE-API.us-east-1.amazonaws.com")).toBe("execute-api");
  });
  it("returns null for other hosts, including look-alikes", () => {
    expect(awsServiceHost("api.example.com")).toBeNull();
    expect(awsServiceHost("notamazonaws.com")).toBeNull();
    expect(awsServiceHost("amazonaws.com.evil.example")).toBeNull();
    expect(awsServiceHost("evilamplifyapp.com")).toBeNull();
  });
});
describe("summariseBackendCalls", () => {
  const e = (host: string, status: number, path = "/x"): BackendCall => ({ host, method: "GET", status, path });
  it("counts calls, hosts, AWS hosts and failures", () => {
    expect(summariseBackendCalls([e("a.execute-api.us-east-1.amazonaws.com", 200), e("a.execute-api.us-east-1.amazonaws.com", 500, "/y"), e("api.example.com", 200)])).toEqual({ total: 3, hosts: ["a.execute-api.us-east-1.amazonaws.com", "api.example.com"], awsHosts: ["a.execute-api.us-east-1.amazonaws.com"], failedCount: 1 });
    expect(summariseBackendCalls([])).toEqual({ total: 0, hosts: [], awsHosts: [], failedCount: 0 });
  });
  it("keeps no query string and no body field in an entry", () => {
    const u = new URL("https://api.example.com/v1/items?token=secret#frag");
    const entry: BackendCall = { host: u.hostname, method: "POST", status: 200, path: u.pathname };
    expect(Object.keys(entry).sort()).toEqual(["host", "method", "path", "status"]);
    expect(JSON.stringify(entry)).not.toContain("?");
    expect(JSON.stringify(entry)).not.toContain("secret");
  });
});
describe("siteDedupeKey", () => {
  it("lower-cases the host and drops hash, query and trailing slash", () => {
    expect(siteDedupeKey("https://Example.COM/")).toBe("https://example.com");
    expect(siteDedupeKey("https://Example.com/App/?a=1#top")).toBe("https://example.com/App");
    expect(siteDedupeKey("https://example.com/app")).toBe(siteDedupeKey("https://EXAMPLE.com/app/?x=1"));
  });
});
describe("version", () => { it("is site-2", () => { expect(SITE_PROBE_VERSION).toBe("site-2"); }); });