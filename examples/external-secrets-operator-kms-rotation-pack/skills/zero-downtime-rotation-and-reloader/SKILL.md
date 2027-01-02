# Zero-Downtime Secret Rotation & Template Validation

## Coordinating Rotation Without Pod Outages
- Always rotate credentials with dual-active keys (e.g. `current` + `previous` passwords or JWKS signing keys) so pods running with the prior mounted Secret remain authenticated while rolling restarts pick up the refreshed value.
- Use `spec.target.template` with explicit `engineVersion: v2` and `mergePolicy: Replace` when synthesizing config files or connection strings, and validate that missing keys fail closed rather than templating empty strings.
- Pair ESO with hash-annotated Deployment rollouts (or Stakater Reloader scoped explicitly to opt-in Deployments) so secret updates propagate smoothly under PodDisruptionBudget constraints.\n