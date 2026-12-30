---
name: encryption-key-and-oauth-calendar-hygiene
description: Escrow Cal.com CALENDSO_ENCRYPTION_KEY immutably and scope Google/Microsoft Calendar OAuth apps cleanly.
---
# Immutable OAuth Encryption Keys & Calendar Sync Reliability

## Operational Guidance
- Generate a 32-byte CALENDSO_ENCRYPTION_KEY and NEXTAUTH_SECRET once and store them in an external secrets manager; changing CALENDSO_ENCRYPTION_KEY invalidates every stored Google/Outlook/CalDAV OAuth refresh token.
- Configure dedicated Google/Microsoft OAuth apps with verified redirect URIs and monitor calendar sync webhook failures so double-booking conflicts never happen due to silently expired refresh tokens.
