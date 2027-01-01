---
name: idtokens-security-and-daemon-roles
description: Replace legacy host-based ALLOW_WRITE rules with scoped HTCondor IDTOKENS.
---
# IDTOKENS Strong Auth & Central Manager Role Separation

## Operational Guidance
- Enforce SEC_DEFAULT_AUTHENTICATION = REQUIRED and SEC_DEFAULT_ENCRYPTION = REQUIRED using condor_token_create scoped IDTOKENS with explicit expiry and limited capabilities.
- Separate Central Manager (collector/negotiator), Access Points (schedd), and Execution Points (startd) across dedicated hosts or HA collector pairs.
