# Kibana Data Views, Saved Objects Spaces & Elastic Ingest Pipeline Guards Knowledge Pack

Elastic Stack governance for Kibana RBAC Spaces, versioned Saved Objects promotions, Elasticsearch Ingest Pipelines with on_failure handlers, and ECS schema alignment.

## Included Skills
- `kibana-spaces-rbac-and-saved-objects` - Team-Isolated Kibana Spaces, Read-Only Dashboards & GitOps Saved Object Promotions
- `elastic-ingest-pipelines-and-on-failure` - ECS-Aligned Ingest Pipelines, on_failure Error Routing & Simulate API CI Tests
- `kibana-runtime-fields-and-query-guardrails` - Avoiding Heavy Runtime Fields on Hot Dashboards, Async Search & Alert Quotas

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 71ecc5932f2b3240ca6f3a3cb30e7841a9043c7ebc3b2119818c6b495c25bb29`)
- Verified `stateRoot`: `sha256-d63c05cb326b3b6edd9a76bc8a94067b55232088491e4f636adcca9a44300760`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kibana-elastic-ilm-ingest-pipelines-pack/build.mjs
node examples/kibana-elastic-ilm-ingest-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
