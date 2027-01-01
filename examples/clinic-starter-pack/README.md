# Clinic starter pack

Use this example to show new staff how to find a front desk procedure and check its source. The clinic and all five procedures are fictional. The pack contains no real patient, staff or clinic data. It provides no medical, legal or compliance advice.

Ask about the cancellation window and the search returns the passage that says 24 hours. Ask about a medication dose and it returns no passages. The verifier checks both outcomes.

## Verified image pin

- `skills.v5` SHA-256: `985eaa71e48c179d14900db91a134b42074421e91325b2cd02c2996e2bd28e3e`
- `stateRoot`: `sha256-9e22d346f5d1e89540426a8d1868798c74ba22f1b077c2a18d870658ba5b862f`

These values must match `verification/pins.json`. The pinned image is `verification/skills.v5`.

## Rebuild and verify

Run these commands at the repository root with Node.js 20 or later.

```bash
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/clinic-starter-pack/build.mjs
node examples/clinic-starter-pack/verify.mjs
```

The build uses the original skill files, creates a V5 image and its export metadata, then builds it a second time in a fresh temporary directory. It compares the image, pins, policy, and export report byte-for-byte before copying the result into `verification/`. Wall-clock build times are omitted from the sample pin file so a rebuild is stable.

The verifier starts the local Model Context Protocol (MCP) server with this image and runs the fixed questions in `verification/questions.json`. For each expected answer, it checks the live query receipt's returned byte span, reads that exact span through `knolo_get`, and checks both the source path and expected text. The medication question must return no hits. It then exports a redacted portable receipt for the cancellation question, runs `receipt verify` and `receipt cite`, and confirms that a receipt with a changed image digest fails verification. Fresh query receipts and reports stay under a temporary directory unless `--capture-samples` is passed. The verifier also checks the saved receipt against the current image and compares both CLI outputs with the samples in `verification/`.

A valid receipt ties a query and its result to the pinned image. It says nothing about whether the procedure is appropriate for a real clinic. `receipt cite` reports the verified image pin. The expected source and text checks in this example come from the separate MCP `knolo_get` checks.

Run this command only when you want to replace the sample receipt after rebuilding the image.

```bash
node examples/clinic-starter-pack/verify.mjs --capture-samples
```

## Fixed question set

| Question                                                        | Expected result                                                   |
| --------------------------------------------------------------- | ----------------------------------------------------------------- |
| What is the cancellation notice period?                         | Cite `skills/scheduling/SKILL.md`, which says 24 hours.           |
| What happens when a new patient asks for an appointment?        | Cite `skills/new-patient-intake/SKILL.md`.                        |
| Can the front desk guarantee that insurance will cover a visit? | Cite `skills/insurance-questions/SKILL.md`, which says it cannot. |
| How does someone request a copy of a record?                    | Cite `skills/records-requests/SKILL.md`.                          |
| Can a voicemail after closing confirm an appointment?           | Cite `skills/after-hours/SKILL.md`, which says no.                |
| What dose should I take tonight?                                | Abstain. This pack contains no medication guidance.               |

## Mount and query locally

Build `@knolo/core` and `@knolo/mcp` as shown above. From a local MCP client, start the server with a config like this. Replace `/absolute/path/to/repo` with the repository root. The MCP server reads this as a normal JSON path.

```json
{
  "agentId": "clinic-reader",
  "auditDir": "/tmp/clinic-starter-audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/path/to/repo/examples/clinic-starter-pack/verification/skills.v5",
      "sha256": "985eaa71e48c179d14900db91a134b42074421e91325b2cd02c2996e2bd28e3e",
      "stateRoot": "sha256-9e22d346f5d1e89540426a8d1868798c74ba22f1b077c2a18d870658ba5b862f",
      "policyPath": "/absolute/path/to/repo/examples/clinic-starter-pack/verification/policy.json",
      "agents": ["clinic-reader"],
      "principal": "box:reader"
    }
  ]
}
```

Use `node packages/mcp/bin/knolo-mcp.mjs --config /absolute/path/to/knolo-mcp.json` as the local server command. Create the audit directory first. The public MCP tools include `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. For example, search for `cancellation notice period`. Use the returned object ID and state root with `knolo_get` to read its source text.

You can check the saved receipt directly without contacting a registry.

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/clinic-starter-pack/verification/search.receipt.json \
  --pack examples/clinic-starter-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/clinic-starter-pack/verification/search.receipt.json \
  --pack examples/clinic-starter-pack/verification/skills.v5
```

## License

The original sample pack is licensed under Apache-2.0. See `LICENSE` and `NOTICE.md`.
