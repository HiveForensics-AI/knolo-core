# Linux DM-Multipath & Open-iSCSI SAN Storage, ALUA Path Priority, Queueing & Failover Pack

Original Apache-2.0 engineering runbook covering multipathd ALUA configuration, open-iscsi dual-fabric session tuning, WWID bindings, and online LUN resize.

## Included Skills
- `alua-prio-and-no-path-retry-policies` - ALUA Path Prioritizers & no_path_retry Guardrails
- `open-iscsi-dual-subnet-and-timers` - Open-iSCSI Dual-Fabric Interfaces & Replacement Timeouts
- `wwid-aliases-and-online-lun-expansion` - Deterministic WWID Aliases & Zero-Downtime LUN Resize

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 47283edf09c453257ee8435488dd5770840d04d28ad15397544f0a91f55fbb5e`)
- Verified `stateRoot`: `sha256-7f7cfffa04be3c378ff99bf3e4ca86d85b6263b07f55d4b4d09459a9d3f325b3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-dm-multipath-iscsi-alua-failover-pack/build.mjs
node examples/linux-dm-multipath-iscsi-alua-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
