---
name: mysql8-isolation-and-newsletter-mail-split
description: Separate Ghost login/transactional SMTP from bulk member newsletter delivery.
---
# MySQL 8 Backend & Transactional vs Bulk Mail Split

## Operational Guidance
- Run Ghost in production exclusively on MySQL 8 (never SQLite) with utf8mb4 charset and automated nightly mysqldump + content/ volume snapshots.
- Configure transactional mail (magic links, staff invites) separately from Mailgun bulk newsletter credentials and verify SPF/DKIM/DMARC alignment on the sending subdomain.
