# syslog-ng Structured Log Pipelines, Mutual TLS, Reliable Disk-Buffers & PatternDB Pack

Original Apache-2.0 engineering runbook covering syslog-ng mTLS network transport, reliable disk-buffer persistence, JSON/PatternDB parsing, and syslog-ng-ctl metrics.

## Included Skills
- `mutual-tls-and-reliable-disk-buffers` - Mutual TLS Transport & Reliable Disk-Buffer Persistence
- `flow-control-and-log-iw-size-tuning` - Flow-Control Backpressure & Fetch Window Sizing
- `structured-json-parsing-and-ctl-stats` - JSON/PatternDB Extraction & syslog-ng-ctl Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9bf5eb080a43b8c9fe3f0a532a4d6ad616900af0c992c98d666a26019741b3ef`)
- Verified `stateRoot`: `sha256-407087765d04f2e1dc9edf3da497f9c24255334d920c5380457f88da10cc9e66`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/syslog-ng-tls-disk-buffer-parsing-siem-pack/build.mjs
node examples/syslog-ng-tls-disk-buffer-parsing-siem-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
