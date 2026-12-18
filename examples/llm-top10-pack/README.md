# OWASP LLM Top 10 Knowledge Pack

A reusable, open Knowledge Pack about the OWASP Top 10 for LLM Applications (2025):
the ten risk categories, concrete controls for each, and how to test and keep evidence.
Written as original summaries.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `680c8ae1bc1c6d82d08a6a781cf5ac4ed40f2c843bb5d898341c247b9c25fae2`
- **stateRoot:** `sha256-fe012ae2caa1e210f9e66c0d9a10c8deedf726de75391f59901c2b6b8763ec3a`

## Sources

| File | Topic |
| --- | --- |
| [`sources/owasp-llm-top10.md`](sources/owasp-llm-top10.md) | LLM01–LLM10 with mitigations |
| [`sources/llm-controls.md`](sources/llm-controls.md) | Untrusted output, instruction/data separation, least privilege, retrieval integrity, limits |
| [`sources/llm-evaluation-evidence.md`](sources/llm-evaluation-evidence.md) | What to test and what evidence to keep |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/llm-top10-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/llm-top10-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "injection" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "680c8ae1bc1c6d82d08a6a781cf5ac4ed40f2c843bb5d898341c247b9c25fae2",
  "stateRoot": "sha256-fe012ae2caa1e210f9e66c0d9a10c8deedf726de75391f59901c2b6b8763ec3a",
  "bundleSha256": "sha256-90a353a4cdc8572d4b4a64ddf838dce79909992a76dca1fddc3949f43291c9de",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
