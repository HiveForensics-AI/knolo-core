---
name: signed-pipelines-and-pr-secret-isolation
description: Sign .drone.yml manifests and forbid pull_request access to production deployment secrets.
---
# Signed Drone Pipelines & Pull-Request Secret Isolation

## Operational Guidance
- Keep pull_request=false on all production cloud, registry, and signing secrets so untrusted forks cannot exfiltrate credentials by editing .drone.yml.
- Sign sensitive repositories with drone sign --save and enforce trusted-mode boundaries strictly on vetted platform repositories rather than enabling privileged Docker-in-Docker globally.
