---
name: jcasc-and-pinned-plugin-manifests
description: Eliminate click-ops drift in Jenkins controllers with versioned JCasC YAML and plugins.txt manifests.
---
# JCasC Declarative Config & Pinned Plugin Versions

## Operational Guidance
- Pin exact plugin versions in plugins.txt installed via jenkins-plugin-cli during container image builds rather than updating plugins live through the UI.
- Store JCasC configuration in Git with secret interpolation (${SECRET_NAME}) backed by Vault/Kubernetes Secrets instead of plaintext XML credentials.
