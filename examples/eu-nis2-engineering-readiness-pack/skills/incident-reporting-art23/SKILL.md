---
name: incident-reporting-art23
description: Operational runbook for NIS2 Article 23 multi-stage reporting of significant incidents (24h early warning, 72h notification, intermediate update, 1-month final report).
metadata:
  tags:
    - eu-nis2
    - article-23
    - incident-reporting
    - csirt
    - 24-hours
---

# Article 23 Significant Incident Reporting Runbook

Operational timeline for reporting **significant incidents** to the designated **CSIRT** or **national competent authority** under **Directive (EU) 2022/2555 Article 23**. Confirm national portal formats, contact channels, and Member State rules before an incident occurs.

## Trigger: what makes an incident "significant"?

Under Article 23(3), an incident is significant if it has caused or is capable of causing:

- **Severe operational disruption** of services or **financial loss** for the entity concerned; or
- **Considerable material or non-material damage** affecting other natural or legal persons.

For providers within the scope of **Commission Implementing Regulation (EU) 2024/2690**, quantitative thresholds (e.g., downtime duration, % of affected users, financial loss, data compromise, malicious/unauthorized access) define significance more specifically.

## Staged reporting deadlines

| Stage | Deadline | Clock starts | Required core content |
| --- | --- | --- | --- |
| **1. Early warning** | Without undue delay, **<= 24 hours** | Becoming aware of a significant incident | Suspect malicious/unlawful act flag; potential cross-border impact flag |
| **2. Incident notification** | Without undue delay, **<= 72 hours** | Becoming aware of a significant incident | Updated early warning; initial assessment of severity & impact; indicators of compromise (IoCs) where available |
| **3. Intermediate report** | Upon **request** of CSIRT / authority | Formal request received | Relevant status updates on active containment and recovery |
| **4. Final report** (or progress report if still ongoing) | **<= 1 month** | Submission of the **72-hour incident notification** | Detailed description, severity/impact, likely threat type or root cause, applied/ongoing mitigations, cross-border impact (if any) |

*(Note: If the incident is still ongoing at the one-month mark, submit a progress report then, and deliver the final report within one month after the incident is resolved.)*

## Additional recipient obligations

- **Article 23(2) affected recipients:** Where appropriate, notify recipients of services potentially affected by a significant incident — and without undue delay notify them of significant cyber threats and defensive measures they can take.
- **24-hour CSIRT response expectation:** Maintain an inbound monitoring channel for CSIRT/authority initial feedback, guidance, and requests for additional data.

## Evidence retention checklist

1. UTC timestamp of "becoming aware" trigger and incident commander sign-off.
2. Preserved snapshots of each submitted report, portal acknowledgement ID, and redaction log (avoid leaking secrets or unnecessary personal data).
3. Separate tracking of **parallel reporting duties** (e.g., GDPR Art. 33 personal-data breach 72h clock, DORA ICT incident reporting, or CRA Art. 14 actively exploited vulnerability 24h clock).

## Official sources (checked `2026-12-30`)

- Directive (EU) 2022/2555 Art. 23 (EUR-Lex): `https://eur-lex.europa.eu/eli/dir/2022/2555/oj`
- Implementing Regulation (EU) 2024/2690 (EUR-Lex): `https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj`
