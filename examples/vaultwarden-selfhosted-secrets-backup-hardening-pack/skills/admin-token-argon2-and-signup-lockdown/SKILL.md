---
name: admin-token-argon2-and-signup-lockdown
description: Disable public Vaultwarden registrations, hash ADMIN_TOKEN with Argon2id, and restrict /admin to VPN.
---
# Signup Lockdown, Argon2id Admin Token & /admin Isolation

## Operational Guidance
- Set SIGNUPS_ALLOWED=false and INVITATIONS_ALLOWED=true after initial onboarding, and replace any plaintext ADMIN_TOKEN with a PHC Argon2id hash generated via vaultwarden hash.
- Block public internet access to /admin at the reverse proxy (allowlist WireGuard/Tailscale CIDR only) and enforce organization-wide 2FA (WebAuthn/TOTP) policies.
