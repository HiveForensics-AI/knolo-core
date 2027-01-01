# Rsyslog RainerScript Pipelines, RELP/TLS Reliable Forwarding & Disk-Assisted Queues Pack

Original Apache-2.0 engineering runbook covering Rsyslog omrelp zero-loss transport, disk-assisted (DA) queues, imjournal/imfile rate limits, and impstats monitoring.

## Included Skills
- `relp-tls-zero-loss-transport` - RELP over TLS Reliable Log Transport
- `disk-assisted-queues-and-watermark-tuning` - Disk-Assisted (DA) Action Queues & Watermark Tuning
- `imjournal-rate-limits-and-impstats` - imjournal Rate Limiting & impstats Health Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4ce5293a2d611ea9edaf8a67b7b5488d4b2548a51f0a07e95058f93ae9eff99a`)
- Verified `stateRoot`: `sha256-367903279819f7b084632417a60fc7ba2ee8957af5c69e79958d1ab784fd3818`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rsyslog-relp-tls-disk-assisted-queues-pack/build.mjs
node examples/rsyslog-relp-tls-disk-assisted-queues-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
