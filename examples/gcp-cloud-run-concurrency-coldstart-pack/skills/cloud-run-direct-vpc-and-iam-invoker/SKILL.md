---
name: cloud-run-direct-vpc-and-iam-invoker
description: Cut latency and cost on Cloud Run private networking using Direct VPC Egress, dedicated service accounts, and IAM-authenticated service-to-service calls.
---
# Networking & Zero-Trust IAM

## Security & Networking
- Prefer **Direct VPC Egress** (`--network` / `--subnet`) over legacy Serverless VPC Access Connectors for lower latency, higher throughput, and zero idle connector VM cost.
- Assign every Cloud Run service its own least-privilege Google Service Account (never the default Compute Engine Editor SA) and authenticate internal service-to-service traffic with `--no-allow-unauthenticated` + OIDC ID tokens (`roles/run.invoker`).
- Mount Secret Manager secrets as pinned version numbers (or explicitly tested aliases) rather than unreviewed `:latest` mutations on critical services.
