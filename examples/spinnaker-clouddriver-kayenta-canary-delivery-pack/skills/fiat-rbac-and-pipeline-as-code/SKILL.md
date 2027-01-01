---
name: fiat-rbac-and-pipeline-as-code
description: Prevent unauthorized deployments with Fiat application permissions and Git-managed pipeline JSON.
---
# Fiat Service Account RBAC & Pipeline-as-Code

## Operational Guidance
- Bind automated pipeline triggers to least-privilege Fiat runAsUser service accounts so an engineer leaving a team does not break production triggers.
- Manage Spinnaker pipelines via spin CLI or pipeline templates in Git with code review rather than ad-hoc Deck UI edits.
