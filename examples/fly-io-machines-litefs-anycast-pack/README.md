# Fly.io Machines Multi-Region Anycast, LiteFS Primary Leases & Volume Snapshots Knowledge Pack

Edge container operations on Fly.io covering Machines multi-region HA, fly-replay write forwarding, LiteFS distributed SQLite primary leases, and volume snapshot DR.

## Included Skills
- `fly-io-machines-ha-and-fly-replay` - Dual-Machine Region HA, auto_stop_machines Tuning & fly-replay Write Forwarding
- `fly-io-litefs-primary-leases-and-consistency` - LiteFS Consul Primary Leases, Static vs Dynamic Candidates & TXID Read-Your-Writes
- `fly-io-volumes-snapshots-and-private-6pn` - Local NVMe Volume Snapshots, 6PN WireGuard Internal Networking & Secret Staged Deploys

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 60ea8dc30a9cbee91d7a070238280159edabe7ec440f758809eb7906e7f96664`)
- Verified `stateRoot`: `sha256-4050a0f95dd6b3a65d7d66af1527e10e2a671e2f8986a8ae9698bc5b23b21747`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fly-io-machines-litefs-anycast-pack/build.mjs
node examples/fly-io-machines-litefs-anycast-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
