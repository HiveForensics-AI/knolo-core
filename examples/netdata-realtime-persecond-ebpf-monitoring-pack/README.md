# Netdata Real-Time Per-Second Telemetry, Parent/Child Streaming, dbengine Retention & eBPF Collector Tuning Pack

Original Apache-2.0 engineering runbook covering Netdata Parent-Child streaming architecture, dbengine tiered storage retention, alert silencing/routing, and zero-overhead child agents.

## Included Skills
- `parent-child-streaming-and-thin-edge-agents` - Parent/Child Streaming & Thin Edge Child Footprint
- `dbengine-tiered-retention-sizing` - dbengine Three-Tier Retention & Page-Cache Sizing
- `health-alert-tuning-and-prometheus-export` - Alert Hysteresis Tuning & Prometheus Interoperability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ee7203883bb93b48dd53ac190c743f384fe2e4a05daf35adfc1545dd02b428c2`)
- Verified `stateRoot`: `sha256-d9a5af32d71d662d1fdcf47409d4298fe062103be6fa61506d200f0c81148d32`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/netdata-realtime-persecond-ebpf-monitoring-pack/build.mjs
node examples/netdata-realtime-persecond-ebpf-monitoring-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
