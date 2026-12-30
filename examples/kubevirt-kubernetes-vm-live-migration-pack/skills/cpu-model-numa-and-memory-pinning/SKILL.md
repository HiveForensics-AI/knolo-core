---
name: cpu-model-numa-and-memory-pinning
description: Guarantee consistent live-migration CPU features and predictable VM latency via named CPU models and QoS.
---
# Homogeneous CPU Models & Predictable VM QoS Sizing

## Operational Guidance
- Pin an explicit lowest-common-denominator spec.domain.cpu.model across heterogeneous worker pools instead of host-passthrough whenever live migration between mixed CPU generations is required.
- Set matching requests and limits for VM memory (Guaranteed QoS) and configure guest memory overhead carefully so Linux OOM-killer never terminates virt-launcher QEMU processes during host pressure.
