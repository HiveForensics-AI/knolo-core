---
name: pike-htable-and-sip-tls-hardening
description: Block SIPVicious scanners and encrypt signaling and media end-to-end.
---
# Pike Flood Defense, IP Banning & Mandatory SIP TLS

## Operational Guidance
- Combine pike IP rate detection with an expiring htable ipban cache to drop SIP scanner floods before heavy authentication or database queries run.
- Enforce TLS 1.2+/1.3 in tls.cfg with verify_certificate on carrier trunks and pair Kamailio with RTPEngine for SDES/DTLS-SRTP media encryption.
