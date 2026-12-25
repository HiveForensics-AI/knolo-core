# Linux systemd Unit Hardening, cgroups v2 Memory Guards & OOM Tuning Knowledge Pack

Apache-2.0 Linux systems pack for systemd sandboxing directives, cgroups v2 MemoryHigh/MemoryMax throttling, PSI stall monitoring, and socket-activated restarts.

## Included Skills
- `systemd-cgroups-v2-memory` - Linux cgroups v2 MemoryHighThrottle, MemoryMax & PSI Stall Alerts
- `systemd-service-sandboxing` - systemd Least-Privilege Sandboxing & Capability Bounding
- `systemd-watchdog-restart-limits` - systemd WatchdogSec, StartLimitBurst & Journald Rate Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cafb35e0a684082961e37439cc74be75eed772422817c5cddd6fbfdd98d9fa40`)
- Verified `stateRoot`: `sha256-8cf789bd9f669676677f764d7e52f552784334a7d426645dd00b8ad53fbd7b21`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-systemd-cgroups-oom-pack/build.mjs
node examples/linux-systemd-cgroups-oom-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
