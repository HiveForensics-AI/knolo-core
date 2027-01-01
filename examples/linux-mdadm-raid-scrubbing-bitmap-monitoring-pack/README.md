# Linux mdadm Software RAID, Write-Intent Bitmaps, Scrubbing, Smartd & Rebuild Safety Pack

Original Apache-2.0 engineering runbook covering Linux mdadm RAID1/RAID10/RAID6 operations, internal write-intent bitmaps, checkarray scrubbing, and safe disk replacement.

## Included Skills
- `write-intent-bitmaps-and-metadata-update` - Internal Write-Intent Bitmaps & mdadm.conf Persistence
- `scheduled-scrubbing-and-mismatch-triage` - Monthly Array Scrubbing & mismatch_cnt Triage
- `safe-disk-replacement-and-rebuild-throttling` - Deterministic Failed-Disk Replacement & Rebuild Speed

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 850baec6825490df7c347327cf7559523a08c861b16788ca5f13eab2c83509db`)
- Verified `stateRoot`: `sha256-a4342b54a0d99d75a0c8aec5637bfe4847544519b2cc6c6d0eb1d51f65f5acbe`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-mdadm-raid-scrubbing-bitmap-monitoring-pack/build.mjs
node examples/linux-mdadm-raid-scrubbing-bitmap-monitoring-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
