# KEDA Scale-to-Zero Activation & Graceful Consumer Shutdown

## Operational Rules
- Set `activationThreshold` on queue scalers when you want idle services to wake from 0 to 1 only after meaningful work accumulates, preventing noisy 0-to-1 wakeups on health-probe messages.
- Pair `minReplicaCount: 0` with `terminationGracePeriodSeconds` larger than the maximum single-message processing time plus `preStop` drain hooks so scaled-down workers finish committing offsets cleanly.
- Configure `idleReplicaCount: 0` with `minReplicaCount: 1` for services that need zero pods when idle but at least one warm pod once active.
- Monitor cold-start latency from queue enqueue to first processed message so image pull times and startup probes stay within SLA budgets.

## Verification Checklist
- Verify workers complete in-flight messages and commit queue offsets cleanly during a controlled scale-down to 0.
- Confirm cold-start activation time stays within SLA targets under load tests.\n