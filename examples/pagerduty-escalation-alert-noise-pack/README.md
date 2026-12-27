# PagerDuty Event Orchestration, Alert Deduplication Keys & On-Call Escalation Hygiene Knowledge Pack

Incident response reliability for PagerDuty Events API v2 dedup_key auto-resolution, severity-based Event Orchestration routing, and preventing on-call burnout.

## Included Skills
- `pagerduty-dedup-key-and-auto-resolve` - Deterministic dedup_key Correlation, Auto-Resolve Hygiene & Preventing Alert Storms
- `pagerduty-escalation-policies-and-rotations` - Two-Tier Escalation Policies, Follow-the-Sun Rotations & Maintenance Windows
- `pagerduty-alert-review-and-terraform-iac` - Weekly On-Call Interrupt Reviews, Terraform Service Sync & Out-of-Band Health

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0ad615634df4f0817288ce54a3d2e936e6b284a222b2b0f2fb7314819d232425`)
- Verified `stateRoot`: `sha256-c35fcf8ad6aefcbc64cbc19683a40f51ab2357f03e2601c1d86eecb8a63b74dc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pagerduty-escalation-alert-noise-pack/build.mjs
node examples/pagerduty-escalation-alert-noise-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
