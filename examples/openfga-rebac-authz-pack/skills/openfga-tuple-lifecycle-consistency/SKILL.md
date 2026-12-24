# OpenFGA Tuple Write Idempotency & Consistency Hygiene

## Operational Rules
- Synchronize domain ownership mutations with OpenFGA tuple writes using a transactional outbox worker so database commits and permission tuples never permanently drift after partial failures.
- Use `on_duplicate: ignore` and `on_missing: ignore` on idempotent replay writes to keep reconciliation workers safe under at-least-once delivery.
- Use `HIGHER_CONSISTENCY` reads selectively for sensitive post-revocation checks (such as removing an admin from an org) while letting high-QPS UI rendering use `MINIMIZE_LATENCY` cached checks.
- Audit orphan tuples periodically when parent resources are soft-deleted so stale relationships cannot grant access if IDs are reused.

## Verification Checklist
- Verify revoking an admin tuple immediately blocks privileged API calls under `HIGHER_CONSISTENCY`.
- Confirm outbox lag and tuple write error rate metrics remain near zero.\n