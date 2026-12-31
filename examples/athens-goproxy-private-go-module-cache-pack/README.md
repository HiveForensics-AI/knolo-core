# Athens Go Module Proxy, Private VCS Auth, S3/GCS Immutable Cache & SumDB Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering Athens GOPROXY deployment, GONOSUMDB/GOPRIVATE enterprise routing, S3/GCS module storage, and upstream outage resilience.

## Included Skills
- `immutable-module-caching-and-s3-storage` - Immutable Go Module Caching & Durable S3/GCS Storage
- `private-vcs-auth-and-gonosumdb-filtering` - Private Module Authentication & FilterFile Routing Rules
- `sumdb-verification-and-timeout-hygiene` - Public SumDB Verification & Download Concurrency Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fbd85544aee1483a86fc92e802792ad09c0aef93c76e8ef4ff2cdbbf757f251b`)
- Verified `stateRoot`: `sha256-952e1105bafae39dc149dc92dfa1e12d7c208d0d5ec48bb2985def15ae36a887`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/athens-goproxy-private-go-module-cache-pack/build.mjs
node examples/athens-goproxy-private-go-module-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
