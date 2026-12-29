# Interpreting `zpool status` and `READ`/`WRITE`/`CKSUM` Counters

ZFS checks end-to-end cryptographic block checksums on every read and auto-heals corrupted blocks when redundant vdevs (mirrors, RAIDZ1/2/3) hold a valid copy. Misreading error columns leads to pulling the wrong drive.

## What each column indicates

- `READ` / `WRITE` errors on a single disk: drive media failure, timeout, or dead disk path; run `smartctl -x` to inspect reallocated/pending sectors and command timeouts.
- `CKSUM` errors across MULTIPLE disks on the same HBA/backplane simultaneously: strongly points to a bad SAS/SATA cable, overheating HBA controller, flaky power supply, or faulty non-ECC RAM rather than simultaneous drive deaths!
- `CKSUM` errors on a single disk with `0` READ/WRITE errors: silent bit-rot or bad SATA link CRC errors (`UDMA_CRC_Error_Count` in SMART).
- Check `zpool status -v`: if `errors: Permanent errors have been detected in the following files:` lists real files, restore those files from backup/replica; if it lists only `<metadata>` or a snapshot path, destroying the affected snapshot (only if non-critical) or restoring from replication clears it.
