# Pulumi Automation API, KMS Secrets Providers & CrossGuard Policy Pack

Original Apache-2.0 engineering runbook covering Pulumi stack references, KMS secret encryption, CrossGuard policy packs, and refresh-before-up drift workflows.

## Included Skills
- `kms-secrets-and-stack-reference-boundaries` - KMS Secret Providers & Typed StackReference Contracts
- `crossguard-policies-and-automation-ci` - CrossGuard Policy Packs & Automation API Preview Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 70a14be1946f1cf955787b9e7dfe8280def03906f79ddc6bc9c1b77d05f46d17`)
- Verified `stateRoot`: `sha256-722d45688baf864849363ca31faf48256531f2f0aa059a4ea7aed4b50cd0f5e8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pulumi-automation-api-stack-secrets-ops-pack/build.mjs
node examples/pulumi-automation-api-stack-secrets-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
