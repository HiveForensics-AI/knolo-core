# eBPF Hubble L3/L4/L7 Flow Auditing, Socket Tracing & Overhead Budgets Knowledge Pack

Original Apache-2.0 engineering runbook covering Hubble ring-buffer sizing, DNS/HTTP L7 flow export cardinality, dropped-packet diagnosis, and eBPF map memory pressure.

## Included Skills
- `hubble-ring-buffer-and-flow-export` - Hubble Ring-Buffer Sizing, Flow Filtering & Drop Diagnostics
- `ebpf-map-pressure-and-ct-table` - eBPF Conntrack Map Sizing, Identity Churn & Memory Ceilings
- `l7-proxy-overhead-and-dns-auditing` - Selective L7 Envoy Interception & DNS Policy Visibility

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 18131109bae11db262283a96735e901cc840ba8ad577a19a2eab9a0bb84d6421`)
- Verified `stateRoot`: `sha256-4a42d2b90057206a9ebb6a6bcfe4fb6a8da88b54b4065f09607151fedfb968be`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-ebpf-cilium-hubble-observability-pack/build.mjs
node examples/linux-ebpf-cilium-hubble-observability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
