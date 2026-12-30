# CNCF OpenFeature flagd Sidecar/In-Process Evaluation, JSON Logic Targeting & Zero-Latency Syncs Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenFeature flagd in-process vs RPC providers, fractional rollouts, Kubernetes/HTTP/gRPC sync sources, and fallback defaults.

## Included Skills
- `in-process-vs-rpc-evaluation-modes` - In-Process Sync vs Sidecar RPC Architecture Selection
- `deterministic-fractional-rollouts-and-targeting` - Deterministic Bucketing Keys & Schema-Validated Flag Rules
- `flag-lifecycle-cleanup-and-otel-hooks` - OpenTelemetry Flag Telemetry & Stale-Flag Retirement

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2fdbb00c1eda9641c46f8e739cead5cd61299fca9f691672e1dafbbe2c25ec00`)
- Verified `stateRoot`: `sha256-3459c5e8edf45d42cebea3cb06482e16c0411d7820a54b241fcf22ee297f8e2d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/flagd-openfeature-dynamic-flags-pack/build.mjs
node examples/flagd-openfeature-dynamic-flags-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
