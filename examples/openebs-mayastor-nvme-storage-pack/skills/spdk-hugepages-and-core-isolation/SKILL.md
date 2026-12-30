---
name: spdk-hugepages-and-core-isolation
description: Allocate 2MiB hugepages and dedicated CPU cores for OpenEBS Mayastor SPDK io-engine pods.
---
# Mayastor SPDK Hugepages & Dedicated CPU Core Pinning

## Operational Guidance
- Pre-allocate at least 1024 x 2MiB hugepages (vm.nr_hugepages) and load the nvme_tcp kernel module on every storage and application worker node before installing the OpenEBS Mayastor Helm chart.
- Dedicate explicit CPU cores to io-engine pods rather than overcommitting them alongside noisy batch workloads, because SPDK uses polling reactors that suffer tail-latency spikes when preempted.
