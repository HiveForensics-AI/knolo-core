---
name: secrets-adapter-and-multi-destination
description: Source Kamal secrets dynamically from 1Password/Vault/Doppler via .kamal/secrets and separate staging/prod.
---
# Dynamic Secret Fetching & Staging/Prod Destination Files

## Operational Guidance
- Keep .kamal/secrets free of hardcoded plaintext keys by invoking secret-manager CLIs (kamal secrets fetch --adapter 1password/bitwarden/aws_secrets_manager) during deploy while committing non-secret defaults in config/deploy.yml.
- Separate staging and production host inventories cleanly using Kamal destination files (config/deploy.staging.yml vs config/deploy.production.yml) so kamal deploy -d staging tests releases before prod.
