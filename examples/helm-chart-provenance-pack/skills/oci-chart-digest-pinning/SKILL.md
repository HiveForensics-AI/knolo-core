# Helm OCI Registries and Immutable Chart Digest Pinning

Mutable SemVer tags (`1.4.2`) in classic HTTP chart repositories or OCI registries can be overwritten silently if registry immutability is disabled or credentials are compromised.

## Pinning charts deterministically

- Host internal and mirrored charts in an OCI registry (`oci://registry.example.com/charts/service`) with tag immutability enabled.
- Pin deployed chart versions by full manifest digest (`oci://registry.example.com/charts/service@sha256:...` where supported by Flux/ArgoCD/Helm tooling) or verify the downloaded `.tgz` SHA-256 against a version-controlled digest manifest before `helm upgrade`.
- Commit `Chart.lock` to Git for umbrella charts and run `helm dependency build` (NOT `helm dependency update`) in CI so subchart versions and `digest` fields in `Chart.lock` are strictly enforced without silent upgrades.
