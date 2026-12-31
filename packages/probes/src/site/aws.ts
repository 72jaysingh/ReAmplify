/** One runtime backend call, reduced to what is safe to keep: no query string, no headers, no body. */
export interface BackendCall { host: string; method: string; status: number; path: string }
/**
 * The AWS service a host belongs to, or null. Matches by exact suffix on a dot boundary, so "notamazonaws.com" is not AWS.
 * Seeing a call to such a host shows the page talks to AWS at runtime; it says nothing about who owns the account.
 */
export function awsServiceHost(host: string): string | null {
  const h = host.toLowerCase().replace(/\.$/, "");
  const is = (suffix: string) => h === suffix || h.endsWith(`.${suffix}`);
  if (is("amazonaws.com") || is("on.aws")) {
    const labels = h.split(".");
    if (is("on.aws")) return labels.includes("lambda-url") ? "lambda-url" : "on.aws";
    const known = ["execute-api", "lambda", "appsync-api", "appsync", "cognito-idp", "cognito-identity", "s3", "dynamodb", "bedrock-runtime", "bedrock-agent-runtime", "bedrock"];
    const hit = labels.find((l) => known.includes(l) || l.startsWith("s3-") || l.startsWith("lambda-url"));
    return hit ?? "amazonaws.com";
  }
  if (is("awsapprunner.com")) return "apprunner";
  if (is("amplifyapp.com")) return "amplify";
  return null;
}

