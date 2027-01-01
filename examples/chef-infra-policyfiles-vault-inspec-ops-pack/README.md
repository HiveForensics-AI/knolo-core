# Chef Infra Policyfiles, Chef Vault Secrets, InSpec Compliance & Ohai Tuning Pack

Original Apache-2.0 engineering runbook covering Chef Policyfile locks, Chef Vault/Data Bag encryption, InSpec verification profiles, and chef-client splay hygiene.

## Included Skills
- `policyfiles-over-berkshelf-and-roles` - Immutable Chef Policyfiles & Lockfile Promotion
- `chef-vault-and-sensitive-resource-guards` - Chef Vault Encryption & Sensitive Resource Diffs
- `client-splay-and-ohai-plugin-pruning` - Client Splay Jitter & Ohai Attribute Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c7cae03dbef9d4c19df631e8d2404bf2166f6e5397e33b489271af7692014c5b`)
- Verified `stateRoot`: `sha256-d4d53ddc6a17eae0a9dad639b527af068dd6690a11ceca897d6e25fd82b44c85`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/chef-infra-policyfiles-vault-inspec-ops-pack/build.mjs
node examples/chef-infra-policyfiles-vault-inspec-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
