---
name: kamcmd-diagnostics-and-sngrep-hygiene
description: Inspect active dialogs, dispatcher states, and shared memory without restarting Kamailio.
---
# kamcmd Live Telemetry & Config Reload Safety

## Operational Guidance
- Validate kamailio.cfg syntax with kamailio -c -f /etc/kamailio/kamailio.cfg before restarting and reload dispatcher/permissions tables live via kamcmd.
- Monitor pkg/shm memory usage (kamcmd core.shmmem) and keep sngrep/HOMER HEP captures sanitized of SIP auth credentials.
