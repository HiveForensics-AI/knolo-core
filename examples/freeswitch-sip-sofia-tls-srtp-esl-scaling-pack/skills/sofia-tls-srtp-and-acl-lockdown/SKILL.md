---
name: sofia-tls-srtp-and-acl-lockdown
description: Prevent toll fraud on public FreeSWITCH servers by locking down SIP contexts and encrypting media.
---
# Sofia SIP Profiles, Mandatory TLS/SRTP & Strict ACLs

## Operational Guidance
- Separate internal and external Sofia profiles, remove default demo users (1000-1019) and default password 1234 immediately, and restrict acl.conf.xml CIDR entries strictly to known trunks/proxies.
- Enforce TLS on SIP signaling (tls-only=true where supported) and rtp_secure_media=mandatory to prevent plaintext RTP eavesdropping.
