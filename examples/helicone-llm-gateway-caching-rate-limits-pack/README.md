# Helicone Self-Hosted LLM Proxy, Semantic/Exact Caching, Per-User Rate Limits & Cost Attribution Pack

Original Apache-2.0 engineering runbook covering Helicone header-based tenant attribution, edge response caching, retry/fallback routing, and PostgreSQL/ClickHouse analytics.

## Included Skills
- `tenant-headers-and-per-user-rate-limits` - Tenant Attribution Headers & Per-User Cost Guardrails
- `cache-directives-and-pii-omission-headers` - Deterministic Prompt Caching & Sensitive Payload Omission
- `provider-retries-and-selfhosted-stack-hygiene` - Bounded Provider Retries & Self-Hosted Stack Operations

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cfc82a7bd44db143da901a6d1181cbda039e020ea4ea40019988950cde48a3b9`)
- Verified `stateRoot`: `sha256-4f9b4c8134aba04cf9f9abd9f5f5ef0288fb1c02d5761778cd04470a1abc36a1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/helicone-llm-gateway-caching-rate-limits-pack/build.mjs
node examples/helicone-llm-gateway-caching-rate-limits-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
