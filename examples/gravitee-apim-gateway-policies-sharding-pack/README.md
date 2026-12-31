# Gravitee API Management Gateway, Sharding Tags, Policy Flows, OAuth2/JWT Plans & Analytics Elastic Operations Pack

Original Apache-2.0 engineering runbook covering Gravitee APIM Gateway sharding tags, reactive v4 policy pipelines, MongoDB/JDBC repository resilience, and Elasticsearch ILM retention.

## Included Skills
- `sharding-tags-and-gateway-isolation` - Gravitee Sharding Tags & Multi-Zone Gateway Isolation
- `v4-reactive-plans-and-rate-limit-backends` - API Plan Security & Distributed Redis Rate-Limit Backing
- `elasticsearch-analytics-ilm-and-payload-redaction` - Analytics ILM Retention & Sensitive Header/Body Redaction

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3e8d7b21bc91042bc55aed039c3399b5d43968ca6c078c4acdf678a0d405c638`)
- Verified `stateRoot`: `sha256-13551b5b609e34dbd08112971d028abc84a9e6ae83206284633881580fc06199`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gravitee-apim-gateway-policies-sharding-pack/build.mjs
node examples/gravitee-apim-gateway-policies-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
