# Elastic Filebeat & Metricbeat Log/Metric Shipping, Autodiscover, Harvester Registry & Disk Queue Backpressure Pack

Original Apache-2.0 engineering runbook covering Filebeat Kubernetes autodiscover hints, multiline stacktrace parsing, harvester fd-leak guards, and disk-spooling backpressure.

## Included Skills
- `harvester-fd-limits-and-registry-persistence` - Harvester File-Descriptor Hygiene & Persistent Registry State
- `kubernetes-autodiscover-and-multiline-parsers` - Filestream Container Parsers & Bounded Multiline Stacktraces
- `disk-queues-tls-and-processor-pii-scrubbing` - Edge PII Scrubbing, TLS Outputs & Disk-Queue Resilience

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 53bfc94925d0e26e86fe93e74c404a2407ce1d1315309a8685b1c16641bebb2b`)
- Verified `stateRoot`: `sha256-a619d4d605622a41f925fc83ed11a6012771299915534e1714597deac7ce4290`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/filebeat-elastic-beats-log-shipping-backpressure-pack/build.mjs
node examples/filebeat-elastic-beats-log-shipping-backpressure-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
