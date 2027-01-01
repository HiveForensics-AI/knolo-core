# Puppet Server & PuppetDB, r10k Git Environments, Hiera-eyaml & Catalog Rollout Pack

Original Apache-2.0 engineering runbook covering Puppet Server JVM tuning, r10k Control Repo workflows, Hiera-eyaml secret encryption, and noop canary deployments.

## Included Skills
- `r10k-control-repo-and-pinned-puppetfile` - r10k Control Repo & Pinned Puppetfile Modules
- `hiera-eyaml-and-ca-certificate-hygiene` - Hiera-eyaml Secret Encryption & Puppet CA Hygiene
- `jruby-sizing-puppetdb-and-noop-canaries` - JRuby Pool Sizing, PuppetDB Pruning & Noop Canaries

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bcd9fe540a3078a73fc2475429cb841ca7637a1d972a051577d482d8803e1c37`)
- Verified `stateRoot`: `sha256-8eaafd77b8381fa49cbf86bf0dd759d8aef1c437f524262f08f56efc3320f8a6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/puppet-server-r10k-eyaml-catalog-ops-pack/build.mjs
node examples/puppet-server-r10k-eyaml-catalog-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
