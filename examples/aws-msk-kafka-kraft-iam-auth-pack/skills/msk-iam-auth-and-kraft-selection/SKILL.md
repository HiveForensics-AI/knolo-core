---
name: msk-iam-auth-and-kraft-selection
description: Eliminate static Kafka credentials and ZooKeeper overhead on AWS MSK using IAM auth, KRaft clusters, and 3-AZ broker placement.
---
# AWS MSK IAM Authentication & KRaft Architecture

## Cluster Standards
- Deploy new `aws-msk` Provisioned clusters in **KRaft mode** across **3 availability zones** (`replication.factor=3`, `min.insync.replicas=2`, `unclean.leader.election.enable=false`) so broker replacements stay zero-data-loss.
- Authenticate producers and consumers via **AWS IAM Access Control** (`aws-msk-iam-auth` / `SASL_SSL` + `OAUTHBEARER`) with narrow topic/group ARN policies rather than static SASL/SCRAM Secrets Manager passwords.
- Choose MSK **Serverless** only for spiky, low-to-moderate throughput (<200 MB/s) topics where hands-off partition scaling beats Provisioned unit economics.
