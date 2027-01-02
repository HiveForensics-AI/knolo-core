# Falcosidekick Alert Routing, Enrichment & Response Safety

## Operational Rules
- Route Falco JSON outputs through `falcosidekick` with explicit `minimumpriority` thresholds per sink (for example `WARNING+` to SIEM/Loki archive, `CRITICAL` to PagerDuty/Slack security channel) to eliminate alert fatigue.
- Enable Kubernetes metadata enrichment (`k8s.ns.name`, `k8s.pod.name`, `container.image.repository`, `proc.cmdline`) on every alert so responders can triage without manual pod lookups.
- Treat automated kill/quarantine response playbooks (such as Falco Talon) as opt-in per namespace with dry-run validation first so a noisy rule cannot terminate critical payment or ingress pods.
- Secure the Falco-to-Falcosidekick HTTP endpoint with mTLS or network policies restricting ingress strictly to Falco DaemonSet pods.

## Verification Checklist
- Verify high-priority alerts arrive in SIEM and incident channels with full Kubernetes pod and image context.
- Confirm NetworkPolicies restrict Falcosidekick webhook ingestion to the Falco namespace only.\n