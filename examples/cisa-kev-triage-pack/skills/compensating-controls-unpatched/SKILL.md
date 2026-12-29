# Compensating Controls for Unpatched or Unpatchable Systems

## Rule

When a vendor patch is not yet released, fails staging regression tests, or requires scheduled hardware replacement, an AI triage agent must never close or defer a KEV finding without verifiable, time-bounded compensating controls.

## Mitigation Checklist

1. **Network Exposure Reduction**: Remove direct internet routing first. Move management interfaces behind VPN or bastion hosts with MFA, restrict source CIDRs to known administrative subnets, and block unnecessary lateral ports between DMZ and internal tiers.
2. **Feature or Endpoint Disabling**: If exploitation depends on an optional module, legacy protocol, or unauthenticated endpoint (for example, XML-RPC, legacy SOAP handlers, or unused SAML endpoints), disable that surface and verify HTTP 403/404 or closed socket behavior from an external probe.
3. **Virtual Patching Limits**: Web Application Firewall (WAF) signatures and IPS rules reduce opportunistic scanning noise but can be bypassed via encoding tricks or alternate paths. Record virtual patches strictly as temporary mitigations paired with an explicit expiration date (maximum 14 days without security leadership re-approval).
4. **Mandatory Detection Pairing**: Every temporary compensating control must pair with a SIEM alert or EDR telemetry query targeting the CVE's post-exploitation artifacts (unexpected child processes from web servers, outbound connections from appliance daemons, or anomalous config writes).
5. **Audit Trail Fields**: A temporary deferral record must include the CVE ID, affected asset IDs, exact compensating control verified, named risk owner, and a hard review date prior to the KEV `dueDate`.
