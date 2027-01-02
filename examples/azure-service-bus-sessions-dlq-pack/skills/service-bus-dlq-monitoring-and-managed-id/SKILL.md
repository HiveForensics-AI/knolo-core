---
name: service-bus-dlq-monitoring-and-managed-id
description: Keep Azure Service Bus secure and observable with Entra Managed Identity RBAC, explicit MaxDeliveryCount DLQ alerts, and safe resubmission.
---
# Dead-Letter Hygiene & Entra Managed Identity

## Operations & Security
- Configure `MaxDeliveryCount` (`5–10`), alert on `DeadletteredMessages > 0` across every queue/subscription, and call `DeadLetterMessageAsync(msg, reason, desc)` immediately for deterministic schema/poison-pill failures instead of burning 10 retries.
- Never leave `EnableDeadLetteringOnMessageExpiration = false` if expired messages matter operationally.
- Authenticate workloads via **Microsoft Entra Managed Identity** (`Azure Service Bus Data Sender` / `Data Receiver` RBAC roles) with `DisableLocalAuth = true` instead of shared SAS connection strings.
