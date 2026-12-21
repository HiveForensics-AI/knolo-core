# MCP Secret Redaction and Verifiable Audit Receipts

Use this checklist to prevent credential leakage and to produce tamper-evident audit receipts for MCP knowledge queries and tool executions.

## Secret and PII hygiene

1. Never include environment variables, API keys, bearer tokens, private keys, or raw connection strings in tool responses, error messages, or audit logs.
2. Run pre-publish and pre-export secret scanners before packaging local documentation or skills into a Knowledge Image. Keep private memory and raw transcripts out of public packs.
3. Scrub stack traces and absolute host paths before returning errors to untrusted clients so internal infrastructure details are not disclosed.

## Deterministic pinning and portable receipts

1. Pin every mounted Knowledge Image by both its exact file digest (`sha256`) and its cryptographic `stateRoot`, refusing to mount if either check fails.
2. Emit structured query receipts to an isolated audit directory for every read operation so downstream reviewers can inspect which mounted pack and objects answered a query.
3. Export shareable receipts with caller redaction enabled (`knolo receipt export <id> --redact`) so local host identifiers are stripped while preserving full replay integrity.
4. Verify exported bundles against the pinned pack (`knolo receipt verify --pack`) and generate machine-readable citations (`knolo receipt cite --pack`). Remember that receipt verification proves integrity and replay against the pinned image, not external factual truth.

## Tamper-detection gate

- Include a negative test in CI that mutates `pack.byteSha256` and `pack.stateRoot` in an exported receipt bundle and asserts that verification exits non-zero.
