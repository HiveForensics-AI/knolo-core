# CNCF Submariner Multi-Cluster IPsec/WireGuard Gateways, Globalnet CIDR Overlap & Lighthouse DNS Knowledge Pack

Original Apache-2.0 engineering runbook covering Submariner Broker/Gateway HA failover, Lighthouse MCS ServiceExport DNS, Globalnet overlapping-CIDR NAT, and health checks.

## Included Skills
- `gateway-ha-failover-and-cable-drivers` - Redundant Submariner Gateway Failover & Cable-Driver Selection
- `lighthouse-mcs-serviceexport-dns` - Lighthouse ServiceExport Discovery & Headless DNS Hygiene
- `globalnet-overlapping-cidr-planning` - Globalnet Overlapping-CIDR Translation & Bandwidth Monitoring

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9c7d77cdc1ef82bf60c625d5f956ab673c4bc5eff2aca882981298037d2f1255`)
- Verified `stateRoot`: `sha256-f9a63f0236953306429bc0db5f04a9dd12edca239f954508b8b59a23815d5db4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/submariner-multicluster-ipsec-lighthouse-pack/build.mjs
node examples/submariner-multicluster-ipsec-lighthouse-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
