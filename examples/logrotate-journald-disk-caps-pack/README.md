# systemd-journald Persistent Disk Caps, logrotate Copytruncate Traps & Rate Limits Knowledge Pack

Linux log management hygiene for systemd-journald storage ceilings, atomic logrotate postrotate signaling, and avoiding disk-full crashes.

## Included Skills
- `journald-storage-caps-and-rate-limits` - SystemMaxUse Caps, Volatile vs Persistent Storage & RateLimitBurst Tuning
- `logrotate-reopen-vs-copytruncate-traps` - Atomic create+postrotate vs copytruncate Data Loss & SharedScripts
- `linux-deleted-open-files-and-inode-alerts` - Detecting Deleted Open Log FDs (lsof +L1) & Dedicated /var/log Mounts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6c1ff392f73c5c48472a361c9fcf79db1e8e58a5a8efd10df3bfeb147ded8142`)
- Verified `stateRoot`: `sha256-36eb0d77cf93fb15c0e4c719abe5473bf3b5077c8cfe5c2b6f9c92b7f4e461be`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/logrotate-journald-disk-caps-pack/build.mjs
node examples/logrotate-journald-disk-caps-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
