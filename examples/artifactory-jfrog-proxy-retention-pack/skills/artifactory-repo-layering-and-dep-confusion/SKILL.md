---
name: artifactory-repo-layering-and-dep-confusion
description: Prevent supply-chain dependency confusion in JFrog Artifactory by placing internal local repos ahead of remote proxies and setting include/exclude patterns.
---
# Artifactory Repository Layering & Supply-Chain Safety

## Dependency-Confusion Defense
- Always resolve CI and developer packages through **Virtual** repositories in `artifactory` that order internal **Local** repos strictly ahead of external **Remote** proxy caches (`npm`, `PyPI`, `Maven Central`, `Docker Hub`).
- Add explicit **Exclude Patterns** (`@mycorp/**`, `com/mycorp/**`, `mycorp-*`) on every Remote repository so Artifactory never fetches an attacker-squatted public package matching an internal namespace.
- Point `npm`/`pip`/`mvn` configs exclusively at your internal Virtual repository URLs and restrict outbound internet access on CI runners.
