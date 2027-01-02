---
name: kinesis-iterator-age-and-retention
description: Prevent irreversible data expiration on Kinesis streams by extending retention beyond 24h and alerting early on GetRecords.IteratorAgeMilliseconds.
---
# Lag Monitoring & Data Retention Safety

## Operations
- Raise production stream `RetentionPeriodHours` from the default `24h` to `72h–168h` (3–7 days) so a weekend consumer outage or buggy deploy never expires unread events permanently.
- Page immediately on rising `GetRecords.IteratorAgeMilliseconds` (e.g. warning at `5 min`, critical at `30 min`—far before retention expiry) and on `WriteProvisionedThroughputExceeded`.
- In KCL (Kinesis Client Library) workers, checkpoint DynamoDB lease tables only **after** batch processing commits durably to downstream storage.
