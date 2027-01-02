---
name: ebpf-xdp-attach-rollback
description: Safe atomic XDP program replacement via bpf_link, bpffs pinning, and fail-open watchdog guards.
---

# eBPF BPF Links, XDP Failsafe Rollback & Map Pinning

## Safe Production Rollouts
- Attach XDP/TC programs via bpf_link (not legacy netlink/clsact raw attachments) so kernel auto-detaches stale links on crash unless explicitly pinned in /sys/fs/bpf.
- Never default-drop unknown/malformed management traffic (SSH, BGP, kubelet health) in XDP without a verified canary interface and an automatic rollback watchdog.
