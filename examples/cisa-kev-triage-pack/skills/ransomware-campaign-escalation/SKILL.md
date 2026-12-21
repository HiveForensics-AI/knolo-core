# Ransomware Campaign Escalation Protocol

## Rule

Every CISA KEV catalog entry carries the `knownRansomwareCampaignUse` field (`Known` or `Unknown`). Treat `knownRansomwareCampaignUse == "Known"` on any internet-facing or domain-joined system as an active incident-readiness trigger rather than a routine patch ticket.

## Escalation Checklist

1. **Immediate Perimeter Action**: For internet-facing services (SSL VPN, file transfer gateways, remote desktop brokers, exposed management panels) tagged `Known`, do not wait for the standard maintenance window. Apply the vendor fix immediately or restrict external ingress via firewall allowlists until patched.
2. **Retroactive Compromise Hunt**: Patching closes future exploitation but does not evict an attacker who already landed before the fix. For `Known` ransomware KEV hits on exposed hosts, inspect authentication logs, newly created local or domain accounts, scheduled tasks, web shells, and outbound C2 connections across the window starting at least 14 days prior to the KEV `dateAdded`.
3. **Credential and Token Rotation**: If the KEV vulnerability permits arbitrary file read, authentication bypass, or remote code execution on an edge device or identity broker, rotate local admin passwords, LDAP/RADIUS bind secrets, session signing keys, and API tokens after patching.
4. **Unknown Is Not Safe**: `knownRansomwareCampaignUse == "Unknown"` means CISA has not confirmed ransomware linkage yet, not that ransomware actors will ignore the exploit. Keep standard KEV SLA enforcement active and re-check the flag on catalog updates.
