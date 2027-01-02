# tRPC End-to-End Type Safety, Auth Context Middleware & Link Batching Limits Knowledge Pack

Full-stack TypeScript RPC guidelines for tRPC reusable auth middleware, input/output Zod contracts, HTTP batch-link size caps, and safe error formatting.

## Included Skills
- `trpc-middleware-auth-and-context` - Narrow Protected Procedures, Context Narrowing & Per-Procedure Authorization
- `trpc-zod-input-output-and-superjson` - Strict Zod Input/Output Schemas, SuperJSON Alignment & Preventing Field Leaks
- `trpc-http-batch-link-and-cache-splits` - Batch Link maxURLLength Caps, Isolating Slow Procedures & HTTP GET Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 08a633fac8421b1a1d34ea69227f522fa3ff08eacfdd0744af24bf3b07f0fe69`)
- Verified `stateRoot`: `sha256-0824938bdc6953a507c4de6b332debcbe068ccbb84af6767923c833079170846`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/trpc-zod-batching-superjson-pack/build.mjs
node examples/trpc-zod-batching-superjson-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
