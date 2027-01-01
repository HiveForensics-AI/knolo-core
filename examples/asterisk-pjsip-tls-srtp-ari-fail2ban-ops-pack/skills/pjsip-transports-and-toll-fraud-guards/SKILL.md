---
name: pjsip-transports-and-toll-fraud-guards
description: Retire deprecated chan_sip and lock down Asterisk dialplan contexts against unauthorized outbound calls.
---
# chan_pjsip TLS Transports & Toll-Fraud Prevention

## Operational Guidance
- Use chan_pjsip with explicit transport-tls, media_encryption=sdes (or dtls for WebRTC), and disable anonymous endpoints so unauthenticated SIP INVITEs never enter outbound dialplan contexts.
- Enable alwaysauthreject=yes and pair Asterisk security log events with fail2ban/nftables to block SIP scanners automatically.
