---
name: passkey-webauthn-and-admin-separation
description: Enforce Kanidm WebAuthn/Passkey credentials and keep break-glass admin/idm_admin accounts strictly isolated.
---
# Passwordless Passkey Hygiene & Break-Glass Admin Isolation

## Operational Guidance
- Enroll human users in Kanidm with WebAuthn Passkeys or hardware FIDO2 security keys (preferring two registered authenticators per operator) and disable weak password-only fallback on privileged groups.
- Keep built-in admin and idm_admin accounts exclusively for emergency break-glass recovery; grant day-to-day operators delegated group roles instead of sharing superuser credentials.
