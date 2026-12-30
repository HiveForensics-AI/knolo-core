---
name: local-score-compose-and-prod-score-k8s-parity
description: Hydrate identical score.yaml files locally with score-compose and for Kubernetes with score-k8s provisioners.
---
# Local score-compose & Production score-k8s Provisioner Parity

## Operational Guidance
- Run score-compose init && score-compose generate score.yaml locally to spin up ephemeral Postgres/Redis containers and HTTP routes wired identically to production environment variable placeholders (${resources.db.host}).
- Let platform teams own score-k8s provisioner templates translating those same abstract resource types into production ExternalSecrets, CloudNativePG clusters, and Gateway API HTTPRoutes with org security baselines baked in.
