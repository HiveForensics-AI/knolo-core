---
name: tls-agent-registration-and-least-privilege-plugins
description: Register Checkmk Linux/Windows agents over TLS with cmk-agent-ctl and run custom local checks safely.
---
# Mandatory Agent TLS Registration & Safe Plugin Hygiene

## Operational Guidance
- Register every host via cmk-agent-ctl register so agent port 6556 traffic is mutually TLS-authenticated rather than exposing plaintext system inventory to any scanner on the subnet.
- Place heavy local or MRPE plugins inside asynchronous cache subdirectories (e.g., /usr/lib/check_mk_agent/local/300/) so slow database probes never cause the main 60-second agent fetch to time out.
