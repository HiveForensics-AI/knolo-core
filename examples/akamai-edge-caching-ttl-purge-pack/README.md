# Akamai Edge Cache Keys, Fast Purge by Cache-Tag & SureRoute/Origin Shielding Knowledge Pack

Enterprise CDN engineering for Akamai Property Manager cache-key hygiene, Edge-Cache-Tag Fast Purge, Tiered Distribution origin shielding, and CI staging activation.

## Included Skills
- `akamai-cache-tags-and-fast-purge` - Edge-Cache-Tag Grouping, Fast Purge Invalidate vs Delete & Cache-Key Query Stripping
- `akamai-tiered-distribution-and-stale-serve` - Tiered Distribution Origin Shielding, Serve Stale on Error & Site Shield Origin ACLs
- `akamai-property-manager-staging-and-iac` - Mandatory Staging Activation Tests, Akamai Terraform Provider & Pragma Debug Headers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 764fd9590221276f3f4175b9769c766b788ed4cb2d4dfee5e66b53917e47b8a4`)
- Verified `stateRoot`: `sha256-896ce5e60b35ea55a3e48cb5962a2b143bd7db51b8bb0b48bd36362c000ae72d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/akamai-edge-caching-ttl-purge-pack/build.mjs
node examples/akamai-edge-caching-ttl-purge-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
