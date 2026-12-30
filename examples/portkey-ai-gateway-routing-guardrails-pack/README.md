# Portkey AI Gateway Multi-LLM Fallbacks, Semantic Caching & Guardrail Hooks Knowledge Pack

Original Apache-2.0 engineering runbook covering Portkey declarative routing configs, retry/load-balance weights, semantic cache similarity bounds, and guardrail verification.

## Included Skills
- `declarative-fallbacks-and-load-balancing` - Declarative Provider Fallbacks & Weighted Load Balancing
- `semantic-cache-and-tenant-isolation` - Tenant-Isolated Caching & Conservative Semantic Thresholds
- `guardrail-hooks-and-metadata-tracing` - Pre/Post Guardrail Hooks & Structured Cost Attribution

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 353fdff98f2f9ad675533e8b31c1a047f8b7e3a14a22ee0bc5d48e2074673c2a`)
- Verified `stateRoot`: `sha256-d9d7a173e2f5537f88976c5296c6124e69d69728274bfd7fa665fe2bb42fb47a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/portkey-ai-gateway-routing-guardrails-pack/build.mjs
node examples/portkey-ai-gateway-routing-guardrails-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
