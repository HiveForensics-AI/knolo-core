# Immich Self-Hosted Media Platform, PostgreSQL pgvector/VectorChord, Hardware Transcoding & Backup Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Immich pinned releases, PostgreSQL vector extension upgrades, NVENC/VAAPI hardware transcoding, and 3-2-1 library/DB backups.

## Included Skills
- `pinned-releases-and-database-backup-before-upgrade` - Pinned Immich Release Upgrades & Pre-Flight DB Snapshots
- `storage-template-and-3-2-1-immutable-backups` - Selective 3-2-1 Media Backups & Storage Template Hygiene
- `remote-ml-and-hardware-video-transcoding` - GPU Machine-Learning Offload & Bounded FFmpeg Transcoding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9b4742f34a643adac3bbf9fdfbc93e218c077bfb2510a0ad74578437adad71a1`)
- Verified `stateRoot`: `sha256-9e2d117d3fa68d25773b8a3099fc02abf2b32305ebeb96c26f319ed57e2b61df`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/immich-selfhosted-photo-ml-storage-backup-pack/build.mjs
node examples/immich-selfhosted-photo-ml-storage-backup-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
