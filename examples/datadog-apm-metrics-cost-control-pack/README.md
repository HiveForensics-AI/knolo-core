# Datadog Metrics Without Limits, APM Retention Filters & Log Exclusion Cost Controls Knowledge Pack

FinOps and observability governance for Datadog custom metric tag cardinality, Log Pipelines exclusion filters, APM ingestion/retention sampling, and Terraform monitors.

## Included Skills
- `datadog-custom-metrics-cardinality-control` - Metrics Without Limits Tag Allowlists, Banning Unbounded Tags & Distribution Histograms
- `datadog-logs-exclusion-and-flex-tiers` - Log Index Exclusion Filters, Generate-Metrics-Before-Drop & Flex Logs Archival
- `datadog-apm-retention-and-monitor-iac` - Head/Tail APM Retention Filters, Unified Service Tagging & Terraform Monitors

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ce3eee471abb2f306e9e8d7c759c960d4d9929c89faade1e659fda595ca48e84`)
- Verified `stateRoot`: `sha256-927f406990c20002cd148837f731f750bedda94a9c2c2bfccf4a613f56239365`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/datadog-apm-metrics-cost-control-pack/build.mjs
node examples/datadog-apm-metrics-cost-control-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
