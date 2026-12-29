# JSON Schema Knowledge Pack

A reusable, open Knowledge Pack about JSON Schema 2020-12: core and validation
keywords, formats/content/references, and validation safety at a trust boundary.
Written as original summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `b7a3f3f420e2db3cdf15f3652e6be91fe08f8bcbf830f25451505980435f3014`
- **stateRoot:** `sha256-de61cb6b6bbe86a917f0dfd56f32875e3370e4ba12393e8f13180d7ad3fe1f52`

## Sources

| File | Topic |
| --- | --- |
| [`sources/json-schema-core-and-validation.md`](sources/json-schema-core-and-validation.md) | Dialect, core keywords, validation keywords, evaluation order |
| [`sources/json-schema-formats-and-refs.md`](sources/json-schema-formats-and-refs.md) | Format/content vocabularies, `$ref`/`$dynamicRef`, recursion |
| [`sources/json-schema-validation-safety.md`](sources/json-schema-validation-safety.md) | Numbers, regex DoS, object/array pitfalls, remote `$ref` SSRF |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/json-schema-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/json-schema-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "schema" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "b7a3f3f420e2db3cdf15f3652e6be91fe08f8bcbf830f25451505980435f3014",
  "stateRoot": "sha256-de61cb6b6bbe86a917f0dfd56f32875e3370e4ba12393e8f13180d7ad3fe1f52",
  "bundleSha256": "sha256-efa877d4641c67d171102e64f0735c8b687c9321c14157a78efb34cc796b221a",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
