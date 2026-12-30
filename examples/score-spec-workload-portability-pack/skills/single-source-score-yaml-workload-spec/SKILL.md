---
name: single-source-score-yaml-workload-spec
description: Define container ports, env vars, and abstract resource dependencies once in CNCF score.yaml.
---
# Single-Source score.yaml Contracts & Abstract Resource Dependencies

## Operational Guidance
- Commit one environment-agnostic score.yaml per service repository declaring containers, service ports, probes, and typed abstract resources (postgres, redis, s3-bucket, dns, route) rather than maintaining diverging docker-compose.yml and Helm values manually.
- Validate score.yaml syntax and required resource contracts in CI via score-compose / score-k8s generate --dry-run on every pull request.
