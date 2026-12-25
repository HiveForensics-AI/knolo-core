# FoundationDB 5-Second Transaction Limits, Conflict Ranges & Storage Queue Health Knowledge Pack

Production guidance for FoundationDB strict serializable transactions, retry-loop idempotency, hot-shard conflict avoidance, and cluster capacity headroom.

## Included Skills
- `fdb-5s-limit-and-idempotent-retries` - 5-Second Transaction Limit, commit_unknown_result & Retry Idempotency
- `fdb-conflict-ranges-and-versionstamps` - Snapshot Reads, Versionstamps & Hot-Key Conflict Reduction
- `fdb-storage-queue-and-backup-dr` - Storage Queue Saturation, Ratekeeper Throttling & Continuous DR

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 11d7db8acc2a4e0307830d520b4e378e466afe013a85fe1e7728f792a98fea77`)
- Verified `stateRoot`: `sha256-6470021a825d342a5464395157a27da76eab9141177d8cdb4e98a2fc02c7412a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/foundationdb-acid-transaction-tuning-pack/build.mjs
node examples/foundationdb-acid-transaction-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
