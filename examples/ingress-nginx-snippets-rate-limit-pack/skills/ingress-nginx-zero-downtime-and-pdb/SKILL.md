---
name: ingress-nginx-zero-downtime-and-pdb
description: Ensure zero dropped connections during Ingress-NGINX upgrades and autoscaling using PodDisruptionBudgets, preStop /wait-shutdown, and graceful worker shutdown.
---
# Zero-Downtime Controller Operations

## High Availability
- Deploy >=2 controller replicas across distinct AZs with a `PodDisruptionBudget` (`minAvailable: 1`), `terminationGracePeriodSeconds: 120`, and `lifecycle.preStop` running `/wait-shutdown` so active keep-alive and WebSocket connections drain cleanly during node upgrades.
- Keep `worker-shutdown-timeout: "60s"` set so old NGINX worker processes finish in-flight requests cleanly after config reloads.
- Monitor `nginx_ingress_controller_config_last_reload_successful == 1` and alert immediately if a bad Ingress blocks config reloads.
