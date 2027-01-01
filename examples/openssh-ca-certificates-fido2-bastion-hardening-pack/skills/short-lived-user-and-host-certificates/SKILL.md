---
name: short-lived-user-and-host-certificates
description: Eliminate static authorized_keys sprawl and TOFU host-key warnings across server fleets.
---
# Short-Lived User/Host CA Certificates & KRL Revocation

## Operational Guidance
- Sign ephemeral user SSH certificates (e.g., 4-8 hour validity) with an offline/Vault User CA verified via TrustedUserCAKeys and sign all server host keys with a Host CA.
- Maintain an automated Key Revocation List (RevokedKeys /etc/ssh/krl) so compromised certificates or hardware tokens can be invalidated immediately.
