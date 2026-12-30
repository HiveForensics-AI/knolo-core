---
name: omegaconf-environments-and-credentials-safety
description: Separate Kedro conf/base defaults from environment overrides and gitignored credentials.yml secrets.
---
# OmegaConf Environment Layering & Credential Hygiene

## Operational Guidance
- Store non-secret defaults in conf/base/parameters.yml and override runtime paths or sampling sizes per environment (conf/staging, conf/prod) via --env flags while resolving secrets dynamically with OmegaConf oc.env resolvers.
- Never commit conf/local/credentials.yml to Git; enforce pre-commit secret scanning and load cloud storage credentials from ambient IAM roles in production schedulers.
