# KrakenD Stateless API Gateway, Backend-for-Frontend Aggregation & Zero-Trust JWT Validation Knowledge Pack

Original Apache-2.0 engineering runbook covering KrakenD declarative krakend.json compilation, concurrent backend aggregation/filtering, JWK validation, and rate limits.

## Included Skills
- `stateless-bff-aggregation-and-filtering` - Stateless BFF Aggregation & Response Payload Slimming
- `flexible-config-and-ci-schema-validation` - Modular Flexible Configuration & CI Lint Validation
- `edge-jwt-validation-and-qos-protection` - Edge JWT Verification, Rate-Limit QoS & Circuit Breakers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c8a85f89db441697d3a207052fcf382ef358a9d876a4424013c2d40148c16e6c`)
- Verified `stateRoot`: `sha256-e906411e85ac2fc496b2a6ad6dbe589237dc447fbf71731c7c73437a50383780`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/krakend-stateless-bff-api-aggregation-pack/build.mjs
node examples/krakend-stateless-bff-api-aggregation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
