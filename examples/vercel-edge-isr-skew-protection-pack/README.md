# Vercel Edge Runtime, Skew Protection & On-Demand ISR Revalidation Knowledge Pack

Original Apache-2.0 engineering runbook covering Vercel Deployment Skew Protection, Fluid Compute concurrency, on-demand ISR tag invalidation, and Edge middleware auth boundaries.

## Included Skills
- `deployment-skew-protection-and-rollbacks` - Deployment Skew Protection, Atomic Aliases & Instant Rollbacks
- `on-demand-isr-tags-and-cache-control` - On-Demand ISR Tags, Cache-Control Boundaries & Purging Hygiene
- `edge-middleware-and-fluid-compute` - Edge Middleware Auth Boundaries & Fluid Compute Connection Reuse

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cf27eec25a0ab5f46947d140741345840c551e7b4abd737539346b57603053bf`)
- Verified `stateRoot`: `sha256-06d6f05c5f8020e899e86644da54b2e0a332a17c71ca5e2ad9a9f4df2d1c9af8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vercel-edge-isr-skew-protection-pack/build.mjs
node examples/vercel-edge-isr-skew-protection-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
