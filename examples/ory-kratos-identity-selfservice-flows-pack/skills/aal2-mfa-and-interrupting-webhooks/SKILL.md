---
name: aal2-mfa-and-interrupting-webhooks
description: Enforce AAL2 step-up authentication with WebAuthn/TOTP and bound interrupting Kratos webhooks with timeouts.
---
# AAL2 Step-Up Policies & Bounded Kratos Action Webhooks

## Operational Guidance
- Set session.whoami.required_aal: highest_available for privileged settings flows and verify session.authenticator_assurance_level == aal2 inside downstream APIs rather than trusting client-side flags.
- Keep before/after registration webhooks idempotent with short HTTP timeouts and parse-error handling so downstream CRM or billing outages do not lock out legitimate sign-ins.
