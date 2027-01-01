---
name: des-key-csp-and-installer-lockdown
description: Eliminate webmail XSS/CSRF vectors and protect Roundcube session secrets.
---
# Session Encryption, Strict CSP & Installer Removal

## Operational Guidance
- Delete the installer/ directory immediately after setup, generate a unique 24-byte random des_key, and enforce session_lifetime, ip_check, and use_https = true.
- Serve Roundcube behind Nginx/Apache with strict Content-Security-Policy, X-Frame-Options: SAMEORIGIN, and HttpOnly/SameSite=Strict session cookies.
