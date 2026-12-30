# Cedar Policy Engine Authorization, Schema Validation & Formal Policy Analysis Knowledge Pack

Original Apache-2.0 engineering runbook covering Cedar default-deny policy evaluation, strict Cedar Schema validation, forbid-wins guardrails, and entity-slice hydration.

## Included Skills
- `schema-driven-policy-validation` - Strict Cedar Schema Validation & CI Policy Testing
- `forbid-wins-guardrails-and-templates` - Forbid-Wins Security Invariants & Linked Policy Templates
- `minimal-entity-slice-and-decision-audit` - Bounded Entity-Slice Loading & Auditable Decision Receipts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 472ea238d990f7ed6c78f54ad26dec48771cc6911e435d81ac1a65bb79f59a56`)
- Verified `stateRoot`: `sha256-20eb2ef10e30e02b12b219c2c43f14f7e91483f92c5b200fd748efff6d453961`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cedar-policy-authorization-verification-pack/build.mjs
node examples/cedar-policy-authorization-verification-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
