---
name: cron-queues-and-security-advisories
description: Keep background queues healthy and respond rapidly to Drupal Security Team releases.
---
# Drush Cron Workers & Security Advisory Patching

## Operational Guidance
- Disable automated web-triggered cron and run drush cron / drush queue:run under systemd timers with lock timeouts.
- Check composer audit and drush pm:security in CI daily so Wednesday Drupal security releases are patched promptly.
