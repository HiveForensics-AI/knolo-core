---
name: secret-handles-and-ci-engine-caching
description: Pass tokens strictly as Dagger Secret objects and configure remote BuildKit cache backends for ephemeral runners.
---
# Zero-Leak Secret Handles & Remote Engine Cache Persistence

## Operational Guidance
- Pass API keys, NPM tokens, and registry passwords exclusively as typed Dagger Secret handles (withSecretVariable / withMountedSecret) rather than plain string arguments so secrets are scrubbed from traces and never written into container layers.
- Configure Dagger Cloud or persistent self-hosted Dagger Engine / registry cache export on ephemeral GitHub Actions runners so BuildKit layers survive across workflow runs.
