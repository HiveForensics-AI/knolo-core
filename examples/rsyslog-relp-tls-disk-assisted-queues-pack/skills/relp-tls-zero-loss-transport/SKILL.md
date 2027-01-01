---
name: relp-tls-zero-loss-transport
description: Replace lossy UDP/TCP syslog with application-level acknowledged RELP over mutual TLS.
---
# RELP over TLS Reliable Log Transport

## Operational Guidance
- Use omrelp/imrelp with tls=on, tls.authMode=name, and tls.permittedPeer so network drops never silently lose buffered TCP kernel packets.
- Validate every RainerScript edit with rsyslogd -N1 before restarting rsyslog to avoid dropping local logging.
