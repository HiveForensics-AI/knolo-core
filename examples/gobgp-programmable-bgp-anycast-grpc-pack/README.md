# GoBGP Programmable BGP Daemon, gRPC Route Injection, RPKI Validation & Anycast Health Checks Knowledge Pack

Original Apache-2.0 engineering runbook covering GoBGP gRPC dynamic VIP announcements, RPKI/ROA origin validation, BFD fast failover, and strict prefix-list filtering.

## Included Skills
- `strict-prefix-filters-and-max-prefix` - Strict Prefix-Set Filtering, Max-Prefix Caps & Session Hardening
- `anycast-healthcheck-and-graceful-withdrawal` - Health-Coupled Anycast VIPs & Zero-Drop Maintenance Withdrawal
- `rpki-roa-validation-and-bmp-telemetry` - RPKI Origin Validation & BGP Telemetry Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 080ac62dc499736d64fbe5992613862d0ad3ad8a22de552649ee9dcf3abe9207`)
- Verified `stateRoot`: `sha256-4efa81e05e26189f921b5398a9d7950238b1b639bff5fc7e99eeea43a5e64e70`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gobgp-programmable-bgp-anycast-grpc-pack/build.mjs
node examples/gobgp-programmable-bgp-anycast-grpc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
