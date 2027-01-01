# Unbound Recursive Resolver & Knot DNS Authoritative DNSSEC/Anycast Pack

Original Apache-2.0 engineering runbook covering Unbound DNSSEC validation, QNAME minimization, prefetch/serve-expired, and Knot DNS automated KSK/ZSK rollovers.

## Included Skills
- `unbound-hardening-and-serve-expired` - Unbound DNSSEC Validation, QNAME Minimization & Serve-Expired
- `knot-dns-automated-key-rollover` - Knot DNS Automated ZSK/KSK Rollover & Catalog Zones

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5b64802b847a0ca57c0c27fc29489275f50026eb902c6083e16b468093ef5e4c`)
- Verified `stateRoot`: `sha256-a5ed1a52689ce82338db65671b93722541f99e0d490e14ae675961e3acb83ee6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/unbound-knot-authoritative-dnssec-anycast-pack/build.mjs
node examples/unbound-knot-authoritative-dnssec-anycast-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
