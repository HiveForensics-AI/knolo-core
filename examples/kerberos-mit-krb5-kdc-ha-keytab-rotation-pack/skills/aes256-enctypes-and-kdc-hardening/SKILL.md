---
name: aes256-enctypes-and-kdc-hardening
description: Remove legacy DES/RC4/3DES enctypes and defeat AS-REP roasting across the Kerberos realm.
---
# Modern AES-256 Enctypes & Pre-Authentication Enforcement

## Operational Guidance
- Configure supported_enctypes = aes256-cts-hmac-sha384-192:normal aes256-cts-hmac-sha1-96:normal aes128-cts-hmac-sha256-128:normal in kdc.conf and enforce +requires_preauth on all user principals.
- Disable allow_weak_crypto in krb5.conf across every KDC and client host and enforce NTP/Chrony sync well inside the 5-minute clock-skew window.
