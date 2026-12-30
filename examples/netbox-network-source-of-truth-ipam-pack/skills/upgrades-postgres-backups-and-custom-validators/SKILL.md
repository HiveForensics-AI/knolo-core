---
name: upgrades-postgres-backups-and-custom-validators
description: Enforce NetBox Custom Validation Rules for naming/ASN standards and snapshot PostgreSQL before minor upgrades.
---
# Custom Validation Rules & Zero-Surprise NetBox Upgrades

## Operational Guidance
- Configure NetBox CUSTOM_VALIDATORS (enforcing mandatory site/tenant/naming regexes and non-overlapping BGP ASNs) so bad metadata is rejected at API write time before breaking downstream router config generation.
- Pin NetBox plugin versions against the exact NetBox minor release in staging first, snapshot PostgreSQL + media volumes before running upgrade.sh/manage.py migrate, and retain changelog retention bounds.
