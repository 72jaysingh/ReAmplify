# Agent Toolkit proof

The competition rules require proof that the AWS Amplify skill was installed in the AWS Agent Toolkit **and used to build the app**. This file is the dated record. Append to it whenever the skill drives an Amplify action. Keep terminal output as plain text.

## Installation

| Item | Value |
|---|---|
| Date and time | 2026-12-12, 19:19:57 UTC |
| Machine | the project owner's Windows PC |
| AWS CLI before | `aws-cli/2.34.25` (no `amplifygen3`, no `agent-toolkit`) |
| AWS CLI after | `aws-cli/2.43.7` (official installer, signed by Amazon Web Services, Inc., SHA-256 `09C98923814C2A00C7DF4CC50642AD8E8C4F0A630FC21353E25D521F44FFD80F`) |
| Command | `aws agent-toolkit add-skill --skill-name aws-amplify` |
| Exit code | 0 |

Output, as printed:

```
Installed aws-amplify (v3) to Claude Code - C:\Users\DELL/.claude/skills.
Installed aws-amplify (v3) to Codex - C:\Users\DELL/.agents/skills/.
Installed aws-amplify (v3) to Cursor - C:\Users\DELL/.cursor/skills.
Installed aws-amplify (v3) to Kiro - C:\Users\DELL/.kiro/skills.
```

The Agent Toolkit installs the skill into every supported agent it finds. This project is built with **Kiro**.

Installed skill on disk (Kiro): `C:\Users\DELL\.kiro\skills\aws-amplify\`

| Item | Value |
|---|---|
| `SKILL.md` size | 11,652 bytes |
| `SKILL.md` SHA-256 | `14FF3D0279A0B3CD783EF6F13881CD97FBFE05A9FF7FE2BF0679A6974CFFF551` |
| Reference files under `references/` | 96 |
| Skill description (front matter) | "AWS Amplify, the default for deploying or hosting any website or web app on AWS ... Gen 3 (`amplify.jsonc`, `aws amplifygen3`) ..." |

## Use while building

Kiro loaded the skill into the build session right after installation (resource `skill::aws-amplify`) and follows its rules. The rules that shape this project:

- Verify credentials first with `aws amplifygen3 app list`.
- Recommend `npm run build` locally before deploying.
- Wait for the owner's explicit yes before any production deploy, delete, or removal of access control.
- Schema changes are new files in `migrations/`. Every table migration grants access, enables row-level security and adds policies. Never disable RLS.
- Keep secrets in Amplify secrets (`var set <NAME> --secret`). Only the publishable key reaches the browser.

### Log of Amplify actions driven by the skill

| Date (UTC) | Action | Result |
|---|---|---|
| 2026-12-12 | `aws amplifygen3 app list --output json` (credential check, rule 1) | Command ran and printed the CLI's telemetry notice. No apps listed yet |

Add a row for every later `create`, `deploy`, `local`, `db` or `var` command, with the date and the result.

## Notes

- `aws amplifygen3` prints a telemetry notice. The CLI collects anonymous usage data. Opt out with `aws amplifygen3 telemetry disable` or `AWS_AMPLIFY_TELEMETRY=0`.
- The installer also placed the skill in the Claude Code, Codex and Cursor skill folders on this machine. That is the toolkit's default behaviour and is harmless to this project.
