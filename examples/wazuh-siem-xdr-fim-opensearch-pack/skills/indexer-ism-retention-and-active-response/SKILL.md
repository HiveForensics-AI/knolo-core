---
name: indexer-ism-retention-and-active-response
description: Configure Wazuh Indexer (OpenSearch) ISM rollover/deletion policies and audit Active Response carefully.
---
# Wazuh Indexer ISM Retention & Safe Active Response

## Operational Guidance
- Apply OpenSearch Index State Management (ISM) policies on wazuh-alerts-* and wazuh-archives-* (rolling daily shards at 30-50 GB, archiving snapshots to S3, and deleting aged hot indices) so SIEM disks never hit read-only flood watermarks.
- Whitelist management jump hosts, monitoring probes, and load balancers explicitly in Wazuh <white_list> before enabling any Active Response firewall-drop rule to prevent self-inflicted lockouts.
