# Automated Log Review and Control Failure Alerting (Req 10.4 & 10.7)

PCI DSS v4.0 elevated automated log review (Req 10.4.1.1) and prompt detection/alerting of critical security control failures (Req 10.7.2/10.7.3) to mandatory requirements as of March 31, 2025.

## Operationalizing 10.4 and 10.7

- Automate daily review across ALL CDE systems, security controls, and critical components via SIEM correlation rules and anomaly alerts — manual eyeballing of raw text logs does not satisfy Req 10.4.1.1!
- Monitor the **logging pipeline itself** with dead-man switches / heartbeat alerts (Req 10.7): alert on-call security engineers automatically if any CDE host, database, WAF, IDS/IPS, FIM agent, or log forwarder stops emitting expected logs, drops events due to queue overflow, or hits disk full!
- Document concrete incident response runbooks covering: restoring the failed logging control, identifying exact gap duration, investigating whether malicious activity occurred during the blind window, and logging remediation sign-off.
