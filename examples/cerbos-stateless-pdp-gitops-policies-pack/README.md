# Cerbos Stateless Policy Decision Point (PDP), GitOps YAML Policies & Derived Roles Testing Knowledge Pack

Original Apache-2.0 engineering runbook covering Cerbos sidecar/service PDP deployment, Git-backed YAML policy testing with cerbos compile, and audit-log compliance.

## Included Skills
- `declarative-resource-and-derived-roles` - Cerbos Resource Policies, Derived Roles & CEL Hygiene
- `cerbos-compile-and-unit-test-gates` - Mandatory Policy Unit Testing & Input Schema Enforcement
- `sidecar-deployment-and-decision-audit-logs` - Sub-Millisecond Sidecar PDPs & Compliance Decision Logs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 74eb84ae3f0eb74cbc31e59e30a44e9df0149f58cfef5ef8032ba2749b2d8080`)
- Verified `stateRoot`: `sha256-b985cbbfe8bba4469948f789f057535319dc8aa8dd88a3623bde8f6081417f48`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cerbos-stateless-pdp-gitops-policies-pack/build.mjs
node examples/cerbos-stateless-pdp-gitops-policies-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
