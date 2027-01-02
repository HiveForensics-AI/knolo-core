# Aerospike Hybrid Memory Architecture, NVMe Defragmentation & XDR Replication Knowledge Pack

Low-latency NoSQL engineering guidelines for Aerospike primary index RAM sizing, NVMe write-block defragmentation, and cross-datacenter replication.

## Included Skills
- `aerospike-hma-index-ram-and-stop-writes` - Primary Index RAM Sizing, High-Water Marks & stop-writes Prevention
- `aerospike-nvme-defrag-and-write-blocks` - NVMe Write-Block Sizing, Defragmentation Load & Wear-Leveling Hygiene
- `aerospike-rack-awareness-and-xdr` - Rack-Aware Partitions, Strong Consistency & XDR Digest Log Recovery

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: af3ee15462e94428f1caf7de11863893e10e7f531875a221b5a3bef6b42bcc0d`)
- Verified `stateRoot`: `sha256-f99cdf80ef2541bd87216df4b12cd53a4685c41e3be12daf5f2934d5d0790abd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aerospike-hybrid-memory-namespaces-pack/build.mjs
node examples/aerospike-hybrid-memory-namespaces-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
