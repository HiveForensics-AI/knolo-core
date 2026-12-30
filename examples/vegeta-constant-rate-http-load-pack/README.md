# Vegeta Constant-Rate HTTP Load Testing, Coordinated-Omission Prevention & CI Latency Gates Knowledge Pack

Original Apache-2.0 engineering runbook covering Vegeta constant arrival-rate attacks, dynamic target pools, HDR histogram latency percentiles, and automated regression checks.

## Included Skills
- `constant-rate-and-coordinated-omission` - Constant Arrival-Rate Testing Without Coordinated Omission
- `realistic-target-feeds-and-keepalive` - Realistic Target Mixes, Keepalive & Timeout Controls
- `hdr-histograms-and-ci-slo-gates` - HDR Latency Histograms & Automated CI Performance Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6a41865ef9cdf44ae2615a9256229be6b9e4f48e70f8cd853e1e3e6d9c7c3e43`)
- Verified `stateRoot`: `sha256-0764ed26ea1389d801e7d2a068b56a07478bf7f4c2bd519f6b91c90248e1e984`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vegeta-constant-rate-http-load-pack/build.mjs
node examples/vegeta-constant-rate-http-load-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
