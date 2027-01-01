---
name: opendmarc-verification-and-arc-awareness
description: Evaluate inbound SPF/DKIM alignment cleanly without breaking legitimate mailing lists.
---
# OpenDMARC Policy Enforcement & Alignment Reporting

## Operational Guidance
- Place OpenDKIM ahead of OpenDMARC in Postfix smtpd_milters so OpenDMARC evaluates freshly generated Authentication-Results headers.
- Keep RejectFailures false initially while auditing HistoryFile logs and AuthservID alignment, then move to strict enforcement once internal relays are whitelisted.
