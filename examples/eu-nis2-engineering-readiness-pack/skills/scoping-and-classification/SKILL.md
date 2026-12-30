---
name: scoping-and-classification
description: Screen whether an organization falls under EU NIS2 (Directive (EU) 2022/2555) as an Essential or Important entity across Annex I, Annex II, and size-cap rules.
metadata:
  tags:
    - eu-nis2
    - directive-2022-2555
    - scoping
    - essential-entities
    - important-entities
---

# NIS2 Scoping and Entity Classification

Engineering orientation checklist for **Directive (EU) 2022/2555 (NIS2)** entity scoping. This is not legal advice; confirm jurisdiction, national transposition law, and borderline group calculations with qualified counsel.

## Key timeline anchor

- **EU transposition deadline:** `2024-10-17` (Member States required to adopt and publish national implementing laws; check each Member State's live national statute and registration portal for exact local enforcement dates).
- **Commission Implementing Regulation (EU) 2024/2690:** adopted `2024-10-17`, detailing technical/methodological measures and significant-incident criteria for DNS, TLD name registries, cloud computing, data centre, CDN, MSP, MSSP, online marketplace, online search engine, social networking platform, and trust service providers.

## Step 1: Identify Annex I vs. Annex II sector

- **Annex I — Sectors of high criticality:** energy, transport, banking, financial market infrastructures, health, drinking water, wastewater, digital infrastructure (IXP, DNS, TLD, cloud, data centre, CDN, trust services, public electronic communications), ICT service management (B2B MSP/MSSP), public administration, and space.
- **Annex II — Other critical sectors:** postal and courier services, waste management, chemicals manufacture/production/distribution, food production/processing/distribution, manufacturing (medical devices, computers/electronics/optical, electrical equipment, machinery, motor vehicles, other transport equipment), digital providers (online marketplaces, online search engines, social networking service platforms), and research.

## Step 2: Apply SME size-cap thresholds (Recommendation 2003/361/EC)

Evaluate enterprise size including linked and partner entities where national law requires:

- **Medium-sized threshold (general entry floor):** `>= 50` employees **or** annual turnover **and** annual balance sheet total `> EUR 10 million`.
- **Large threshold:** `>= 250` employees **or** annual turnover `> EUR 50 million` **and** annual balance sheet total `> EUR 43 million`.

## Step 3: Classify Essential vs. Important (and size-independent exceptions)

| Tier | Typical rule | Supervision model |
| --- | --- | --- |
| **Essential entity** | Large entity in Annex I, **or** size-independent covered entity (e.g., DNS service providers, TLD name registries, qualified trust service providers, sole providers of a critical service, or Member State-designated entities) | Proactive (**ex-ante**) and reactive |
| **Important entity** | Medium-sized entity in Annex I, **or** medium/large entity in Annex II (not otherwise designated Essential) | Reactive (**ex-post**) upon evidence of non-compliance |

## Engineering inventory outputs

1. Service-to-entity register mapping each production platform, region, and legal entity to Annex I/II or out-of-scope.
2. Jurisdiction and main-establishment record (one-stop-shop vs. national authority registration obligations).
3. Partner/linked-entity flag documenting shared infrastructure, SSO, and SOC ownership across group companies.

## Official sources (checked `2026-12-30`)

- Directive (EU) 2022/2555 (EUR-Lex): `https://eur-lex.europa.eu/eli/dir/2022/2555/oj`
- Implementing Regulation (EU) 2024/2690 (EUR-Lex): `https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj`
- Commission Recommendation 2003/361/EC (EUR-Lex): `https://eur-lex.europa.eu/eli/reco/2003/361/oj`
