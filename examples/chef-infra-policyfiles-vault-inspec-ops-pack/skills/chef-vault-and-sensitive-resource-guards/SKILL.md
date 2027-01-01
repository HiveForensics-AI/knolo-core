---
name: chef-vault-and-sensitive-resource-guards
description: Keep secrets out of Chef client logs and node attributes.
---
# Chef Vault Encryption & Sensitive Resource Diffs

## Operational Guidance
- Mark template, file, and execute resources handling credentials with sensitive true so Chef client output never prints secret diffs to stdout or reporting backends.
- Refresh Chef Vault search queries cleanly as nodes scale or migrate high-churn secrets to Vault/KMS fetched at converge time.
