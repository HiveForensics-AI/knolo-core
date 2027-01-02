# Logstash Persistent Queues, Dead Letter Queues & Grok Anchoring Performance Knowledge Pack

Reliable Elastic ingest operations for Logstash disk-backed Persistent Queues, Dead Letter Queue replay pipelines, anchored Grok/Dissect filters, and JVM sizing.

## Included Skills
- `logstash-persistent-queues-and-dlq` - Disk-Backed Persistent Queues (PQ), Dead Letter Queues (DLQ) & Safe Replay
- `logstash-dissect-anchored-grok-and-pipelines` - Preferring Dissect Over Grok, Anchoring Regexes & Multiple Isolated pipelines.yml
- `logstash-jvm-sizing-and-monitoring` - JVM Heap Sizing (Xms==Xmx), Backpressure Monitoring & Safe Reloads

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8af070337d13e5f8de9a9e06fbfa0a7c2885b1ecd8f8e1774f4bca7ab1113b1f`)
- Verified `stateRoot`: `sha256-a483dfd4989b552882dc3550b9917d4882d71d76d4a379b96b187cae24a23178`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/logstash-dead-letter-persistent-queues-pack/build.mjs
node examples/logstash-dead-letter-persistent-queues-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
