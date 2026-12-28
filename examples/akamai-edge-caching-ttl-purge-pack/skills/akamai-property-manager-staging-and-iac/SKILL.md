---
name: akamai-property-manager-staging-and-iac
description: Prevent CDN misconfigurations in Akamai by managing properties in Terraform, testing against Akamai Staging IPs, and inspecting X-Cache/X-Cache-Key headers.
---
# Safe Staging Activation & IaC

## Release Discipline
- Manage Property Manager rules, EdgeWorkers, and App & API Protector WAF configs in Git via the **Akamai Terraform Provider** / Property Manager CLI instead of manual Control Center edits.
- Always activate new property versions on **Akamai Staging** first and run automated `curl --resolve www.example.com:443:<staging-edge-ip> -H 'Pragma: akamai-x-cache-on, akamai-x-get-cache-key'` assertions verifying `TCP_HIT`, cache key, and security headers before activating on Production.
- Use `DataStream 2` to stream edge 4xx/5xx and offload metrics continuously to your SIEM/observability stack.
