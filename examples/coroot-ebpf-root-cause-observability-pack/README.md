# Coroot eBPF Zero-Config Service Maps, Automated SLO Inspection & ClickHouse Log/Trace Correlation Knowledge Pack

Original Apache-2.0 engineering runbook covering Coroot node-agent eBPF deployment, Prometheus/ClickHouse sizing, automated SLO inspections, and incident triage.

## Included Skills
- `node-agent-ebpf-daemonset-hardening` - Coroot eBPF Node-Agent Deployment & Resource Bounds
- `slo-baselines-and-dependency-maps` - SLO Baseline Calibration & Service Dependency Triage
- `clickhouse-profiles-logs-retention` - ClickHouse Signal Retention & Deployment-Change Correlation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5000b046fa84c05e5200fc460b9dca34d0aaee0226366d373a296bebb35a2d15`)
- Verified `stateRoot`: `sha256-5e8bf186986cb7bc15f85097937a66a5d62cb3176c6d0ee2e53fdae99acf1ba6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/coroot-ebpf-root-cause-observability-pack/build.mjs
node examples/coroot-ebpf-root-cause-observability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
