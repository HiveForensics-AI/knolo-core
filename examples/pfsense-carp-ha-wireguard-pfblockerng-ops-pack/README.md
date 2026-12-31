# pfSense Firewall & Edge Router, CARP/pfsync High Availability, WireGuard/OpenVPN, Suricata & AutoConfigBackup Pack

Original Apache-2.0 engineering runbook covering pfSense CARP/pfsync active-standby failover, ZFS boot snapshots, pfBlockerNG DNSBL/IP lists, and WireGuard site-to-site tunnels.

## Included Skills
- `carp-failover-pfsync-and-outbound-nat` - CARP Active-Standby HA & Deterministic Outbound NAT
- `zfs-boot-environments-and-encrypted-xml-backups` - ZFS Upgrade Snapshots & Encrypted Off-Box Config Backups
- `least-privilege-vlan-rules-and-dns-resolver` - Inter-VLAN Isolation & Hardened Unbound DNS Resolver

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 054596bccb5f0f4091ee050404a72caa410bad90e0b188b57a6a5f47a77f635f`)
- Verified `stateRoot`: `sha256-77821c76871b4901ea225216a5a1fb78b003f2ca1c4cc20d6d2f49b64f64aab4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pfsense-carp-ha-wireguard-pfblockerng-ops-pack/build.mjs
node examples/pfsense-carp-ha-wireguard-pfblockerng-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
