---
name: hiera-eyaml-and-ca-certificate-hygiene
description: Encrypt credentials inside Git-tracked Hiera YAML and monitor Puppet CA certificate lifetimes.
---
# Hiera-eyaml Secret Encryption & Puppet CA Hygiene

## Operational Guidance
- Encrypt passwords and API keys with eyaml PKCS7/GPG keys stored with 0600 puppet:puppet permissions exclusively on Puppet Server hosts.
- Audit puppetserver ca list --all and schedule automated alerts well before the Puppet CA or compiler certificates approach expiry.
