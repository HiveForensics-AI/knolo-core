---
name: short-lived-ssh-certificates
description: Replace static SSH authorized_keys with 16-hour OIDC-issued step-ca SSH user certificates and verified host certs.
---
# Short-Lived SSH User & Host Certificates with step-ca

## Operational Guidance
- Configure `sshd_config` with `TrustedUserCAKeys`, `HostCertificate`, and `AuthorizedPrincipalsFile` so engineers authenticate via `step ssh login` (OIDC + MFA) receiving 8–16 hour SSH certificates with zero static `~/.ssh/authorized_keys` sprawl.
- Use systemd timers (`step-ssh-renew.timer`) to renew SSH host certificates at 2/3 lifetime automatically, eliminating TOFU host-key warnings whenever ephemeral cloud instances are replaced.
