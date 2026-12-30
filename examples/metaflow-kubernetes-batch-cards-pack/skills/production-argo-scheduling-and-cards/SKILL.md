---
name: production-argo-scheduling-and-cards
description: Promote Metaflow flows to Argo Workflows with @project namespaces and automated @card evaluation reports.
---
# Isolated @project Production Deploys & Automated @card Audits

## Operational Guidance
- Annotate production flows with @project(name=...) and deploy via argo-workflows create --production so feature-branch experiments stay completely isolated from scheduled production namespaces and artifact triggers.
- Attach @card(type='default') or custom evaluation cards to model-validation steps so every production run archives plots, confusion matrices, and data-drift summaries directly alongside the run ID.
