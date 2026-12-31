---
name: ncpa-tls-agents-and-preflight-config-validation
description: Replace insecure legacy NRPE command arguments with NCPA TLS agents and validate every edit with nagios -v.
---
# NCPA TLS Agent Security & Mandatory Preflight Validation

## Operational Guidance
- Prefer NCPA (with HTTPS TLS and strong community_string tokens) or NRPE with dont_blame_nrpe=0 so monitoring agents never execute arbitrary shell metacharacters from command arguments.
- Always run nagios -v /usr/local/nagios/etc/nagios.cfg in CI/Ansible before reloading the daemon so broken hostgroup or contact templates cannot crash active alerting.
