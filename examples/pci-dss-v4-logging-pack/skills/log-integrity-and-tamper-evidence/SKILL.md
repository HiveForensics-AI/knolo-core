# Protecting Audit Logs from Modification and Tampering (Req 10.3)

Local log files writable by the same service or administrator being audited fail Requirement 10.3 immediately because an attacker can erase their tracks post-compromise.

## Architectural controls for Req 10.3

- Ship audit logs promptly in real time over authenticated TLS/mTLS to a centralized, segregated logging account/cluster where CDE application admins and workload roles have strictly **append/ingest-only** permission (zero `Delete`, `Modify`, or `PutBucketPolicy` access!).
- Store archived audit logs on immutable Write-Once-Read-Many (WORM) storage (for example S3 Object Lock in Compliance/Governance mode with strict legal-hold/retention policies) AND compute periodic cryptographic hash chains or signed manifest digests over log batches so any missing or altered segment is detectable.
- Restrict read access to audit logs strictly to security/audit roles with a documented job need, and emit an audit event whenever audit logs or retention policies are accessed or modified.
