# CNCF OPA Gatekeeper Kubernetes Admission Constraints, Audit-to-Deny Rollouts & Gator CI Tests Knowledge Pack

Original Apache-2.0 engineering runbook covering Gatekeeper ConstraintTemplate Rego authoring, warn/dryrun-before-deny enforcement, gator test CI suites, and webhook fail-safe.

## Included Skills
- `dryrun-warn-before-deny-and-exclusions` - Safe Dryrun/Warn Rollouts & System-Namespace Exemptions
- `gator-ci-testing-and-rego-unit-suites` - Shift-Left gator test CI Gates & ConstraintTemplate Unit Suites
- `referential-sync-bounds-and-audit-tuning` - Bounded Referential Sync Cache & Audit Controller Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 58f9df6b5c417e14f6585bdb047c450bfb534625bffcd45f29bbd9dd6e8a761a`)
- Verified `stateRoot`: `sha256-db7f8047f8d5ed45ecf0cddbee46338a08358471dee3ce74c12a138cea891a74`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opa-gatekeeper-k8s-admission-constraints-pack/build.mjs
node examples/opa-gatekeeper-k8s-admission-constraints-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
