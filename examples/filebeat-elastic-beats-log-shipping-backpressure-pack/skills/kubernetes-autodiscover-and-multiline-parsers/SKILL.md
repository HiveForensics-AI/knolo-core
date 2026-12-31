---
name: kubernetes-autodiscover-and-multiline-parsers
description: Use Filebeat filestream inputs with container parsers and bounded multiline patterns for Java/Python tracebacks.
---
# Filestream Container Parsers & Bounded Multiline Stacktraces

## Operational Guidance
- Use the modern filestream input (replacing deprecated log input) with the container parser and Kubernetes autodiscover hints so CRI-O/containerd JSON/partial-line timestamps reassemble cleanly.
- Bound multiline.max_lines and multiline.timeout defensively when combining stacktraces so malformed runaway log dumps cannot OOM the DaemonSet pod.
