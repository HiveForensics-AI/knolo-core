# Graylog Centralized Log Management, OpenSearch Index Sets, Processing Pipelines & Journal Disk Hygiene Pack

Original Apache-2.0 engineering runbook covering Graylog MongoDB/OpenSearch cluster sizing, disk journal sizing, pipeline rule extraction, and index rotation/retention policies.

## Included Skills
- `index-set-sharding-and-retention-lifecycle` - OpenSearch Shard Sizing & Stream-Scoped Retention Sets
- `pipeline-rules-and-disk-journal-headroom` - Processing Pipelines, PII Masking & Disk Journal Safety
- `tls-inputs-mongodb-replicaset-and-rbac-streams` - TLS Log Ingestion, MongoDB HA & Stream-Based RBAC

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4137c668d5dcab6b0529ff78c5fd26c20fdad943edde52bb7ad94a9fe21f051a`)
- Verified `stateRoot`: `sha256-a919d3eab8091e9bbf648042b5c144bf5866c6c063d307fa7bcc3bdfa1520527`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/graylog-opensearch-log-pipelines-streams-pack/build.mjs
node examples/graylog-opensearch-log-pipelines-streams-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
