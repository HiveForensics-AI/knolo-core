---
name: tls-ebpf-uprobe-and-pii-redaction
description: Enable eBPF TLS inspection strictly in non-prod or redacted sessions with Kubeshark redaction rules.
---
# eBPF TLS Inspection Boundaries & Sensitive Header Redaction

## Operational Guidance
- Enable Kubeshark redaction filters (tap.redact.enabled=true) to mask Authorization headers, cookies, JWTs, and PII fields automatically whenever capturing live staging or troubleshooting traffic.
- Keep eBPF TLS uprobe inspection tightly gated behind short-lived incident tickets and dedicated RBAC because inspecting plaintext TLS payloads grants access to service-to-service credentials.
