# Renovate & Dependabot PR Grouping, Automerge Guardrails & Lockfile Maintenance Knowledge Pack

Dependency automation hygiene for Renovate/Dependabot grouped updates, release-age cooldowns against supply-chain attacks, and safe automerge rules.

## Included Skills
- `renovate-minimum-release-age-and-grouping` - minimumReleaseAge Supply-Chain Cooldowns, Logical Grouping & PR Rate Limits
- `renovate-safe-automerge-and-major-review` - Safe Patch/Minor Automerge Gates, Pinning Digests & Blocking Major Automerge
- `renovate-self-hosted-secrets-and-monorepos` - Isolated Registry Tokens, Allowed Post-Upgrade Tasks & Monorepo Sync

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c87e835d9a2ca601fed71b25d3c1d9307c420846945bfca6d950c4ee66b14382`)
- Verified `stateRoot`: `sha256-7cda8d734ab3e8619a3bd75f094fd330e30c089fe71586288fff55317a493c29`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/renovate-dependabot-pr-grouping-pack/build.mjs
node examples/renovate-dependabot-pr-grouping-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
