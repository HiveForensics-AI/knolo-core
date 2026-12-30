---
name: detection-only-and-paranoia-level-calibration
description: Roll out OWASP Coraza CRS in DetectionOnly mode at Paranoia Level 1 before flipping SecRuleEngine On.
---
# Audit-First DetectionOnly Rollouts & CRS Paranoia Calibration

## Operational Guidance
- Start every new OWASP Coraza deployment with SecRuleEngine DetectionOnly and OWASP Core Rule Set Paranoia Level 1 across a full production traffic cycle before switching to SecRuleEngine On.
- Inspect anomaly score distributions (tx.inbound_anomaly_score_threshold) in Coraza JSON audit logs so legitimate rich-text, GraphQL, or webhook payloads are tuned before blocking real users.
