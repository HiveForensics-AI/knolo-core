# Mandatory Audit Events and Record Fields (Req 10.2)

PCI DSS v4.0 Requirement 10.2 specifies both WHICH security-relevant events inside the Cardholder Data Environment (CDE) must emit audit logs and WHICH six structured fields every audit log entry must capture.

## Required event categories (10.2.1)

- All individual user access to Cardholder Data (CHD) / Sensitive Authentication Data (SAD) systems.
- All actions taken by any individual with root or administrative privileges (`sudo`, IAM privilege changes, DB DDL/grants, firewall edits).
- All access to audit logs themselves (reads, exports, deletions, permission changes).
- All invalid logical access attempts (failed logins, expired/revoked tokens, RBAC denials).
- All uses of and changes to identification and authentication mechanisms (account creation, elevation, MFA enrollment/reset, key rotation).
- Initialization, stopping, or pausing of audit logs, plus creation and deletion of system-level objects.

## Required six fields per audit record (10.2.2)

1. User identification (individual non-shared actor ID or service principal).
2. Type of event.
3. Date and time (ISO-8601 UTC with sub-second precision).
4. Success or failure indication.
5. Origination of event (source IP, host, session/request ID).
6. Identity or name of affected data, system component, resource, or service.
- **CRITICAL**: NEVER log Primary Account Numbers (PAN), CVV/CVC, PIN blocks, track data, passwords, or raw bearer tokens inside audit logs!
