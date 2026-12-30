---
name: low-node-utilization-and-hysteresis
description: Configure LowNodeUtilization thresholds and targetThresholds with enough hysteresis to stop pod ping-pong.
---
# LowNodeUtilization Hysteresis & Anti-Thrashing Thresholds

## Operational Guidance
- Maintain at least a 20-30 percentage-point gap between thresholds (underutilized nodes, e.g. CPU/mem 25%) and targetThresholds (overutilized nodes, e.g. 60%) so Descheduler rebalances skewed nodes without endlessly bouncing pods.
- Pair LowNodeUtilization with RemoveDuplicates and RemovePodsViolatingTopologySpreadConstraint so newly scaled nodes absorb replicas evenly across zones and hosts after cluster autoscaling.
