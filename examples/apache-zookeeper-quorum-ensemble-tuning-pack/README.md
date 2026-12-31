# Apache ZooKeeper Quorum Ensemble Operations, Dedicated Transactional Log Disks, Autopurge & Four-Letter Security Pack

Original Apache-2.0 engineering runbook covering ZooKeeper 3/5-node odd ensembles, dedicated dataLogDir NVMe isolation, autopurge snapshot cleanup, and TLS/SASL quorum hardening.

## Included Skills
- `dedicated-datalogdir-and-gc-pause-control` - Dedicated dataLogDir I/O Isolation & JVM GC Pause Control
- `odd-quorum-sizing-and-autopurge-retention` - Odd Ensemble Quorum Sizing & Automated Snapshot Purge
- `quorum-tls-sasl-and-4lw-allowlist` - Quorum TLS, ACL Enforcement & Four-Letter Command Lockdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 071dab2b948f9d14bc44f41542dcf963806cd176e46e611ac60a26e862a6e795`)
- Verified `stateRoot`: `sha256-159d0f7f880409186f563896d06789d844f6b249045322c0423cf7c88460bdeb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-zookeeper-quorum-ensemble-tuning-pack/build.mjs
node examples/apache-zookeeper-quorum-ensemble-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
