---
name: server-gpg-key-custody-and-healthcheck
description: Persist Passbolt server OpenPGP keys securely across container recreations and verify bin/cake passbolt healthcheck.
---
# Server OpenPGP Key Persistence & Healthcheck Verification

## Operational Guidance
- Mount /etc/passbolt/gpg and /etc/passbolt/jwt on persistent backed-up volumes with strict 0600 permissions so container upgrades never regenerate the server GPG fingerprint and break browser extension trust.
- Run su -s /bin/bash -c '/usr/share/php/passbolt/bin/cake passbolt healthcheck' www-data after every deployment to confirm SSL, JWT, GPG key expiration, and database charset readiness.
