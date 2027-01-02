---
name: stepfunctions-task-tokens-and-map-concurrency
description: Prevent hung callbacks and downstream throttling in Step Functions using HeartbeatSeconds, bounded Map MaxConcurrency, and direct AWS SDK states.
---
# Callbacks, Fanout Bounds & Direct Integrations

## Scale & Cost Hygiene
- Always set `TimeoutSeconds` and `HeartbeatSeconds` on `.waitForTaskToken` callback states so crashed external workers fail predictably instead of leaving executions stuck for a year.
- Bound `MaxConcurrency` on Inline and Distributed `Map` states so fanout over 100k S3 items never overwhelms downstream DynamoDB, RDS, or partner APIs.
- Prefer native AWS SDK integrations (`arn:aws:states:::dynamodb:putItem`, `sqs:sendMessage`) over trivial glue Lambdas to cut latency, cold starts, and IAM boilerplate.
