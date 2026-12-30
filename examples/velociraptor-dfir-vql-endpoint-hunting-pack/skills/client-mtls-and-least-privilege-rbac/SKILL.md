---
name: client-mtls-and-least-privilege-rbac
description: Separate Velociraptor read-only Investigator roles from Administrator/Exec roles with SSO and audit logs.
---
# Analyst RBAC Separation & Client mTLS Certificate Hygiene

## Operational Guidance
- Restrict Velociraptor Administrator and Generic.System.PowerShell/Bash execution permissions strictly to break-glass senior responders; assign routine SOC analysts read-only Investigator/Artifact Writer roles behind corporate OIDC SSO.
- Protect the Velociraptor CA private key and server.config.yaml securely because client-to-server mutual TLS certificates and signed client installers derive from that root trust.
