# Time Synchronization and Retention Rules (Req 10.5 & 10.6)

Uncorrelated timestamps across firewalls, API gateways, and databases make incident timelines unverifiable and fail Requirement 10.6.

## Clock synchronization (Req 10.6)

- Synchronize ALL critical systems inside the CDE via `chrony`/NTP/PTP strictly against internal designated time servers (or authenticated NTS / symmetric-key NTP sources) using UTC across all log formats.
- Restrict outbound UDP/123 so ordinary CDE workloads sync ONLY with approved internal time servers, protect NTP configs against unauthorized modification, and alert if host clock drift exceeds threshold (for example > 1 second).

## Retention tiers (Req 10.5.1)

- Retain ALL audit log history for at least **12 months**, with at least the most recent **3 months** immediately available online for rapid query and forensic analysis.
- Test restoring archived logs older than 3 months periodically and keep automated lifecycle policies audited so an accidental S3 bucket lifecycle rule never prematurely expires logs before 365 days. This pack is an engineering checklist, not formal PCI QSA compliance certification.
