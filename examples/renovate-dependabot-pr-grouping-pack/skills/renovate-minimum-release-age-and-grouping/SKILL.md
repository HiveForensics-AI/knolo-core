---
name: renovate-minimum-release-age-and-grouping
description: Defend against newly published malicious npm/PyPI versions and PR noise in Renovate using minimumReleaseAge cooldowns, packageRules grouping, and prConcurrentLimit.
---
# Renovate Supply-Chain Cooldowns & PR Grouping

## Dependency Hygiene
- Set `minimumReleaseAge: "3 days"` (or `7 days` for non-security updates) in `renovate` so freshly hijacked npm/PyPI releases are revoked upstream before your CI ever installs or executes them (while letting verified CVE security alerts bypass the cooldown via `vulnerabilityAlerts`).
- Group related packages together (`@aws-sdk/*`, `@opentelemetry/*`, `@types/*`, ESLint/Prettier ecosystems, minor/patch devDependencies) and cap `prConcurrentLimit: 5` + `prHourlyLimit: 2` so dependency bots never flood CI queues.
- Schedule non-urgent updates on a weekly window (`before 6am on Monday`) rather than interrupting engineers all week.
