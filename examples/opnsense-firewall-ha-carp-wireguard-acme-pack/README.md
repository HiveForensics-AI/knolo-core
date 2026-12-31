# OPNsense Open-Source Firewall & Router, CARP/pfsync HA Pairs, WireGuard/IPsec, Unbound DNS & Config Backups Pack

Original Apache-2.0 engineering runbook covering OPNsense CARP active-backup HA, XML config Git/Nextcloud backups, Suricata IPS inline tuning, and WireGuard multi-WAN failover.

## Included Skills
- `carp-pfsync-ha-and-xmlrpc-config-sync` - CARP Active-Backup HA, pfsync State Sync & XMLRPC Hygiene
- `encrypted-config-backups-and-zfs-boot-environments` - ZFS Boot Environments & Encrypted Config.xml Backups
- `default-deny-vlan-segmentation-and-ids-tuning` - Inter-VLAN Micro-Segmentation & Suricata IPS Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 71ccfe18e18bf4bf14903f4775ed1f74ed1120005e4c1384c8d7b7c5b05be0a9`)
- Verified `stateRoot`: `sha256-1d8dfc5603bc1bbde05a4daec480acb14daad260942e2f7530134b601dd259be`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opnsense-firewall-ha-carp-wireguard-acme-pack/build.mjs
node examples/opnsense-firewall-ha-carp-wireguard-acme-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
