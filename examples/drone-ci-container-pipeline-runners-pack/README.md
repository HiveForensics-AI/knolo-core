# Drone CI Container-Native Pipelines, Autoscaler Runners, Secret Scopes & Promotion Workflows Knowledge Pack

Original Apache-2.0 engineering runbook covering Drone CI Docker/Kubernetes runners, signed .drone.yml verification, pull-request secret isolation, and environment promotion gates.

## Included Skills
- `signed-pipelines-and-pr-secret-isolation` - Signed Drone Pipelines & Pull-Request Secret Isolation
- `kubernetes-and-docker-runner-resource-caps` - Drone Runner Concurrency & Ephemeral Workspace Guardrails
- `promotion-gates-and-matrix-deduplication` - Controlled Promote Workflows & Event Trigger Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6ccfcf307d137ac703661c3290780342842d099bd1718d86a649464aec243603`)
- Verified `stateRoot`: `sha256-6932f1aacbd37708e2f05df353160d15fc541e29f776fd92ddd0a1bd24666bc2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/drone-ci-container-pipeline-runners-pack/build.mjs
node examples/drone-ci-container-pipeline-runners-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
