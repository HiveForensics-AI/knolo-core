# Legal Starter Pack (Fictional Law Firm Policies)

> **Orientation sample only — NOT legal, medical, ethics, or compliance advice.**
> All policies, retention schedules, roles, and entity names in this starter pack ("Northbridge Sample Law LLP") are **100% original, fictional sample material** created to demonstrate offline Knolo V5 Knowledge Image packing, deterministic MCP retrieval, abstention on out-of-scope questions, and portable receipt verification. No real client, patient, or firm data and no third-party copyrighted policy text are included. Consult qualified legal counsel for real-world practice policies.

No secrets, private data, hosted vector database, model calls, or remote query service are used. Both image rebuild and receipt verification run locally and offline.

## Included sample policies

- `skills/client-intake/SKILL.md` — provisional intake tickets, pre-engagement confidential-upload prohibition, engagement letter & IOLTA trust retainer boundary, and declination notices.
- `skills/conflict-checks/SKILL.md` — mandatory pre-matter conflict clearance by the Conflicts and Intake Clearance Officer, lateral-hire screening, waivers, and General Counsel ethical walls.
- `skills/document-retention/SKILL.md` — matter closing workflow, seven-year standard closed matter file retention schedule, Legal Hold suspension override, and destruction certificates.
- `skills/confidentiality/SKILL.md` — approved encrypted firm repositories, prohibition on unapproved external generative AI endpoints and personal cloud drives, clean-desk controls, and two-hour incident reporting.
- `skills/client-communications/SKILL.md` — one-business-day inquiry acknowledgment, fourteen-day milestone updates, approved communication channels, and fifteen-percent budget variance advance alerts.

## Verified image pin

- `skills.v5` SHA-256: `d35dbc022f692c9a9f13fce0f2cd5ad68d7e2d78c345dffcbb89735ddce828dd`
- `stateRoot`: `sha256-a30997ec184bd431dda8b7e94f8739dd5e1024e7f1a907dee3fc07d1ac629963`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image with `build.mjs` and update these two values from `verification/pins.json`; `verify.mjs` asserts that the `README.md` pins and `verification/skills.v5` bytes match `verification/pins.json`.

## Fixed evaluation question set (`questions.json`)

`verify.mjs` runs every question in `questions.json` against the mounted `verification/skills.v5` image over the local `@knolo/mcp` stdio server:

| ID                                   | Question                                                                                             | Expected behavior                                    | Expected cited source                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------- |
| `retention-closed-matters`           | How long do we keep closed matter files?                                                             | Cite (`seven years`)                                 | `skills/document-retention/SKILL.md`    |
| `conflict-check-owner`               | Who runs a conflict check before opening a matter?                                                   | Cite (`Conflicts and Intake Clearance Officer`)      | `skills/conflict-checks/SKILL.md`       |
| `intake-pre-engagement-uploads`      | Can a prospective client upload confidential documents before an engagement letter is countersigned? | Cite (`countersigned engagement letter`)             | `skills/client-intake/SKILL.md`         |
| `confidentiality-external-ai`        | Are unapproved external generative AI tools permitted for privileged client records?                 | Cite (`unapproved external generative AI endpoints`) | `skills/confidentiality/SKILL.md`       |
| `client-inquiry-acknowledgment`      | How quickly must active client inquiries be acknowledged?                                            | Cite (`one business day`)                            | `skills/client-communications/SKILL.md` |
| `abstain-maritime-salvage-financing` | Does the firm offer contingency fee financing for maritime salvage arbitrations?                     | **Abstain** (`0` hits, `match: "none"`)              | _(none — out of scope)_                 |

## Mount and query locally over MCP

Create a local `knolo-mcp.json` pointing to `verification/skills.v5`, `verification/policy.json`, and its pin from `verification/pins.json`, then start `@knolo/mcp`:

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/path/to/knolo-mcp.json
```

Or add the mount with the CLI:

```bash
node packages/cli/bin/knolo.mjs mount add \
  examples/legal-starter-pack/verification/skills.v5 \
  --id legal-starter \
  --policy examples/legal-starter-pack/verification/policy.json \
  --config ./knolo-mcp.json
```

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/legal-starter-pack/build.mjs
node examples/legal-starter-pack/verify.mjs
```

`build.mjs` deterministically builds `verification/skills.v5`, `verification/pins.json`, `verification/policy.json`, and `verification/export-report.json`. `verify.mjs` checks the committed sample receipt, starts the local `@knolo/mcp` stdio server, runs all six questions (including the abstention check), exports the live query receipt with `knolo receipt export --redact`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that a tampered image digest fails closed with a non-zero exit code. Fresh runtime receipts are written only inside an OS temporary directory so CI never dirties the checkout. A receipt proves integrity and replay against the pinned image, not that a policy statement is legally valid or true.

Direct CLI verify and cite against the committed sample receipt:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/legal-starter-pack/verification/search.receipt.json \
  --pack examples/legal-starter-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/legal-starter-pack/verification/search.receipt.json \
  --pack examples/legal-starter-pack/verification/skills.v5
```

## License and contribution disclosure

Licensed under Apache-2.0 (`LICENSE`); see `NOTICE.md` for fictional-sample disclaimers. Prepared with AI coding agent assistance under human direction and verified locally.
