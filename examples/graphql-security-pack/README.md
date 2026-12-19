# GraphQL API Security & Hardening Pack

An Apache-2.0 Knowledge Image for AI agents and engineers reviewing or hardening GraphQL APIs. It packages five concise, operational checklists covering the highest-impact GraphQL failure modes:

- `skills/depth-and-complexity-limits/SKILL.md` — AST query depth caps, static complexity budgets, alias limits, and resolver timeouts
- `skills/resolver-authorization-and-idor/SKILL.md` — service-layer BOLA/IDOR guards, Relay `node(id)` ownership checks, and per-request tenant-scoped `DataLoader` isolation
- `skills/batching-and-rate-limiting/SKILL.md` — HTTP array batching and alias-batching brute-force defenses, cost-based rate limits, and persisted-query allowlists
- `skills/introspection-and-error-leakage/SKILL.md` — disabling production `__schema`/`__type` introspection, field suggestions, and stack-trace leakage
- `skills/injection-and-csrf-boundaries/SKILL.md` — parameterized resolver queries, CSRF-safe `Content-Type`/preflight enforcement, URL scalar SSRF checks, and federated subgraph isolation

No model calls and no private data were used.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `12a74193653add5580c3f957f3e8c6a99adccd9b61dca5d3dc2dcb394be4cc4e` |
| State   | `sha256-aa3ca5d0a93c66009735cd6ddd335b8d3390fcfa1f493a658cba18e847120739` |
| Bytes   | 26,702 |
| Chunks  | 20 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`; `verification/pins.json` and `verification/export-report.json` record the same pin.

## Verify the committed image and receipt workflow

From the repository root, with `@knolo/core` and `@knolo/box` built:

```bash
node examples/graphql-security-pack/verify.mjs
```

This offline script:

1. Verifies `verification/skills.v5` against `verification/pins.json` (SHA-256 and `stateRoot`).
2. Mounts the image and runs `FROM chunk SEARCH "DataLoader" LIMIT 5` under `verification/policy.json`.
3. Exports a redacted portable receipt bundle with `knolo receipt export --redact`.
4. Verifies the bundle with `knolo receipt verify` (`integrity: "record-and-replay"`, `redactedCaller: true`).
5. Produces a `knolo-verified-answer-v1` citation with `knolo receipt cite`.
6. Alters a replayed query plan term and confirms `knolo receipt verify` rejects the tampered bundle.

A receipt is an integrity check. It does not mean a claim is proven.

## Rebuild from source

```bash
node examples/graphql-security-pack/build.mjs
node examples/graphql-security-pack/verify.mjs --write
```

## Mount over `@knolo/mcp`

Point a `knolo-mcp.json` mount at the absolute path to `examples/graphql-security-pack/verification/skills.v5` with `sha256` and `stateRoot` from `verification/pins.json`, then start:

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

See [docs/guides/pack-share-mount.md](../../docs/guides/pack-share-mount.md) and [docs/guides/receipt-bundle.md](../../docs/guides/receipt-bundle.md) for the full mount and receipt workflow.

---

## License

Apache-2.0
