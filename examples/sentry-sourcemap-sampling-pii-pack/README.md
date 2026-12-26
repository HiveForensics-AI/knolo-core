# Sentry Release Source Maps, Dynamic Trace Sampling & Server-Side PII Scrubbing Knowledge Pack

Error tracking and APM hygiene for Sentry release artifacts, tracesSampler cost governance, fingerprinting noise reduction, and strict PII redaction.

## Included Skills
- `sentry-sourcemaps-and-release-commits` - Hidden Source Maps, Debug IDs & Release Commit Association
- `sentry-traces-sampler-and-fingerprinting` - Dynamic tracesSampler Cost Control, Healthcheck Filtering & Custom Fingerprints
- `sentry-pii-scrubbing-and-data-safety` - Server-Side PII Scrubbing, sendDefaultPii=false & Breadcrumb Sanitization

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: affa94c7e7e02b04c9a5e0d0dcd6aadad8f0f8c762deba168a1076577abefe73`)
- Verified `stateRoot`: `sha256-522d81e81dce7a288d608f3ff0b57456aca9bd821e4434846d65ec8a61a655ae`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sentry-sourcemap-sampling-pii-pack/build.mjs
node examples/sentry-sourcemap-sampling-pii-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
