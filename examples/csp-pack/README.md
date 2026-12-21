# Content-Security-Policy Knowledge Pack

A reusable, open Knowledge Pack about Content-Security-Policy Level 3: the policy
model and delivery, the source-expression grammar and matching order, and deployment
with known bypasses. Written as original summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `abdb4c463abe3078ffdffc9f34f760c10a9882ac7d2ab28d93f42fd566965ac5`
- **stateRoot:** `sha256-82f8c7ccf2798c28231566d2f24d106dacd8497b1fec4b8b10f96cb2c6414aa7`

## Sources

| File | Topic |
| --- | --- |
| [`sources/csp-model.md`](sources/csp-model.md) | Delivery, multiple policies, directives |
| [`sources/csp-source-expressions.md`](sources/csp-source-expressions.md) | Keywords, hosts, matching order |
| [`sources/csp-deployment-and-bypass.md`](sources/csp-deployment-and-bypass.md) | Baseline policy, nonces, bypasses, reporting |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/csp-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/csp-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "directive" LIMIT 5`, evaluates `verification/policy.json`,
synthesizes the audit receipt the MCP server would write, then runs the portable
receipt workflow:

- `knolo receipt export <id> --audit-dir ... --policy ... --redact`
- `knolo receipt verify verification/search.receipt.json --pack verification/knowledge.v5`
- `knolo receipt cite verification/search.receipt.json --pack verification/knowledge.v5`

It also tampers with the replayed query plan and checks that verification fails.
`verification/` holds the exported bundle and the recorded reports.

## Recorded run

```json
{
  "ok": true,
  "byteSha256": "abdb4c463abe3078ffdffc9f34f760c10a9882ac7d2ab28d93f42fd566965ac5",
  "stateRoot": "sha256-82f8c7ccf2798c28231566d2f24d106dacd8497b1fec4b8b10f96cb2c6414aa7",
  "bundleSha256": "sha256-299548b5e38573e8659d7c6c88e4ca2ec1a9cb2f27acd32bd3a97ef789e329e8",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
