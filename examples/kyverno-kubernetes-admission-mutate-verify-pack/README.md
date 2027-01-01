# Kyverno Policy Engine, Cosign Image Verification & Background Audits Pack

Original Apache-2.0 engineering runbook covering Kyverno verifyImages Cosign attestation, failurePolicy tuning, webhook HA scaling, and policy report aggregation.

## Included Skills
- `cosign-verify-images-and-digest-pinning` - Cosign Image Signature Verification & Digest Mutation
- `webhook-ha-and-failure-policy-safety` - Admission Webhook High Availability & Failure Policy Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2e4448614a8573310ba55b45c51948859af6f7799f1b9b348990e3e2746ee70d`)
- Verified `stateRoot`: `sha256-6b3fba915f91f4d5e27890313850f5449e588c4ca421d5a8bf308a984e385074`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kyverno-kubernetes-admission-mutate-verify-pack/build.mjs
node examples/kyverno-kubernetes-admission-mutate-verify-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
