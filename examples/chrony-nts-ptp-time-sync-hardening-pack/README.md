# Chrony Precision Time Sync, NTS Authenticated NTP, PHC/PTP Hardware Clocks & Slew Safety Pack

Original Apache-2.0 engineering runbook covering Chrony Network Time Security (NTS), slewing vs stepping for databases, local stratum relays, and chronyc diagnostics.

## Included Skills
- `nts-authentication-and-pool-diversity` - NTS Cryptographic Time Auth & Multi-Source Quorum
- `makestep-slew-safety-for-databases` - Safe Clock Slewing vs Stepping for Distributed Databases
- `ptp-phc-refclock-and-monitoring` - AWS/GCP/Hardware PHC Refclocks & Tracking SLIs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 152d09ac6c99b6ff3862744ec87582c8e079029f13b6ba51ce90170d4a67a24e`)
- Verified `stateRoot`: `sha256-7012af9a82e0aece47040f0395fa77e7fb26acdb44581d434c97f81e546420d0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/chrony-nts-ptp-time-sync-hardening-pack/build.mjs
node examples/chrony-nts-ptp-time-sync-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
