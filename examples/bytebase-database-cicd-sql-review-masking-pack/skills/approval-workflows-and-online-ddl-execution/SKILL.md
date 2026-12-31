---
name: approval-workflows-and-online-ddl-execution
description: Require DBA/lead approvals on high-risk prod issues and execute large MySQL/Postgres DDL safely.
---
# Risk-Based Approval Flows & Safe Online DDL Rollouts

## Operational Guidance
- Define custom Risk Rules in Bytebase routing DROP/TRUNCATE or multi-million-row ALTER statements through mandatory dual-approval chains and scheduled maintenance windows.
- Enable gh-ost integration for large MySQL table alterations and configure automated pre-change schema snapshots plus prior-backup checks.
