# mydumper & myloader Multi-Threaded Consistent MySQL Logical Backups & Schema Migration Pack

Original Apache-2.0 engineering runbook covering mydumper parallel chunked dumps, FTWRL/LOCK-FOR-BACKUP consistency, regex table filtering, and fast myloader restores.

## Included Skills
- `consistent-parallel-chunked-dumps` - Consistent Multi-Threaded Dumps & Chunk Sizing
- `regex-filtering-and-metadata-coordinates` - Selective Regex Filtering & Binlog Metadata Capture
- `myloader-fast-restore-and-fk-hygiene` - Fast myloader Parallel Restores & Transaction Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b7a572608c22ea8ed39989a0a5d1790a8d829c977a9dce695e28178b009c2b7e`)
- Verified `stateRoot`: `sha256-15585ac3c437f1bcfdb04bd16ce1ed44bc7032e6bc1ebb7dd89eaab7bd300ce0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mydumper-myloader-consistent-parallel-mysql-pack/build.mjs
node examples/mydumper-myloader-consistent-parallel-mysql-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
