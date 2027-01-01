---
name: mandatory-ftps-tls-and-session-reuse
description: Eliminate plaintext FTP credentials and encrypt both control and data connections.
---
# Mandatory Explicit FTPS & TLS Data Channel Security

## Operational Guidance
- Set ssl_enable=YES, force_local_logins_ssl=YES, force_local_data_ssl=YES, allow_anon_ssl=NO, and disable SSLv2/SSLv3/TLSv1/TLSv1.1 in vsftpd.conf.
- Enable require_ssl_reuse=YES where clients support TLS session resumption to bind data-channel sockets to the authenticated control session.
