---
name: renovate-self-hosted-secrets-and-monorepos
description: Keep Renovate/Dependabot secure in private monorepos with scoped registry tokens, disabled arbitrary postUpgradeTasks, and workspace version alignment.
---
# Monorepo & Secret Safety

## Security Controls
- Scope Renovate/Dependabot credentials to read-only private package registries + PR write permissions on target repos—never grant org-admin tokens or production deploy secrets to dependency-update workflows.
- Keep `allowedPostUpgradeCommands` empty or strictly allowlisted in self-hosted Renovate so untrusted repo `renovate.json` files cannot achieve arbitrary command execution on shared runners.
- Share one centralized org preset repo (`extends: ["github>org/renovate-config"]`) across services to keep policies uniform.
