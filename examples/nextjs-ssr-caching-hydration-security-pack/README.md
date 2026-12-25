# Next.js App Router Caching, Server Actions Auth & Hydration Safety Knowledge Pack

Apache-2.0 full-stack web pack for Next.js App Router cache boundary hygiene, Server Action authorization/CSRF checks, streaming Suspense isolation, and SSR hydration determinism.

## Included Skills
- `nextjs-server-actions-authz` - Next.js ServerActionAuthGuard, Input Validation & Data Access Layer
- `nextjs-caching-revalidation-leaks` - Next.js Per-User Cache Isolation, revalidateTag & Dynamic Rendering
- `nextjs-hydration-streaming-suspense` - Next.js Deterministic Hydration, Error Boundaries & Streaming Suspense

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d3ef8f5decfd5d8c065fc4abe1e95db1f54d7603130430e0cdc51ca137e57d8e`)
- Verified `stateRoot`: `sha256-886f2ab8a049a07e7cdc87229c5276f68375701cd7affaa01453522229a4d9b9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nextjs-ssr-caching-hydration-security-pack/build.mjs
node examples/nextjs-ssr-caching-hydration-security-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
