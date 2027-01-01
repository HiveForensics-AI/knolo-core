---
name: r10k-control-repo-and-pinned-puppetfile
description: Keep Puppet environments reproducible across branches without drifting Forge dependencies.
---
# r10k Control Repo & Pinned Puppetfile Modules

## Operational Guidance
- Pin exact semantic versions or commit SHAs for every Forge and Git module in Puppetfile and deploy via r10k deploy environment -p from CI webhooks.
- Validate manifests with puppet parser validate and rspec-puppet unit tests before merging into the production branch.
