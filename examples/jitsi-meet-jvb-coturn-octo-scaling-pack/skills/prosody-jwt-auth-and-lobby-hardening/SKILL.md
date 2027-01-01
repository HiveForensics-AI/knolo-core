---
name: prosody-jwt-auth-and-lobby-hardening
description: Prevent unauthorized strangers from hosting free meetings on your self-hosted Jitsi cluster.
---
# Prosody Token/JWT Auth & Room Creation Lockdown

## Operational Guidance
- Enable Prosody token (JWT) or internal_hashed authentication (ENABLE_AUTH=1) with ENABLE_GUESTS=1 so only authenticated hosts can create rooms while invited guests join via link.
- Set strong random JICOFO_AUTH_PASSWORD, JVB_AUTH_PASSWORD, and JIBRI secrets and keep Prosody XMPP ports firewalled to internal cluster hosts.
