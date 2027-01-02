---
name: skaffold-tilt-port-forward-and-ci-profiles
description: Keep multi-service local K8s environments predictable with fixed port-forwards, resource dependency ordering, and immutable digest deploys in CI.
---
# Multi-Service Local Orchestration

## Team DX Operations
- Define explicit local `portForward` mappings (`localPort` fixed per service, e.g. API `8080`, Postgres `5432`, UI `3000`) and service readiness dependencies (`resource_deps` in Tilt) so databases migrate before app pods start.
- Group optional heavy observability/analytics stacks into opt-in Tilt labels or Skaffold profiles (`--profile=observability`) so laptops with 16 GB RAM do not OOM running the full mesh.
- Reuse Skaffold `render` + `apply` (with immutable `@sha256:` image digests) in CI/CD pipelines so local dev and staging share one build contract.
