# Linux TCP Backlog, Conntrack Table Sizing & Ephemeral Port Tuning Knowledge Pack

Apache-2.0 Linux networking pack for somaxconn/SYN-backlog sizing, nf_conntrack exhaustion prevention, TIME_WAIT/ephemeral port headroom, and BBR/NIC ring tuning.

## Included Skills
- `linux-conntrack-table-sizing` - Linux ConntrackTableExhaustion Prevention, Hash Buckets & NOTRACK
- `linux-tcp-backlog-ephemeral-ports` - Linux somaxconn, SYN Backlog & Ephemeral Port Range Headroom
- `linux-tcp-bbr-nic-rings` - Linux TCP BBR Congestion Control, fq Qdisc & NIC SoftIRQ/Ring Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 532c1be6820e81c721601e8b2fef10e30448d3676e270ed3f87ca6f1baf9be57`)
- Verified `stateRoot`: `sha256-ea94b3b7aac3d6356ec45f24b30b69c82629533d35cac70da7a5a56d6e54ce63`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-tcp-sysctl-conntrack-pack/build.mjs
node examples/linux-tcp-sysctl-conntrack-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
