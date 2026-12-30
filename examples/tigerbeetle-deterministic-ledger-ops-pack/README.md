# TigerBeetle Deterministic Double-Entry Ledger, Two-Phase Transfers & VSR Quorum Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering TigerBeetle double-entry accounts, two-phase pending transfers, strict idempotency IDs, and 6-node Viewstamped Replication operations.

## Included Skills
- `double-entry-flags-and-idempotent-ids` - Double-Entry Invariants & Strictly Monotonic 128-Bit IDs
- `two-phase-pending-and-linked-chains` - Two-Phase Holds, Timeouts & Atomic Linked Transfer Chains
- `vsr-quorum-direct-io-and-storage` - 6-Replica VSR Fault Tolerance & Direct-I/O NVMe Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a74956ff4bd08ede95ef4fc046c75c3902eccb16291bb528ebb464eec442ba56`)
- Verified `stateRoot`: `sha256-c72df9c0c0a23807064909bd68a8c00c823ecacc6451e986190c92c471da710e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tigerbeetle-deterministic-ledger-ops-pack/build.mjs
node examples/tigerbeetle-deterministic-ledger-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
