---
name: ebpf-verifier-bounds-loops
description: Writing verifier-clean XDP/TC packet parsers with explicit data_end VerifierBoundsCheck and bpf_loop iteration.
---

# eBPF VerifierBoundsCheck, Packet Pointers & Bounded Loops

## Packet Pointer & Stack Discipline
- Perform explicit VerifierBoundsCheck (`if ((void *)(hdr + 1) > data_end) return XDP_PASS;`) before every dereference of Ethernet, IP, or L4 headers, and re-verify pointers after any helper call that can linearize or resize the packet (such as bpf_xdp_adjust_head).
- Respect the 512-byte eBPF stack limit: move large scratch structs into BPF_MAP_TYPE_PERCPU_ARRAY maps rather than stack locals.
- Use bpf_loop() or statically bounded loops with clear scalar clamping so the verifier never hits the 1M instruction complexity cap.
