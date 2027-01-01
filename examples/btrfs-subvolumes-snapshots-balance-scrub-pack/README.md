# Linux Btrfs Subvolumes, Copy-on-Write Snapshots, Scrubs & Metadata Balance Pack

Original Apache-2.0 engineering runbook covering Btrfs flat subvolume layouts, nodatacow for VM/DB images, metadata chunk balancing, and Snapper rollback safety.

## Included Skills
- `subvolume-layout-and-nodatacow-db` - Flat Subvolume Layouts & CoW Discipline for Databases
- `metadata-balance-and-scrub-hygiene` - Periodic Scrubs & Filtered Chunk Balance Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a94d92dfd632c09be243b822bc08720a229f591bdd4354af338cc04bfe7fe18a`)
- Verified `stateRoot`: `sha256-29ec1140a68de9e3e4cab9fddadbf338cdc627ccf9d802edb6bf073ed235774c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/btrfs-subvolumes-snapshots-balance-scrub-pack/build.mjs
node examples/btrfs-subvolumes-snapshots-balance-scrub-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
