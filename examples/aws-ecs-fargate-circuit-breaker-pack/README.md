# AWS ECS Fargate Deployment Circuit Breakers, ALB Deregistration & Task Roles Knowledge Pack

Container operations for AWS ECS Fargate automatic rollback circuit breakers, graceful ALB draining, ephemeral storage sizing, and least-privilege task IAM roles.

## Included Skills
- `ecs-fargate-circuit-breaker-and-drain` - Deployment Circuit Breaker Rollback, ALB Deregistration Delay & stopTimeout
- `ecs-fargate-iam-task-vs-execution-roles` - Separating taskRoleArn vs executionRoleArn, Secrets Injection & Read-Only RootFS
- `ecs-fargate-spot-ephemeral-and-exec` - Fargate Spot Capacity Provider Mix, Ephemeral Storage Bounds & Audited ECS Exec

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0ccf9ecf3bfa79c0f8c86ec5d800db4f28c4f437ce67ea4410b75930ce5c0748`)
- Verified `stateRoot`: `sha256-75a1295f2abb04ad3150d19ec4eb8934b782ee8ab4dd86f21d1f241dde221067`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-ecs-fargate-circuit-breaker-pack/build.mjs
node examples/aws-ecs-fargate-circuit-breaker-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
