# CNCF Cilium eBPF CNI, kube-proxy Replacement, Hubble Observability & L7 NetworkPolicy Pack

Original Apache-2.0 engineering runbook covering Cilium kube-proxy-free eBPF datapath, CiliumNetworkPolicy DNS/L7 egress controls, Hubble flow triage, and safe upgrades.

## Included Skills
- `kube-proxy-replacement-and-bpf-maps` - kube-proxy Replacement & BPF Conntrack Map Sizing
- `cilium-network-policy-dns-egress` - Default-Deny CiliumNetworkPolicy & toFQDNs Egress Rules
- `hubble-flow-metrics-and-wireguard-mesh` - Hubble Prometheus Flows & Transparent Node WireGuard

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 54f40e17e1d50c4919e5f63a89deed3d9383993b687f1b76f8bd000cda8da05f`)
- Verified `stateRoot`: `sha256-80431c292917109a61db34562a42560d22679589618506f18a2531f7dcf8127c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-cilium-hubble-network-policy-ops-pack/build.mjs
node examples/kubernetes-cilium-hubble-network-policy-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
