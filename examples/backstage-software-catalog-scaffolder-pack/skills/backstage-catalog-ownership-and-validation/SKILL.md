---
name: backstage-catalog-ownership-and-validation
description: Prevent stale orphan services in Backstage by enforcing valid group spec.owner fields, explicit lifecycles, and CI schema validation on catalog-info.yaml.
---
# Backstage Software Catalog Integrity

## Catalog Governance
- Require every production repository to carry a validated `catalog-info.yaml` with `spec.owner` pointing to a real **Group** (team, never an individual employee who may leave) synced automatically from your IdP (Okta/Entra/GitHub Teams) in `backstage`.
- Enforce explicit `spec.lifecycle` (`experimental`, `production`, `deprecated`), `spec.system`, and `providesApis` / `consumesApis` links so dependency graphs and incident ownership stay trustworthy.
- Validate `catalog-info.yaml` syntax and entity references in PR CI (e.g. `backstage-catalog-validator`) before merge.
