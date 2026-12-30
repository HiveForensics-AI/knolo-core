---
name: scoped-packages-and-dependency-confusion-defense
description: Block upstream npmjs fallback for internal @org/* packages in Verdaccio to stop dependency-confusion attacks.
---
# Preventing Dependency Confusion via Strict Package Uplink Rules

## Operational Guidance
- Configure Verdaccio packages rules so internal scopes ('@myorg/*') explicitly omit proxy: npmjs (only allowing local publish/access), preventing an attacker from squatting an internal package name on public npmjs.org.
- Order Verdaccio package match globs from most specific ('@myorg/*') to generic ('**') and enforce authenticated access/publish/unpublish rules rather than leaving $all publish rights enabled.
