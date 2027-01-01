---
name: tls-crypt-v2-and-crl-revocation-hygiene
description: Eliminate shared static control-channel keys and enforce timely certificate revocation checks.
---
# Per-Client tls-crypt-v2 Keys & CRL Revocation

## Operational Guidance
- Issue unique tls-crypt-v2 client keys with embedded metadata so compromised endpoints can be rejected at the initial UDP packet before TLS state allocation.
- Keep the Easy-RSA CA private key offline, publish updated crl.pem with readable permissions for the unprivileged openvpn user, and alert before CRL nextUpdate expiry.
