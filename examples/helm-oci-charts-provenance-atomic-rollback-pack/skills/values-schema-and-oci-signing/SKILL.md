---
name: values-schema-and-oci-signing
description: Catch misconfigured production values before template rendering.
---
# Strict values.schema.json Guards & Signed OCI Chart Releases

## Operational Guidance
- Ship a strict values.schema.json alongside every internal Helm chart and lint with helm lint --strict plus helm template piped into kubeconform in CI.
- Push versioned charts to an OCI registry signed via Cosign or Helm provenance (.prov) and pin exact chart versions in deployment pipelines.
