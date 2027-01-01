---
name: cmi-config-sync-and-composer-deploys
description: Deploy Drupal schema and configuration changes deterministically across environments.
---
# Drupal CMI Config Sync & Zero-Drift Composer Deploys

## Operational Guidance
- Export site configuration into Git via drush config:export and run drush deploy (updatedb, cache:rebuild, config:import, deploy:hook) atomically on release.
- Configure settings.php with strict trusted_host_patterns, private file path outside docroot, and read-only config sync directories in production.
