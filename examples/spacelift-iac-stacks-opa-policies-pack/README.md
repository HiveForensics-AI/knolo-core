# Spacelift Infrastructure-as-Code Stacks, OPA Plan/Approval Policies & Drift Detection Knowledge Pack

Original Apache-2.0 engineering runbook covering Spacelift stack dependencies, Rego plan/trigger/approval policies, private worker pools, and automated drift remediation.

## Included Skills
- `stack-dependencies-and-contexts` - Spacelift Stack Dependency Graphs & Shared Context Hygiene
- `opa-rego-plan-and-approval-policies` - OPA Rego Plan Guardrails & Automated Approval Routing
- `drift-detection-and-private-workers` - Scheduled Drift Detection & Private Worker Pool Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b0dbd62448527b7e597581584df49e3b342e95012e5041b56f09d730b3a640e7`)
- Verified `stateRoot`: `sha256-93e599e423f0054e09b28571928117fbab36e5f3ce6f450d8422b0fbbec584a1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spacelift-iac-stacks-opa-policies-pack/build.mjs
node examples/spacelift-iac-stacks-opa-policies-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
