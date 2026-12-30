---
name: automated-response-guardrails
description: Gate Falcosidekick automated pod-kill/quarantine webhooks behind dry-run testing and kube-system exclusions.
---
# Safe Automated Response & Namespace Quarantine Guardrails

## Operational Guidance
- Before wiring Falcosidekick to automated Kubernetes response engines (Argo Events, Talon, webhook pod-label quarantine), validate zero false positives over 14 days and hardcode exclusions for kube-system and ingress controllers.
- Prefer non-destructive forensic quarantine (applying a deny-all NetworkPolicy label and capturing memory/process snapshots) over immediate pod deletion so incident responders preserve attacker evidence.
