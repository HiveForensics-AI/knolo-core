---
name: oidc-2fa-and-app-ini-hardening
description: Harden Forgejo app.ini disabling open registration, enforcing 2FA/WebAuthn, and proxying behind TLS.
---
# app.ini Hardening, Mandatory 2FA & Built-In Package Hygiene

## Operational Guidance
- Set DISABLE_REGISTRATION=true (backing login with Kanidm/Keycloak OIDC), REQUIRE_SIGNIN_VIEW=true for private orgs, and enforce WebAuthn/TOTP 2FA on all maintainer accounts in app.ini.
- Configure package retention/cleanup policies on Forgejo built-in OCI/npm/PyPI registries so nightly CI snapshot builds do not silently fill object storage buckets.
