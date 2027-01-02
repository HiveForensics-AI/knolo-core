# Cloudflare Workers Edge Caching, Durable Objects & Subrequest Budgets Knowledge Pack

Original Apache-2.0 engineering runbook covering Cloudflare Workers Cache API key normalization, Durable Objects single-threaded state consistency, and subrequest/CPU budget isolation.

## Included Skills
- `edge-cache-keys-and-variants` - Edge Cache Key Normalization & Stale-While-Revalidate
- `durable-objects-consistency-and-alarms` - Durable Objects Transactional Storage & Alarm Scheduling
- `subrequest-and-cpu-budget-guardrails` - Worker Subrequest Quotas, Streaming & Error Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c5f32dae0a145f013fe31869e36cb9f0f9808ea6712a5aaae9f649398ac26413`)
- Verified `stateRoot`: `sha256-5580c6afda4d56d2b088a2e1514d626e0837dd9aed54cf6db04e5d6b7151ded2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudflare-workers-edge-caching-pack/build.mjs
node examples/cloudflare-workers-edge-caching-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
