---
name: ephemeral-storage-caps-and-teardown
description: Bound Kubeshark PCAP ring-buffer disk sizes and tear down temporary tap sessions cleanly after triage.
---
# Bounded Capture Ring Buffers & Clean Post-Incident Teardown

## Operational Guidance
- Set strict tap.storageLimit (for example 200Mi-500Mi per node) and pod CPU/memory limits in Kubeshark Helm values so high-throughput services rotate old capture slices instead of filling node ephemeral storage.
- Deploy Kubeshark on demand for active incident debugging and run kubeshark clean (or uninstall the temporary Helm release) immediately after exporting redacted diagnostic artifacts.
