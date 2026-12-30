# immudb Cryptographic Merkle Ledger Verification, Audit Log Signatures & Replication Knowledge Pack

Original Apache-2.0 engineering runbook covering immudb client-side Merkle inclusion/consistency proofs, signed state verification, and async/sync follower replication.

## Included Skills
- `client-side-merkle-state-verification` - Client-Side Merkle Proof & Signed Root State Verification
- `append-only-storage-and-tx-batching` - Append-Only Commit-Log Tuning & High-Throughput Audit Batching
- `synchronous-replication-and-rbac` - Synchronous Ledger Replication & Per-Database RBAC

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d4dcabeb49b45c8072c6dec79a460ae4340a0d7ae200597de586b8d081e23542`)
- Verified `stateRoot`: `sha256-45adfc2da4c9ba999f214d50d6fcbaf1696f0e8973f66a9acd0635bf71c473d0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/immudb-tamper-evident-merkle-ledger-pack/build.mjs
node examples/immudb-tamper-evident-merkle-ledger-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
