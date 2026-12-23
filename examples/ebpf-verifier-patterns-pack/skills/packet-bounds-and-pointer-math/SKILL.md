# Packet Bounds Checks and Pointer Arithmetic

The Linux eBPF verifier tracks min/max bounds and type provenance on every register (`PTR_TO_PACKET`, `PTR_TO_PACKET_END`, `SCALAR_VALUE`). One misordered arithmetic step causes `invalid access to packet` rejections.

## Canonical XDP / TC header bounds pattern

- Cast `ctx->data` and `ctx->data_end` once to `void *` / `unsigned char *`, compute the next cursor `void *next = ptr + sizeof(struct ethhdr)`, and check `if (next > data_end) return XDP_PASS;` BEFORE dereferencing any field of `ptr`.
- Avoid `data_end - ptr < sizeof(...)` subtraction checks: unsigned wraparound and compiler re-association frequently erase the verifier's range proof.
- Re-fetch `ctx->data` and `ctx->data_end` after calling any packet-mutating helper (`bpf_xdp_adjust_head`, `bpf_skb_pull_data`, `bpf_skb_store_bytes`) because those helpers invalidate all previously verified packet pointers.

## Keeping scalar ranges tight for variable offsets

- When advancing a packet cursor by a dynamic header length (such as IPv4 `ihl * 4` or TCP `doff * 4`), clamp the scalar explicitly (`if (hdr_len < 20 || hdr_len > 60) return XDP_PASS;`) and use an unsigned type (`__u32`/`__u64`) before adding to `ptr`.
- Watch for Clang hoisting comparisons or spilling bounded registers onto the stack across branches; `__u64` masking (`offset &= 0x3f`) or `barrier_var(offset)` prevents LLVM from widening a verified range during optimization.
