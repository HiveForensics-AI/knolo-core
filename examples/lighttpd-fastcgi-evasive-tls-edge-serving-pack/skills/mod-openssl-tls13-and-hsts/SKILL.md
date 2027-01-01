---
name: mod-openssl-tls13-and-hsts
description: Harden lighttpd HTTPS listeners with modern TLS suites and automated certificate reloads.
---
# mod_openssl TLS 1.3, OCSP Stapling & Security Headers

## Operational Guidance
- Configure mod_openssl with MinProtocol TLSv1.2, strong AEAD ciphers, ssl.stapling-file, and graceful SIGUSR1 reloads after ACME certificate renewal.
- Use mod_setenv setenv.add-response-header to enforce Strict-Transport-Security, X-Content-Type-Options: nosniff, and Referrer-Policy across static routes.
