---
name: http3-quic-and-tls-ticket-rotation
description: Deliver ultra-low-latency HTTP/2 and HTTP/3 with forward-secret TLS ticket rotation.
---
# HTTP/3 QUIC Listeners & Session Ticket Key Rotation

## Operational Guidance
- Bind paired TCP/443 and UDP/443 listeners with type: quic and advertise Alt-Svc headers so clients seamlessly upgrade to HTTP/3.
- Configure ssl-session-resumption with memcached or automated periodic ticket-file rotation across edge nodes to preserve forward secrecy.
