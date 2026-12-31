---
name: email-queue-cron-and-smtp-tls-hygiene
description: Process Passbolt email notifications reliably via cron/systemd timers and enforce authenticated STARTTLS.
---
# Reliable Email Queue Processing & Authenticated SMTP

## Operational Guidance
- Ensure the send_emails cron job runs every minute under the web user and monitor the email_queue table for stuck rows caused by expired SMTP credentials or TLS certificate mismatches.
- Enable Passbolt account recovery and organization-wide MFA (TOTP/YubiKey/WebAuthn) before onboarding production engineering teams.
