---
name: pinned-builders-and-project-toml
description: Pin Cloud Native Buildpacks builder digests and declarative project.toml build config in every repo.
---
# Pinned CNB Builders & Declarative project.toml Hygiene

## Operational Guidance
- Pin exact builder image tags/digests (for example paketobuildpacks/builder-jammy-base@sha256:...) and explicit buildpack order in project.toml so application builds do not unexpectedly shift runtime major versions.
- Use project.toml [io.buildpacks.exclude] rules to strip .git, docs, and local test fixtures from the build context, speeding up pack build uploads and reducing unnecessary cache invalidation.
