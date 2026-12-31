# VyOS Open-Source Network Router, FRR BGP/OSPF Peering, Commit-Confirm Rollbacks & VRRP HA Operations Pack

Original Apache-2.0 engineering runbook covering VyOS commit-confirm safety, FRR BGP prefix-list/RPKI filtering, VRRP + conntrack-sync HA pairs, and WireGuard site-to-site routing.

## Included Skills
- `commit-confirm-and-git-config-archiving` - Remote-Safe commit-confirm & Automated Config Archiving
- `frr-bgp-prefix-lists-and-rpki-validation` - Strict FRR BGP Prefix Filtering, Max-Prefix & RPKI
- `vrrp-conntrack-sync-and-wireguard-vti` - Stateful VRRP/Conntrack-Sync HA & Dynamic WireGuard Routing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1122f921fe6bf026253f5c8070150ff06cd67df6619a16b27f4ee263b1816532`)
- Verified `stateRoot`: `sha256-23130990813d7c73c00918c3809b72c5f38ce1f038a61790ad9828cbd248ead3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vyos-frr-bgp-wireguard-edge-routing-pack/build.mjs
node examples/vyos-frr-bgp-wireguard-edge-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
