---
name: imap-tls-sasl-and-quota-enforcement
description: Expose only encrypted IMAPS/STARTTLS and reject over-quota deliveries cleanly at LMTP/SMTP.
---
# IMAPS TLS Hardening, Auth Socket & Quota Enforcement

## Operational Guidance
- Set ssl = required, disable SSLv3/TLS1.0/TLS1.1, and expose a dedicated auth-userdb/postfix-sasl socket with strict 0660 permissions.
- Enable quota_status_overquota with SMTP 552 5.2.2 via the quota-status policy daemon so Postfix rejects over-quota mail at RCPT TO instead of generating backscatter.
