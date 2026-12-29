# PostgreSQL RLS & Multi-Tenant Isolation Knowledge Pack

An Apache-2.0, local-first Knolo Knowledge Image (`verification/skills.v5`) that
packs five practical checklists for auditing and building multi-tenant PostgreSQL
Row-Level Security (RLS) systems without silent tenant-isolation bypasses.

> A receipt is an integrity check. It proves which pinned image bytes, state
> root, policy, and deterministic query replay produced the returned hits. It
> does not mean a claim is proven.

## Pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Image      | `verification/skills.v5`                                                |
| `sha256` | `02aba6ca7d4792c03e66b6cd28672348649ef629e8eb56f0fdeecd580eab57a8`      |
| `stateRoot` | `sha256-5a5af43447dda3fb2f0575533e7b56ab4f688f838349924ce5c9964b137f6ba3` |
| Bytes      | 23,810                                                                    |
| Chunks     | 15                                                                        |
| License    | Apache-2.0                                                                |

`verification/pins.json` records the same pin and `verification/export-report.json`
confirms `findings: []` under `knolo-box export --license Apache-2.0`.

## Contents

| Skill | What it covers |
| ----- | -------------- |
| `rls-policy-enforcement-and-bypass` | `ENABLE` vs `FORCE ROW LEVEL SECURITY`, `BYPASSRLS`/`SUPERUSER` audit, `USING` vs `WITH CHECK`, `PERMISSIVE` vs `RESTRICTIVE` policies |
| `connection-pooling-and-tenant-context` | `SET LOCAL` / `set_config(..., true)`, PgBouncer transaction-pooling bleed, fail-closed `NULLIF(current_setting(...), '')::uuid` |
| `views-functions-and-privilege-escalation` | PostgreSQL 15+ `security_invoker = true` and `security_barrier = true`, `SECURITY DEFINER` + `search_path`, materialized views |
| `rls-query-planning-and-indexing` | Scalar subselect `InitPlan` caching, leading `(tenant_id, ...)` composite B-tree indexes, `LEAKPROOF` operators, `EXPLAIN (ANALYZE, BUFFERS)` |
| `multi-tenant-schema-and-migration-safety` | Composite `(tenant_id, id)` foreign keys, tenant-scoped `UNIQUE` constraints, CI `pg_class`/`pg_policies` audit query |

## Rebuild

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/postgres-rls-multi-tenant-pack/build.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

## Mount over `@knolo/mcp`

Use `knolo-mcp.example.json` (replacing the placeholder paths with absolute
paths on your machine):

```json
{
  "agentId": "postgres-rls-auditor",
  "auditDir": "/absolute/path/to/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/path/to/examples/postgres-rls-multi-tenant-pack/verification/skills.v5",
      "sha256": "02aba6ca7d4792c03e66b6cd28672348649ef629e8eb56f0fdeecd580eab57a8",
      "stateRoot": "sha256-5a5af43447dda3fb2f0575533e7b56ab4f688f838349924ce5c9964b137f6ba3",
      "policyPath": "/absolute/path/to/examples/postgres-rls-multi-tenant-pack/verification/policy.json",
      "agents": ["postgres-rls-auditor"],
      "principal": "box:reader"
    }
  ]
}
```

Start the published MCP server:

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/path/to/knolo-mcp.json
```

## Verify and test locally

Run the end-to-end verification script (mounts `verification/skills.v5` over
live `@knolo/mcp` stdio, runs `knolo_status`, `knolo_verify`, and
`knolo_search`, exports a redacted receipt bundle, verifies and cites it, and
confirms a tampered copy is rejected):

```bash
node examples/postgres-rls-multi-tenant-pack/verify.mjs
```

Run the test suite:

```bash
node --test examples/postgres-rls-multi-tenant-pack/pack.test.mjs
```

## Recorded verification output

The committed bundle `verification/search.receipt.json` was produced by a live
`@knolo/mcp` `knolo_search` call for `FORCE ROW LEVEL SECURITY BYPASSRLS`
and exported with `knolo receipt export --redact`.

`knolo receipt verify verification/search.receipt.json --pack verification/skills.v5`:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_b1820a0240c5498281983c1b",
  "byteSha256": "02aba6ca7d4792c03e66b6cd28672348649ef629e8eb56f0fdeecd580eab57a8",
  "stateRoot": "sha256-5a5af43447dda3fb2f0575533e7b56ab4f688f838349924ce5c9964b137f6ba3",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite verification/search.receipt.json --pack verification/skills.v5`:

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-9c65e9e1b6e9246ae1f3177801dcbccda1c1d14b2797f43064f537653f61eb17",
  "pack": {
    "byteSha256": "02aba6ca7d4792c03e66b6cd28672348649ef629e8eb56f0fdeecd580eab57a8",
    "stateRoot": "sha256-5a5af43447dda3fb2f0575533e7b56ab4f688f838349924ce5c9964b137f6ba3"
  }
}
```

Tamper verification (`verification/search.verify-tampered.json`):

```json
{
  "ok": false,
  "exitCode": 1,
  "error": "knolo: Receipt bundle query result mismatch: V5 query result root mismatch."
}
```

## License

Apache License 2.0 (see repository [LICENSE](../../LICENSE)).
