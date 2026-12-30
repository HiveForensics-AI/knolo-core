---
name: process-file-network-least-privilege
description: Protect service account tokens, /etc/shadow, and package managers with targeted KubeArmorPolicy rules.
---
# Least-Privilege Process, File & Token Protection Rules

## Operational Guidance
- Block unexpected execution of shells, package managers (apt, apk, yum), and reconnaissance binaries (curl, wget, nc) inside immutable production containers using KubeArmorPolicy process matchPaths/matchDirectories.
- Restrict read access on /var/run/secrets/kubernetes.io/serviceaccount/ and private TLS key directories strictly to the exact application binary via fromSource process path allowlists.
