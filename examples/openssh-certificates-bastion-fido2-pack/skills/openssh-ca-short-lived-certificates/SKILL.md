---
name: openssh-ca-short-lived-certificates
description: Replace static authorized_keys sprawl with short-lived OpenSSH CA certificates, verified host certs, and Key Revocation Lists.
---
# OpenSSH CA Short-Lived Certificates

## Certificate Lifecycle
- Issue short-lived `openssh` user certificates (`-V +8h`, scoped `principals` and `critical-option force-command`) signed by an HSM/Vault-backed SSH User CA, configuring servers with `TrustedUserCAKeys` and `AuthorizedPrincipalsFile` so offboarding never requires touching fleet `authorized_keys`.
- Sign every server's host key with an SSH Host CA (`HostCertificate`) and distribute `@cert-authority *.internal <pubkey>` in `known_hosts` to eliminate TOFU MITM warnings.
- Publish a Key Revocation List (`RevokedKeys /etc/ssh/krl`) for emergency certificate revocation.
