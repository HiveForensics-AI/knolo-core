# Fastly Edge VCL Origin Shielding, Surrogate-Key Instant Purge & Stale-If-Error Knowledge Pack

Global CDN engineering for Fastly VCL Surrogate-Key instant purges, Origin Shielding PoP selection, stale-while-revalidate/stale-if-error, and Compute@Edge.

## Included Skills
- `fastly-surrogate-key-soft-purge` - Surrogate-Key Tagging, Soft Purge + Stale-While-Revalidate & Header Stripping
- `fastly-origin-shielding-and-vcl-guardrails` - Origin Shielding PoP Co-Location, Restart-Safe VCL & Segmented Caching
- `fastly-stale-if-error-and-vcl-testing` - Stale-If-Error Origin Resilience, VCL Unit Tests (Falco) & Real-Time Log Streaming

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8ed95020e803618c4413320eba0d9d6d7afcc53be8c2050dd69fc9466d5933a7`)
- Verified `stateRoot`: `sha256-6bd8c562124edf595e413730811e7d6414d40a0a0cebb73e8c0ead129e3dce09`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fastly-vcl-shielding-surrogate-pack/build.mjs
node examples/fastly-vcl-shielding-surrogate-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
