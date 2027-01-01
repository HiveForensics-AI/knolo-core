# CNCF Fluentd Log Routing, File Buffer Chunks, Secondary Failover & Multi-Worker Ops Pack

Original Apache-2.0 engineering runbook covering Fluentd file-backed buffer chunking, secondary overflow sinks, multi-process workers, and Prometheus monitor_agent metrics.

## Included Skills
- `file-buffer-chunks-and-flush-tuning` - File-Backed Buffer Chunks, Flush Intervals & Backpressure
- `secondary-failover-and-label-routing` - @LABEL Pipeline Isolation & Secondary Dead-Letter Sinks
- `multi-worker-and-prometheus-metrics` - Multi-Worker CPU Scaling & monitor_agent Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 59888b2d76301d6f3f23efffd6fe05d78bd625d6fb6c086fb2d5a91c7a6a6371`)
- Verified `stateRoot`: `sha256-863649eabab9aa36c0dbd9efa48e320274c03b4f9c92933dcb733485ac95718c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fluentd-td-agent-buffer-chunks-routing-ops-pack/build.mjs
node examples/fluentd-td-agent-buffer-chunks-routing-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
