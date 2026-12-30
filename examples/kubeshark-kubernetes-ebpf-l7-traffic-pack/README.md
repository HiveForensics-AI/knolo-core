# Kubeshark Kubernetes eBPF API Traffic Inspection, Scoped Filtering & Privacy Redaction Knowledge Pack

Original Apache-2.0 engineering runbook covering Kubeshark targeted namespace sniffing, KFL L7 protocol queries (HTTP/gRPC/Kafka/Redis), and production PII/RBAC guardrails.

## Included Skills
- `scoped-namespace-capture-and-kfl-queries` - Targeted Pod Sniffing & Precision KFL Protocol Queries
- `tls-ebpf-uprobe-and-pii-redaction` - eBPF TLS Inspection Boundaries & Sensitive Header Redaction
- `ephemeral-storage-caps-and-teardown` - Bounded Capture Ring Buffers & Clean Post-Incident Teardown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5f65b258a91169ecfa53321e0f598d050649ad398d0b3d30ac77b54845612854`)
- Verified `stateRoot`: `sha256-90a416db12f176f7e1fc79abebe43daeb76552dbbddecd9a587fa79b4878d763`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubeshark-kubernetes-ebpf-l7-traffic-pack/build.mjs
node examples/kubeshark-kubernetes-ebpf-l7-traffic-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
