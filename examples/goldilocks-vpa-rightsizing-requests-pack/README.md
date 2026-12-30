# Fairwinds Goldilocks VPA Rightsizing, QoS Request Calibration & Cost-Safe Rollouts Knowledge Pack

Original Apache-2.0 engineering runbook covering Goldilocks namespace opt-in VPA recommendation mode, Guaranteed vs Burstable QoS sizing, and HPA conflict avoidance.

## Included Skills
- `opt-in-vpa-recommendation-mode` - Opt-In Namespace Discovery & Safe Recommendation-Only VPAs
- `qos-classes-and-oom-safety-margins` - QoS Class Calibration & OOM-Safe Memory Margins
- `hpa-conflict-guardrails-and-gitops-review` - HPA Metric Conflict Avoidance & GitOps Rightsizing Reviews

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c2b257c0698689b73452220fdbaaeddd705ca1135db67e05c84a0e375cd0f16b`)
- Verified `stateRoot`: `sha256-b89a66e0a88183b24de4632882163948a1540cb264ba889e691e2726c8846ef6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/goldilocks-vpa-rightsizing-requests-pack/build.mjs
node examples/goldilocks-vpa-rightsizing-requests-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
