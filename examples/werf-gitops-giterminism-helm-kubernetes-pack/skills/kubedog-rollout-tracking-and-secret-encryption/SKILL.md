---
name: kubedog-rollout-tracking-and-secret-encryption
description: Track live pod logs/events during werf converge and encrypt Kubernetes secrets in Git with WERF_SECRET_KEY.
---
# Live Rollout Tracking & Encrypted Git Secrets

## Operational Guidance
- Use werf converge's built-in resource tracking (with annotations like werf.io/fail-mode and werf.io/track-termination-mode) so CrashLoopBackOff or failed migration Jobs fail the CI job immediately with real container logs.
- Encrypt chart secret values under .helm/secret-values.yaml with werf helm secret encrypt and inject WERF_SECRET_KEY strictly from protected CI environment secrets.
