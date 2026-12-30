---
name: ytt-structural-templating-and-schemas
description: Replace brittle text-based YAML templates with Carvel ytt structural overlays and typed data-value schemas.
---
# Carvel ytt Structural Overlays & Typed Data-Value Schemas

## Operational Guidance
- Define a strict #@data/values-schema YAML file for every Carvel ytt package so typos, missing required keys, or wrong value types fail deterministically at template render time before hitting Kubernetes.
- Use ytt overlays (#@overlay/match) to patch third-party upstream manifests cleanly without forking raw vendor YAML files.
