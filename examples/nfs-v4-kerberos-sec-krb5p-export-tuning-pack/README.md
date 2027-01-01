# Linux NFSv4.2 Kerberos (krb5p), Single-Port 2049 Firewall, rsize/wsize & nconnect Pack

Original Apache-2.0 engineering runbook covering NFSv4-only lockdown, Kerberos krb5p encryption, nconnect multi-TCP throughput, and root_squash/fsid safety.

## Included Skills
- `nfsv4-only-and-kerberos-krb5p` - NFSv4-Only Port 2049 Lockdown & sec=krb5p Encryption
- `nconnect-rsize-wsize-and-hard-mounts` - nconnect Multi-Stream Throughput & Hard Mount Safety
- `idmapd-and-nfsstat-latency-diagnostics` - idmapd Domain Alignment & nfsstat/nfsiostat Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d6e1c30025e06a3ff61c737997e4c5a5e153675647bfc7f89b3b2867b2375f3d`)
- Verified `stateRoot`: `sha256-59babee700deb21c78fc59837291cfb8bc7131a58c3b97e693e11a8764f1aa2e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nfs-v4-kerberos-sec-krb5p-export-tuning-pack/build.mjs
node examples/nfs-v4-kerberos-sec-krb5p-export-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
