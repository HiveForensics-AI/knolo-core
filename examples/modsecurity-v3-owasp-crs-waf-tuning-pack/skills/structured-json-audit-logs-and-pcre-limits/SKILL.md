---
name: structured-json-audit-logs-and-pcre-limits
description: Emit Concurrent/RelevantOnly JSON audit logs with sensitive header redaction and PCRE match limits.
---
# JSON Audit Logging, PII Redaction & PCRE ReDoS Limits

## Operational Guidance
- Configure SecAuditLogFormat JSON with SecAuditEngine RelevantOnly and SecAuditLogParts ABIJDEFHZ (sanitizing Authorization and Cookie headers via ctl:auditLogParts or SanitizeMatched) to keep SIEM ingestion fast and compliant.
- Set SecPcreMatchLimit and SecPcreMatchLimitRecursion defensively to prevent catastrophic regex backtracking on crafted payloads.
