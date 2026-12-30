---
name: start-fail-and-exit-code-pings
description: Instrument CronJobs with Healthchecks /start and /<exit_code> pings plus tail error-log payloads.
---
# Start/Exit-Code Instrumentation & Actionable Error Payloads

## Operational Guidance
- Wrap critical backup, certificate-renewal, and ETL CronJobs to ping Healthchecks /start at launch and POST the last 10 KB of stderr to /<exit_code> on completion so stuck jobs, silent crashes, and non-zero exits all alert immediately with diagnostic context.
- Pass --retry 3 --max-time 10 on curl ping calls so brief DNS or TLS hiccups do not trigger false missed-job pages.
