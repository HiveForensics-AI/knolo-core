---
name: risk-management-art21
description: Map the ten mandatory NIS2 Article 21(2) cybersecurity risk-management measures and Implementing Regulation (EU) 2024/2690 obligations to concrete engineering evidence.
metadata:
  tags:
    - eu-nis2
    - article-21
    - risk-management
    - supply-chain
    - regulation-2024-2690
---

# Article 21 Cybersecurity Risk-Management Controls

Engineering control matrix covering the **all-hazards approach** in **Directive (EU) 2022/2555 Article 21(2)(a)–(j)**. Verify sector-specific national transpositions and **Commission Implementing Regulation (EU) 2024/2690** if operating covered digital infrastructure, cloud, data centre, CDN, MSP, MSSP, or trust services.

## Ten mandatory Article 21(2) control areas

| Ref | Measure | Typical engineering evidence |
| --- | --- | --- |
| `(a)` | Risk analysis and information system security policies | Approved security policy set, living risk register, asset-risk linkage, annual review logs |
| `(b)` | Incident handling | Runbooks, on-call rotation, triage severity matrix, SIEM/alerting rules, post-incident review archive |
| `(c)` | Business continuity (backup management, disaster recovery, crisis management) | Immutable/off-site backups, tested RPO/RTO restore drills, crisis comms playbook |
| `(d)` | Supply chain security (direct suppliers and service providers) | Critical-vendor tiering, security questionnaires, contractual breach/patch SLAs, dependency/SBOM checks |
| `(e)` | Security in network and information system acquisition, development, and maintenance (incl. vulnerability handling and disclosure) | Secure SDLC gates, SAST/DAST/SCA results, patch SLA tracking, coordinated vulnerability disclosure (CVD) channel |
| `(f)` | Policies and procedures to assess effectiveness of risk-management measures | Internal audit reports, penetration tests, tabletop exercises, tracked remediation closure |
| `(g)` | Basic cyber hygiene practices and cybersecurity training | Role-based security training completion, phishing/awareness drills, endpoint hardening baselines |
| `(h)` | Policies and procedures regarding cryptography and encryption | Key-management policy, TLS/at-rest cipher standards, rotation logs, crypto-inventory |
| `(i)` | Human resources security, access control policies, and asset management | Joiner/mover/leaver checklists, RBAC/least-privilege reviews, CMDB/cloud asset inventory |
| `(j)` | Multi-factor authentication (MFA), continuous authentication, and secured voice/video/text/emergency communications | Enforced MFA/SSO coverage reports, phishing-resistant admin access, out-of-band crisis comms channel |

## Proportionality and Implementing Regulation (EU) 2024/2690

- Article 21 requires **appropriate and proportionate** controls considering state of the art, European/international standards, implementation cost, exposure, entity size, and likelihood/severity of incidents.
- For covered digital infrastructure and service providers, **Implementing Regulation (EU) 2024/2690** translates Article 21(2) into granular auditable annexes (policy maintenance, change control, logging retention, network segmentation, cryptographic controls, and physical/environmental security).
- Record any **not-applicable** or **compensating control** rationale with owner, risk acceptance sign-off, and review date.

## Official sources (checked `2026-12-30`)

- Directive (EU) 2022/2555 Art. 21 (EUR-Lex): `https://eur-lex.europa.eu/eli/dir/2022/2555/oj`
- Implementing Regulation (EU) 2024/2690 (EUR-Lex): `https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj`
