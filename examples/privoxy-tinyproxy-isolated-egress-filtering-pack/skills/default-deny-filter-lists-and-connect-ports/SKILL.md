---
name: default-deny-filter-lists-and-connect-ports
description: Configure Tinyproxy FilterDefaultDeny Yes and ConnectPort 443 for strict sandboxed container egress.
---
# Default-Deny Sandbox Egress Filters & Port Restrictions

## Operational Guidance
- Set FilterDefaultDeny Yes with FilterExtended On and anchored regex domain allowlists in tinyproxy.conf, restricting ConnectPort strictly to 443 so AI agent or CI sandboxes can reach only approved APIs.
- Restrict Listen and Allow directives exclusively to the sandbox bridge subnet or 127.0.0.1 so the proxy is never reachable from external interfaces.
