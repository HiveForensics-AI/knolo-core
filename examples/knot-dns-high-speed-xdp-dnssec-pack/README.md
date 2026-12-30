# CZ.NIC Knot DNS High-Speed Authoritative Server, AF_XDP Filtering & Automated DNSSEC Rollover Knowledge Pack

Original Apache-2.0 engineering runbook covering Knot DNS automated KSK/ZSK DNSSEC policies, catalog zones, QUIC/TLS DoQ/DoT transfers, and XDP DDoS resilience.

## Included Skills
- `automated-dnssec-policies-and-cds-cdnskey` - Automated Knot DNSSEC Policies & Zero-Touch Key Rollovers
- `catalog-zones-and-quic-xfr-security` - RFC 9432 Catalog Zones & Encrypted Zone Transfers
- `rrl-and-af-xdp-ddos-hardening` - Response Rate Limiting (mod-rrl) & AF_XDP Edge Acceleration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 33a3e48d74558f7d00ea1edb097440d64b4ad8fece8777e86ca8779156118f42`)
- Verified `stateRoot`: `sha256-cd6da0c78f56a067f322d28ea909300bd049e0e61f53c53e339304ad2f21e045`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/knot-dns-high-speed-xdp-dnssec-pack/build.mjs
node examples/knot-dns-high-speed-xdp-dnssec-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
