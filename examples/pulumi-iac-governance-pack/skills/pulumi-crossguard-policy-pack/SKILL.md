# Pulumi CrossGuard Policy-as-Code & Component Testing

## Operational Rules
- Enforce baseline cloud security invariants (no public S3 buckets, mandatory encryption at rest, approved instance families, required cost tags) via CrossGuard Policy Packs set to `enforcementLevel: "mandatory"` on production stacks.
- Use `advisory` enforcement during initial policy rollout so teams can remediate legacy resources without blocking urgent hotfixes, then promote to `mandatory`.
- Write fast unit tests with `pulumi.runtime.setMocks(...)` for custom ComponentResources to verify IAM policies, CIDR math, and tagging logic offline in CI.
- Pin exact provider plugin versions in `package.json` or `go.mod` and run `pulumi plugin ls` checks so upgrades remain reproducible.

## Verification Checklist
- Run `pulumi preview --policy-pack ./policies` in CI and verify zero mandatory violations.
- Confirm mock unit tests cover every shared ComponentResource before publishing internal packages.\n