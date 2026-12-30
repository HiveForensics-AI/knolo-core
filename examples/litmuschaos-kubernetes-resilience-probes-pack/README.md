# LitmusChaos Kubernetes Fault Injection, Steady-State Probes & Blast-Radius Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering LitmusChaos ChaosEngine targeting, continuous HTTP/PromQL resilience probes, RBAC blast-radius caps, and CI game-days.

## Included Skills
- continuous-steady-state-probes - Steady-State HTTP & PromQL Resilience Probes
- blast-radius-and-rbac-scoping - Blast-Radius Caps & Namespace-Scoped Chaos RBAC
- chaos-schedule-and-resilience-scoring - Automated Staging Game-Days & Resilience Score Regression

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 329410867a17c670987bb086b57d3543118e62c78ba1e9c7f6d8d7040d924e04)
- Verified stateRoot: sha256-201db0474ef3d5f189098b0960854defcb2d9befe722c737d904225c82154162
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/litmuschaos-kubernetes-resilience-probes-pack/build.mjs
node examples/litmuschaos-kubernetes-resilience-probes-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
