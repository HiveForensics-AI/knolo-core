# New Relic NRQL Streaming Alerts, Drop-Filter Cost Control & Entity Tag Hygiene Knowledge Pack

Observability engineering for New Relic NRQL streaming alert aggregation methods, NerdGraph drop-filter ingest control, and OpenTelemetry OTLP integration.

## Included Skills
- `newrelic-nrql-alert-aggregation-methods` - Event Flow vs Event Timer Streaming Methods, Loss-of-Signal & Gap Filling
- `newrelic-drop-filters-and-ingest-governance` - NerdGraph Drop Rules, Log Obfuscation & OTLP Cardinality Budgeting
- `newrelic-otlp-entities-and-terraform-iac` - Standardized OTLP Entity Attributes, Synthetic Checks & Terraform Alert Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7576c17f43801431320ee7fc84f2be3d71155e6e9721cd42a77214aa1238cdb0`)
- Verified `stateRoot`: `sha256-77826092b17d27dadc118d5dc2cbc3966892f0fc0dc1ba499a63af0409b40c39`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/newrelic-nrql-alerting-cardinality-pack/build.mjs
node examples/newrelic-nrql-alerting-cardinality-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
