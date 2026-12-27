---
name: ecs-fargate-spot-ephemeral-and-exec
description: Save compute costs safely with mixed On-Demand + Fargate Spot capacity providers, explicit ephemeral storage sizes, and KMS-logged ECS Exec.
---
# Cost Mix, Storage & Debugging Hygiene

## Operations
- For fault-tolerant stateless web services, combine `FARGATE` (`base: 2, weight: 1`) with `FARGATE_SPOT` (`weight: 3`) in Capacity Provider Strategies so a Spot reclamation wave never drops service below baseline capacity.
- Right-size `ephemeralStorage` (default 20 GiB) and route container logs via `awslogs` with explicit CloudWatch Log Group retention (e.g. 14–30 days) or FireLens to prevent unbounded log costs.
- Enable `ECS Exec` only with CloudTrail + S3/CloudWatch session logging encrypted by KMS, replacing SSH bastions.
