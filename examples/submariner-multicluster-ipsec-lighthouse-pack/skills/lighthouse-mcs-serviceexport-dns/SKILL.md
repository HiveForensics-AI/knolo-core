---
name: lighthouse-mcs-serviceexport-dns
description: Expose cross-cluster services cleanly via Kubernetes Multi-Cluster Services (ServiceExport) and Lighthouse CoreDNS.
---
# Lighthouse ServiceExport Discovery & Headless DNS Hygiene

## Operational Guidance
- Export only explicitly intended multi-cluster services via Kubernetes ServiceExport CRDs and resolve them deterministically at <service>.<namespace>.svc.clusterset.local through Submariner Lighthouse CoreDNS forwarding.
- Configure CoreDNS clusterset.local forward blocks cleanly on every participating cluster and run subctl diagnose all plus subctl verify connectivity tests after every CNI or Kubernetes minor upgrade.
