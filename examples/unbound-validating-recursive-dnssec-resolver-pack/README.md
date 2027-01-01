# NLnet Labs Unbound Validating Recursive DNSSEC Resolver, QNAME Minimization & Prefetch Pack

Original Apache-2.0 engineering runbook covering Unbound recursive resolver hardening, root-hints trust anchors, slab cache sizing, and unbound-control metrics.

## Included Skills
- `dnssec-trust-anchor-and-qname-minimization` - DNSSEC Trust Anchors & QNAME Minimization
- `cache-slabs-prefetch-and-so-reuseport` - Thread Slabs, Prefetching & SO_REUSEPORT Tuning
- `access-control-and-unbound-control-telemetry` - ACL Isolation & unbound-control Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a06bb26ade0511a1f95af6bbe8ee2eac4f3272ec72b490a4602af157facc73ff`)
- Verified `stateRoot`: `sha256-b7d1c91e6d3d387958999ad6b07d9467ad60ad31fab83fd38f12415e0e263939`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/unbound-validating-recursive-dnssec-resolver-pack/build.mjs
node examples/unbound-validating-recursive-dnssec-resolver-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
