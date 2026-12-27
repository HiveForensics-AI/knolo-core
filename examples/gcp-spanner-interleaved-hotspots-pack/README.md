# Google Cloud Spanner Interleaved Tables, Anti-Hotspot Keys & Stale-Read Cost Savings Knowledge Pack

Globally distributed SQL engineering for Google Cloud Spanner UUID/bit-reversed primary keys, parent-child interleaving, lock-free stale reads, and TrueTime latency.

## Included Skills
- `spanner-anti-hotspot-primary-keys` - Banning Monotonic Sequences, Bit-Reversed Keys & Split Distribution
- `spanner-interleaved-tables-and-indexes` - Parent-Child Interleaved Co-Location, STORING Indexes & Mutation Limits
- `spanner-stale-reads-and-lock-avoidance` - Lock-Free Read-Only Transactions, Bounded Stale Reads & Query Parameters

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c350efb482749f7bbf41d11e2a7ecf8e9d0a4a3e2f4b01fd68e07bc962552e79`)
- Verified `stateRoot`: `sha256-38829f9fe5e1fe98a796bacdb518a574820ebc4d8c7c27f786615f91e1ff4c19`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-spanner-interleaved-hotspots-pack/build.mjs
node examples/gcp-spanner-interleaved-hotspots-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
