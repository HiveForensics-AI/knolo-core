---
name: readonly-bind-accounts-and-group-filters
description: Create dedicated lldap_strict_readonly bind users per app rather than binding services with the LLDAP admin account.
---
# Least-Privilege Bind Accounts & Scoped LDAP Group Filters

## Operational Guidance
- Never configure downstream apps (Authelia, Grafana, Gitea, Jellyfin) to bind with LLDAP admin credentials; instead create dedicated service accounts assigned solely to the lldap_strict_readonly group.
- Enforce explicit LDAP search filters matching application-specific groups (for example (memberOf=cn=grafana_users,ou=groups,dc=...)) so newly created directory users do not inherit blanket access to every internal tool.
