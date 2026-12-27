---
name: ecs-fargate-circuit-breaker-and-drain
description: Achieve zero-502 ECS Fargate deploys with deploymentCircuitBreaker rollback=true, aligned ALB deregistration_delay, and SIGTERM handlers.
---
# ECS Fargate Zero-Downtime Deploys & Circuit Breakers

## Deployment Safety
- Always enable `deploymentCircuitBreaker: { enable: true, rollback: true }` on production `fargate` services so broken container images or failing health checks automatically revert to the last healthy Task Definition revision.
- Align three shutdown timers: ALB Target Group `deregistration_delay` (e.g. `30s`), ECS `stopTimeout` (e.g. `60s`, >= deregistration delay + max request duration), and app `SIGTERM` handler so in-flight HTTP requests complete with zero 502s.
- Set `healthCheckGracePeriodSeconds` conservatively above real container cold-start warmup time so ALB does not kill slowly booting JVM/Python tasks prematurely.
