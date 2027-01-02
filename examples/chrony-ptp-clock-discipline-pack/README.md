# Chrony NTP & Linux PTP (ptp4l) Clock Synchronization, Leap Smearing & Skew Alerts Knowledge Pack

Time-synchronization operations for Chrony NTP slewing, hardware-timestamped PTP (ptp4l/phc2sys), leap-second smear consistency, and distributed-DB skew alerts.

## Included Skills
- `chrony-slewing-and-stratum-redundancy` - Chrony makestep Bounds, Diverse NTP Pools & Avoiding Step Jumps
- `linux-ptp4l-phc2sys-hardware-timestamps` - Hardware PTP (ptp4l + phc2sys), NIC Timestamping & Cloud PHC Devices
- `clock-skew-monitoring-and-db-impact` - Root Dispersion Monitoring, Skew Alerts & Distributed DB Clock Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 61547e2a329580d18b26b83aa22561bd9ad0cd696b9720603bfe73d6472ec50b`)
- Verified `stateRoot`: `sha256-5419f46ebb7d3eaf58c5f03bbf413758bb479223de000a05e0030e8ec1e19c40`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/chrony-ptp-clock-discipline-pack/build.mjs
node examples/chrony-ptp-clock-discipline-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
