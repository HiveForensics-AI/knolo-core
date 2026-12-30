# LiteLLM Proxy Multi-Provider Routing, Virtual-Key Budgets & Automatic Fallback Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering LiteLLM router cooldowns/fallbacks, PostgreSQL virtual-key spend caps, Redis caching, and prompt/PII logging controls.

## Included Skills
- `multi-region-routing-and-cooldown-fallbacks` - Multi-Provider Aliases, Cooldowns & Automatic Fallbacks
- `virtual-keys-budgets-and-rpm-caps` - Virtual-Key Spend Caps, Rate Limits & Master-Key Isolation
- `pii-redaction-and-async-observability` - Privacy-Safe Telemetry & Non-Blocking Proxy Callbacks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e12e700fc89d9eec91c9619113333243b3f38a244c0ac25914e39527fd7ebd42`)
- Verified `stateRoot`: `sha256-1660eb5c8c6c12a0e629eac095737a3ed411d63fffc1724cc60a494f57332dcf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/litellm-proxy-routing-budgets-fallbacks-pack/build.mjs
node examples/litellm-proxy-routing-budgets-fallbacks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
