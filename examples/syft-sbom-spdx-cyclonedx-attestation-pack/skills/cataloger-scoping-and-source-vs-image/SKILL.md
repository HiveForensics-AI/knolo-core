---
name: cataloger-scoping-and-source-vs-image
description: Tune Syft --scope, cataloger selection, and exclude globs to eliminate test-fixture false positives.
---
# Cataloger Scoping & Eliminating Test-Fixture Noise

## Operational Guidance
- Use --scope squashed for final runtime container image SBOMs (reflecting packages actually present in the final filesystem) and reserve --scope all-layers strictly for forensic layer-history audits.
- Exclude vendored test fixtures and documentation directories (--exclude './**/testdata/**') during source-repo Syft scans so mock lockfiles do not trigger false CVE pages downstream.
