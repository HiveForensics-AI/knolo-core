---
name: dqlite-backups-and-certificate-renewal
description: Back up MicroK8s Dqlite state/Velero manifests and monitor internal cluster certificate expiration.
---
# Cluster State Backups & Certificate Renewal Hygiene

## Operational Guidance
- Back up /var/snap/microk8s/current/var/kubernetes/backend (plus Velero Kubernetes resource backups) off-host before cluster upgrades or node replacements.
- Check microk8s refresh-certs --check regularly and renew server/front-proxy-client certificates proactively before the 1-year default expiry.
