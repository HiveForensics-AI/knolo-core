---
name: dataflow-streaming-engine-and-drains
description: Upgrade Cloud Dataflow streaming pipelines safely without losing in-flight state using stable step names, --update compatibility checks, and Streaming Engine.
---
# Dataflow Operations & Safe Pipeline Updates

## Deployment Hygiene
- Enable **Dataflow Streaming Engine** (and Dataflow Shuffle for batch) so shuffle and window state run outside worker VMs, allowing smooth autoscaling and smaller worker disks.
- Give every transform a stable explicit name (`'ParseEvents' >> beam.ParDo(...)`) and preserve coder schemas so in-place `--update` deployments map existing window state cleanly without requiring a destructive `--cancel`.
- Use `--drain` (not `--cancel`) when retiring a pipeline so in-flight windows advance watermarks to infinity and flush final results to sinks.
