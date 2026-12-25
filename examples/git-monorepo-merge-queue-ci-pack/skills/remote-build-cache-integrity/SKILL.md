---
name: remote-build-cache-integrity
description: Isolate untrusted PR remote cache writes and include toolchain/env hashes in action keys.
---
# Remote Build Cache Action Digest Hygiene & Read/Write Separation

## Cache Security & Determinism
- Grant untrusted fork/PR CI runners read-only access to the shared remote build cache; allow cache writes only from protected main/merge-queue branches to prevent cache poisoning.
- Hash exact compiler versions, OS/arch triples, and lockfile digests into every cache key and forbid undeclared ambient environment variables from influencing build outputs.
