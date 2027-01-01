# Linux nftables Atomic Rulesets, Named Sets/Maps, Rate Metering & Conntrack Hardening Pack

Original Apache-2.0 engineering runbook covering nftables atomic table reloads, dynamic IP timeout sets, SSH/API rate meters, and conntrack table sizing.

## Included Skills
- `atomic-flush-and-inet-dualstack` - Atomic Ruleset Reloads & Dual-Stack inet Family
- `named-sets-verdict-maps-and-meters` - Named Timeout Sets, Verdict Maps & Dynamic Rate Limiting
- `conntrack-sizing-and-notrack-bypass` - Conntrack Sizing & raw-table notrack Bypass

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5731ceed414933dde3ef0979ef2a17cd8f59a0baab3cf1684bba4426ce7033c2`)
- Verified `stateRoot`: `sha256-83937680fa4283695a4fca801855289d049accb1ed726a4c6cecbc65835ff345`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nftables-stateful-sets-maps-conntrack-hardening-pack/build.mjs
node examples/nftables-stateful-sets-maps-conntrack-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
