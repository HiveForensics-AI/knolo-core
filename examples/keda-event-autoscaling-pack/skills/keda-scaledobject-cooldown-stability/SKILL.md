# KEDA ScaledObject Cooldowns, Fallback & Thrash Prevention

## Operational Rules
- Never attach both a standalone Kubernetes HPA and a KEDA `ScaledObject` to the same Deployment; KEDA manages the underlying HPA automatically and duplicate HPAs cause erratic replica oscillation.
- Configure `cooldownPeriod`, `pollingInterval`, and `advanced.horizontalPodAutoscalerConfig.behavior.scaleDown.stabilizationWindowSeconds` conservatively so bursty queue traffic does not thrash pods up and down every minute.
- Always configure a `fallback` replica count and `failureThreshold` on external metric scalers (Prometheus, Kafka, SQS) so a brief metrics backend outage holds safe capacity instead of dropping to zero.
- Use `ScaledJob` rather than `ScaledObject` for long-running (>5 minute) single-item batch jobs so scale-down never SIGTERMs in-flight work.

## Verification Checklist
- Confirm `kubectl get scaledobject` reports `READY=True` and `ACTIVE=True` with zero HPA ownership conflicts.
- Verify fallback behavior triggers cleanly when simulating an unreachable metrics endpoint in staging.\n