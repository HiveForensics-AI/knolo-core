---
name: subscriptions-feeds-and-localization-overrides
description: Distribute Helm charts and Kubernetes manifests via Clusternet Subscriptions with Localization/Globalization overrides.
---
# Declarative Helm Subscriptions & Localization Overrides

## Operational Guidance
- Manage shared base HelmChart or manifest Feeds once in the Clusternet parent cluster, targeting child clusters via Subscription label selectors and injecting per-region image mirrors or replica counts cleanly via Localization/Globalization CRDs.
- Use Subscription schedulingStrategy (Replication vs Dividing) intentionally and enable pre-sync dry-run validation in staging clusters before promoting Helm chart version bumps fleet-wide.
