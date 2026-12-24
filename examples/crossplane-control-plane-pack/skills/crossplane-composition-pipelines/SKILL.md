# Crossplane Composition Function Pipelines & Schema Evolution

## Operational Rules
- Author new Compositions using `mode: Pipeline` with version-pinned composition functions instead of legacy Patch-and-Transform blocks for testable, deterministic resource rendering.
- Keep XRDs backward-compatible by adding optional fields with explicit defaults and validating changes with `crossplane beta render` and `crossplane beta validate` in CI.
- Enforce deterministic `external-name` annotations on stateful managed resources so re-rendering a Composition never triggers destructive recreation.
- Pin every Configuration and Provider package digest in GitOps manifests so reconciliation cannot drift onto untested upstream releases.

## Verification Checklist
- Run `crossplane beta render` on representative Claim fixtures and verify diff stability across commits.
- Confirm `kubectl get xrd` reports `ESTABLISHED=True` and `OFFERED=True` with zero schema validation warnings.\n