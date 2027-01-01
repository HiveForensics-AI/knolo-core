---
name: mod-sftp-and-tls-required-lockdown
description: Replace cleartext FTP with SSH-2 SFTP or explicit FTPS inside isolated ProFTPD VirtualHosts.
---
# mod_sftp Dedicated VirtualHost & Mandatory TLS

## Operational Guidance
- Run mod_sftp on a dedicated VirtualHost port with SFTPHostKey RSA/Ed25519 keys, SFTPAuthMethods publickey, and SFTPCiphers/SFTPDigests restricted to modern AEAD algorithms.
- When FTPS is required, enforce TLSRequired on, TLSProtocol TLSv1.2 TLSv1.3, and passive port bounds (PassivePorts) matching firewall rules.
