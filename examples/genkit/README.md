# Firebase Genkit + Knolo Verified Host Integration

A TypeScript [Firebase Genkit](https://genkit.dev/docs/js/model-context-protocol/)
host integration that mounts pinned Knolo V5 Knowledge Images over live stdio
`@knolo/mcp` via `@genkit-ai/mcp` (`createMcpHost`) and gates answers on
fail-closed receipt verification (`knolo receipt verify` + `knolo receipt cite`)
and host-side policy/binding checks.

Knolo does not call a model and does not read an API key. The host owns the
model. A receipt is an integrity check. It does not mean a claim is proven.

## What this integration provides

- **`mcp-host.json`**: Published stdio host config for `@genkit-ai/mcp`
  (`npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json`, no HTTP port).
- **`src/host.ts`**: Fail-closed `KNOLO_MCP_CONFIG` path validation,
  `createKnoloMcpHost` (`@genkit-ai/mcp` `createMcpHost`), read-only tool
  discovery (`knolo_status`, `knolo_verify`, `knolo_search`, `knolo_get`), draft 2020-12 `$schema` normalization for Genkit's Ajv validator, and
  structured MCP error parsing.
- **`src/receipt-gate.ts`**: Fail-closed receipt gate that runs
  `knolo receipt export --redact`, `knolo receipt verify`, and
  `knolo receipt cite` (`knolo-verified-answer-v1`) and enforces pack pin
  binding, canonical NFKC question binding, non-empty returned-hit span
  binding, verified `.v5` pack span byte & `knolo_get` readback agreement, and
  caller redaction.
- **`src/flow.ts`**: Typed Genkit flows (`knoloVerifiedAnswerFlow` and
  `knoloVerifyReceiptFlow`) that return `status: "verified"` only when every
  check passes, and `status: "abstain"` otherwise.
- **`src/fixtures.ts`**: Offline deterministic multi-pack `.v5` workspace
  builder (authorized policy pack, second distinct pack, deny-all restricted
  pack, and query-only/read-denied pack) written exclusively to `os.tmpdir()`.
- **`src/smoke.ts`** and **`src/test/genkit-host.test.ts`**: Automated offline
  smoke and 28-case `node:test` suite exercising real `@genkit-ai/mcp`, live
  stdio `@knolo/mcp`, and `@knolo/cli` receipt verification/citation.

## Fail-closed abstention table

| Condition                                                    | Result    | Reason                                     |
| ------------------------------------------------------------ | --------- | ------------------------------------------ |
| Mount fails `knolo_verify` (or config is missing / corrupt)  | `abstain` | `MOUNT_UNVERIFIED`                         |
| Blank or invalid query input                                 | `abstain` | `QUERY_INVALID`                            |
| Mount policy denies `query` or `read`                        | `abstain` | `POLICY_DENIED`                            |
| Unwritable audit directory                                   | `abstain` | `AUDIT_UNAVAILABLE`                        |
| Zero matching hits (even with a valid receipt)               | `abstain` | `NO_VERIFIED_EVIDENCE`                     |
| Missing receipt id or missing bundle file                    | `abstain` | `RECEIPT_MISSING`                          |
| `knolo receipt export` failure or unwritable bundle dir      | `abstain` | `RECEIPT_EXPORT_FAILED`                    |
| Tampered receipt bundle or tampered `.v5` pack               | `abstain` | `RECEIPT_VERIFY_FAILED`                    |
| Invalid or mismatched `knolo-verified-answer-v1` citation    | `abstain` | `RECEIPT_CITE_FAILED`                      |
| Valid receipt from a different pinned `.v5` pack             | `abstain` | `PACK_MISMATCH` or `RECEIPT_VERIFY_FAILED` |
| Valid receipt for a different question                       | `abstain` | `QUERY_MISMATCH`                           |
| Claimed span or excerpt disagrees with receipt / `.v5` bytes | `abstain` | `EVIDENCE_NOT_IN_RECEIPT`                  |
| Unredacted caller in bundle when redaction is required       | `abstain` | `CALLER_NOT_REDACTED`                      |

## Reproduce locally

Requires Node.js 20 or newer. First build the workspace Knolo packages from the
repository root:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
```

Then install and run the Genkit integration typecheck, build, automated tests,
and offline smoke:

```bash
cd examples/genkit
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run smoke
```

To run the monorepo MCP contract test without installing `examples/genkit`:

```bash
node --test packages/mcp/test/genkit.test.mjs
```

## Production host configuration

To launch the published stdio server instead of the workspace binary, pass an
absolute `KNOLO_MCP_CONFIG` path (or copy [`mcp-host.json`](mcp-host.json)):

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

See [docs/integrations/genkit.md](../../docs/integrations/genkit.md) and the
[`@knolo/mcp` README](../../packages/mcp/README.md) for server configuration
details.

---

## License

Apache-2.0
