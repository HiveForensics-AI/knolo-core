# Datadog Agent DogStatsD High-Cardinality Guardrails, Log Pipelines & Cost Pack

Original Apache-2.0 engineering runbook covering Datadog Agent origin detection, custom metric tag hygiene, log exclusion filters, and eBPF NPM overhead caps.

## Included Skills
- `dogstatsd-tag-cardinality-hygiene` - DogStatsD Tag Cardinality Limits & Distribution Aggregation
- `log-exclusion-and-agent-resource-caps` - Log Exclusion Filters, Sensitive Scrubbing & Agent CPU Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0610a54ca11cc6f04ac71253cd6b7a0425e134ab1f6a421b840239cebf8465a0`)
- Verified `stateRoot`: `sha256-57c12c5c48bcc5a6014d3072726c3ae91a9ed208ffa150a89848ea294c2a370d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/datadog-agent-dogstatsd-cardinality-cost-pack/build.mjs
node examples/datadog-agent-dogstatsd-cardinality-cost-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
