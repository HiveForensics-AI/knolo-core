---
name: gitops-compose-stacks-and-env-secrets
description: Keep container stacks declarative in Git instead of untracked manual UI edits.
---
# GitOps Compose Stacks, Webhook Deploys & Secret Hygiene

## Operational Guidance
- Deploy Docker Compose stacks directly from pinned Git branches/tags using authenticated webhook triggers or bounded polling intervals with relative-path volumes validated.
- Pass runtime credentials through Portainer stack environment secrets or Docker Swarm secrets rather than committing plaintext secrets into docker-compose.yml.
