---
name: authorizer-policy-order-and-limits
description: Configure Biscuit Authorizer deny-before-allow policies, time facts, and Datalog execution budgets.
---
# Authorizer Policy Ordering & Datalog Execution Budgets

## Operational Guidance
- Inject trusted server-side context facts (current time, authenticated HTTP route, target tenant) strictly in the Authorizer rather than trusting untrusted token facts, and place explicit deny policies before allow policies.
- Enforce default or tighter Authorizer RunLimits (max_facts, max_iterations, max_time) on every API gateway so crafted complex Datalog tokens cannot trigger CPU denial-of-service.
