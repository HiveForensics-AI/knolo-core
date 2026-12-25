---
name: otel-pii-redaction-semconv
description: Scrubbing secrets/PII with transform/redaction processors and enforcing stable service.name/deployment.environment conventions.
---

# OTel Semantic Conventions, PII Redaction & Resource Attributes

## Telemetry Governance
- Enforce standard resource attributes (service.name, service.version, service.namespace, deployment.environment.name) via k8sattributes and resource processors.
- Strip Authorization headers, cookies, tokens, and email/SSN patterns in the collector redaction/transform processor before spans leave the cluster boundary.
