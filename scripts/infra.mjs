// The check workers' AWS resources, in one place (template: infra/probes-worker.yaml, stack "reamplify-probes").
//   npm run infra -- plan                  what would be created, with prices (creates nothing)
//   npm run infra -- deploy --yes          create or update the stack and the token parameter
//   npm run infra -- bundle                build the worker bundle locally only (for testing it)
//   npm run infra -- build                 bundle the worker, build its image in CodeBuild, push to ECR
//   npm run infra -- start --tasks 3       start up to 10 worker tasks; each stops itself after a quiet minute
//   npm run infra -- status                stack, running tasks, everything tagged Project=reamplify
//   npm run infra -- destroy --yes         stop tasks, empty the bucket, delete the stack and the token parameter
// Uses the AWS CLI with the caller's own credentials. Nothing here runs on a schedule.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const STACK = "reamplify-probes", REGION = process.env.AWS_REGION ?? "us-east-1", PARAM = "/reamplify/probes/worker-token";
const API = process.env.PROBES_API ?? "https://reamplify.amplify.app";
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => rest.includes(`--${n}`);
const opt = (n, d) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : d; };
function aws(args, { json = true, quiet = false, input } = {}) {
  const r = spawnSync("aws", [...args, "--region", REGION, ...(json ? ["--output", "json"] : [])], { encoding: "utf8", ...(input !== undefined ? { input } : {}) });
  if (r.status !== 0) { if (quiet) return null; console.error(r.stderr.trim()); process.exit(1); }
  return json && r.stdout.trim() ? JSON.parse(r.stdout) : r.stdout;
}
const outputs = () => {
  const s = aws(["cloudformation", "describe-stacks", "--stack-name", STACK], { quiet: true });
  return s ? Object.fromEntries((s.Stacks[0].Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue])) : null;
};
const tokenFromEnv = () => { try { return /^PROBES_WORKER_TOKEN=(\S+)$/m.exec(readFileSync(".env", "utf8"))?.[1]; } catch { return undefined; } };
function defaultNetwork() {
  const vpc = aws(["ec2", "describe-vpcs", "--filters", "Name=isDefault,Values=true"]).Vpcs[0];
  if (!vpc) { console.error("This region has no default VPC. The workers need public subnets (no NAT gateway, to avoid its hourly cost)."); process.exit(1); }
  const subnets = aws(["ec2", "describe-subnets", "--filters", `Name=vpc-id,Values=${vpc.VpcId}`, "Name=map-public-ip-on-launch,Values=true"]).Subnets.map((s) => s.SubnetId);
  return { vpc: vpc.VpcId, subnets };
}
// Prices read from the AWS Pricing API on 2026-12-27, us-east-1 on-demand.
const PRICE = { vcpuHour: 0.04048, gbHour: 0.004445, buildMinute: 0.005 };
const TASK_HOUR = 2 * PRICE.vcpuHour + 4 * PRICE.gbHour;
/** The worker as one file, as the image runs it. playwright and axe-core are installed in the image. */
async function bundleWorker() {
  const { build } = await import("esbuild");
  mkdirSync("data/infra", { recursive: true });
  await build({ entryPoints: ["scripts/worker.ts"], bundle: true, platform: "node", target: "node22", format: "esm", outfile: "data/infra/worker.mjs", external: ["playwright", "axe-core"], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" }, logLevel: "warning" });
  return "data/infra/worker.mjs";
}

if (cmd === "plan") {
  aws(["cloudformation", "validate-template", "--template-body", readFileSync("infra/probes-worker.yaml", "utf8")]);
  console.log(`Stack ${STACK} in ${REGION} (template valid). Every resource tagged Project=reamplify, deleted with the stack.

Created by deploy:
  S3 bucket            worker source for CodeBuild, private, objects expire after 7 days
  ECR repository       the worker image, keeps the last 3 images, emptied on delete
  CodeBuild project    builds the image (small Linux machine), runs only when you run "build"
  ECS cluster          empty container for tasks, no charge by itself
  ECS task definition  2 vCPU, 4 GB, Fargate, NO task role (the container gets no AWS credentials)
  2 IAM roles          one for CodeBuild (push to this repository), one for ECS (pull image, write logs, read the token)
  2 log groups         build logs kept 7 days, worker logs 14 days
  security group       outbound only, in the default VPC
  SSM parameter        ${PARAM} (SecureString, the worker token), created outside the stack, deleted by destroy

Cost, from AWS list prices (us-east-1):
  idle                 nothing runs; storage of one image in ECR and a few log lines (not measured until deployed)
  a worker task        USD ${TASK_HOUR.toFixed(4)} per hour while it runs (${PRICE.vcpuHour}/vCPU-h x 2 + ${PRICE.gbHour}/GB-h x 4), plus a public IPv4 address while running
  an image build       USD ${PRICE.buildMinute} per build minute (estimate 8 to 12 minutes, so about USD 0.04 to 0.06)
  a site job           measured locally at about 5 minutes with both AI testers, so about USD ${(TASK_HOUR * 5 / 60).toFixed(4)} of Fargate time each, plus the Nova calls (billed through the server)
No NAT gateway, no load balancer, no always-on service.`);
} else if (cmd === "deploy") {
  if (!flag("yes")) { console.error("This creates billable AWS resources. Run `npm run infra -- plan` first, then add --yes."); process.exit(2); }
  const token = tokenFromEnv();
  if (!token) { console.error("PROBES_WORKER_TOKEN is missing from .env."); process.exit(1); }
  const exists = aws(["ssm", "get-parameter", "--name", PARAM], { quiet: true });
  aws(["ssm", "put-parameter", "--name", PARAM, "--type", "SecureString", "--value", token, ...(exists ? ["--overwrite"] : ["--tags", "Key=Project,Value=reamplify", "Key=Component,Value=probes-worker"])]);
  const net = defaultNetwork();
  aws(["cloudformation", "deploy", "--stack-name", STACK, "--template-file", "infra/probes-worker.yaml", "--capabilities", "CAPABILITY_IAM", "--parameter-overrides", `VpcId=${net.vpc}`, `ApiUrl=${API}`, `TokenParameterName=${PARAM}`, "--tags", "Project=reamplify", "Component=probes-worker", "--no-fail-on-empty-changeset"], { json: false });
  console.log("deployed", JSON.stringify(outputs(), null, 2));
} else if (cmd === "build") {
  const o = outputs();
  if (!o) { console.error("Deploy the stack first."); process.exit(1); }
  await bundleWorker();
  const { zipSync } = await import("fflate");
  const zip = zipSync({ "Dockerfile": readFileSync("infra/worker/Dockerfile"), "package.json": readFileSync("infra/worker/package.json"), "start.sh": Buffer.from(readFileSync("infra/worker/start.sh", "utf8").replace(/\r\n/g, "\n")), "worker.mjs": readFileSync("data/infra/worker.mjs") });
  writeFileSync("data/infra/worker-source.zip", zip);
  aws(["s3", "cp", "data/infra/worker-source.zip", `s3://${o.SourceBucket}/worker-source.zip`], { json: false });
  const id = aws(["codebuild", "start-build", "--project-name", o.BuildProject]).build.id;
  console.log("building", id);
  for (;;) {
    await new Promise((r) => setTimeout(r, 15_000));
    const b = aws(["codebuild", "batch-get-builds", "--ids", id]).builds[0];
    process.stdout.write(`  ${b.currentPhase} ${b.buildStatus}\n`);
    if (b.buildStatus !== "IN_PROGRESS") { console.log(b.buildStatus === "SUCCEEDED" ? `image pushed to ${o.RepositoryUri}:latest` : `build ${b.buildStatus}: see log group in the stack`); if (b.buildStatus !== "SUCCEEDED") process.exit(1); break; }
  }
} else if (cmd === "bundle") {
  console.log("bundled", await bundleWorker(), "(local only, nothing uploaded)");
} else if (cmd === "start") {
  const o = outputs();
  if (!o) { console.error("Deploy the stack first."); process.exit(1); }
  const n = Math.min(10, Math.max(1, Number(opt("tasks", "1"))));
  const net = defaultNetwork();
  const r = aws(["ecs", "run-task", "--cluster", o.Cluster, "--task-definition", o.TaskDefinition, "--launch-type", "FARGATE", "--count", String(n), "--propagate-tags", "TASK_DEFINITION", "--network-configuration", `awsvpcConfiguration={subnets=[${net.subnets.join(",")}],securityGroups=[${o.SecurityGroup}],assignPublicIp=ENABLED}`]);
  console.log(`started ${r.tasks.length} task(s)${r.failures.length ? `, failures: ${JSON.stringify(r.failures)}` : ""}. Each stops after a quiet minute.`);
} else if (cmd === "status") {
  const s = aws(["cloudformation", "describe-stacks", "--stack-name", STACK], { quiet: true });
  console.log(`stack: ${s ? s.Stacks[0].StackStatus : "not deployed"}`);
  const o = outputs();
  if (o) { const t = aws(["ecs", "list-tasks", "--cluster", o.Cluster, "--desired-status", "RUNNING"]).taskArns; console.log(`running worker tasks: ${t.length}`); }
  const tagged = aws(["resourcegroupstaggingapi", "get-resources", "--tag-filters", "Key=Project,Values=reamplify"]).ResourceTagMappingList.map((x) => x.ResourceARN);
  console.log(`resources tagged Project=reamplify (${tagged.length}):\n  ${tagged.join("\n  ")}`);
  console.log(`token parameter: ${aws(["ssm", "get-parameter", "--name", PARAM], { quiet: true }) ? "present" : "absent"}`);
} else if (cmd === "destroy") {
  if (!flag("yes")) { console.error("This deletes the check workers' AWS resources. Add --yes."); process.exit(2); }
  const o = outputs();
  if (o) {
    for (const arn of aws(["ecs", "list-tasks", "--cluster", o.Cluster]).taskArns) aws(["ecs", "stop-task", "--cluster", o.Cluster, "--task", arn, "--reason", "destroy"]);
    aws(["s3", "rm", `s3://${o.SourceBucket}`, "--recursive"], { json: false, quiet: true });
  }
  aws(["cloudformation", "delete-stack", "--stack-name", STACK], { json: false });
  aws(["cloudformation", "wait", "stack-delete-complete", "--stack-name", STACK], { json: false });
  aws(["ssm", "delete-parameter", "--name", PARAM], { json: false, quiet: true });
  console.log("destroyed. Run `npm run infra -- status` to confirm nothing tagged remains.");
} else {
  console.error("Usage: npm run infra -- plan | deploy --yes | build | start [--tasks N] | status | destroy --yes");
  process.exit(2);
}
