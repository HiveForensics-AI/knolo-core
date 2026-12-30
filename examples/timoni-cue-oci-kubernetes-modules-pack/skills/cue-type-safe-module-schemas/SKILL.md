---
name: cue-type-safe-module-schemas
description: Enforce compile-time CUE constraints on Timoni module values and Kubernetes manifests before apply.
---
# CUE Type-Safe Module Schemas & Zero-Drift Validation

## Operational Guidance
- Author Timoni module schemas in CUE with strict field bounds (non-empty strings, valid CPU/memory regexes, closed structs) so invalid operator overrides fail at timoni build/vet before touching the Kubernetes API.
- Use Timoni immutable ConfigMap/Secret digest hashing built into CUE templates so configuration edits trigger clean rolling Deployment restarts automatically.
