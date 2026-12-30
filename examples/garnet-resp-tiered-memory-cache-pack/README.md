# Microsoft Garnet RESP Cache, Tsavorite Hybrid Log Tiering & Checkpointing Knowledge Pack

Original Apache-2.0 engineering runbook covering Garnet Tsavorite main-store vs object-store memory budgets, SSD read-cache tiering, AOF/checkpoint durability, and TLS/ACL hardening.

## Included Skills
- tsavorite-store-memory-and-index-sizing - Tsavorite Main-Store vs. Object-Store Memory Partitioning
- ssd-tiering-aof-and-checkpoints - NVMe Tiered Storage, Read Cache & Non-Blocking Checkpoints
- resp-client-pipelining-tls-and-acls - ACL Authentication, TLS & Multi-Core Pipelining

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: f7087d7c79ddf4d11a7cf9b0e919959837de0fe5b7cd8a8c9a331e4f1fc8cb86)
- Verified stateRoot: sha256-4406e82e9d1e99a8b1fd645aa907d46eae9b12b2c074235213cacf54d2bf7d0c
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/garnet-resp-tiered-memory-cache-pack/build.mjs
node examples/garnet-resp-tiered-memory-cache-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
