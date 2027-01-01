---
name: smtp-bounce-webhooks-and-plugin-hygiene
description: Keep transactional emails out of spam folders and avoid fragile third-party plugin breakages.
---
# SMTP Bounce Webhooks & Minimal Official Plugins

## Operational Guidance
- Wire provider bounce webhooks (Mailgun/Postmark/SES) to Discourse /webhooks endpoint so hard-bouncing accounts automatically stop receiving digests.
- Pin or audit third-party plugins in app.yml before running ./launcher rebuild and remove unmaintained themes/plugins that break Ember upgrades.
