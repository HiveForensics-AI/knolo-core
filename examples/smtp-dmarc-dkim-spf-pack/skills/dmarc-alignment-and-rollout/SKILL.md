# DMARC Identifier Alignment and Staged `p=reject` Rollout

DMARC passes ONLY when EITHER SPF passes AND is **aligned** with the visible `Header From` domain, OR DKIM passes AND its `d=` domain is **aligned** with `Header From`.

## Relaxed (`r`) vs Strict (`s`) alignment

- **Relaxed** (default `adkim=r; aspf=r`): organizational domains must match (for example `Header From: billing@corp.example` aligns with DKIM `d=mail.corp.example` or `Return-Path: bounce@em.corp.example`).
- **Strict** (`adkim=s; aspf=s`): exact domain match required (`mail.corp.example` will NOT align with `corp.example`).
- Never skip `sp=` (subdomain policy) if subdomains differ from the root domain; absent `sp=`, subdomains inherit `p=`.

## Zero-outage rollout sequence

1. Start at `v=DMARC1; p=none; rua=mailto:dmarc-rua@corp.example; fo=1;` and parse XML aggregate (`RUA`) reports for 2–4 weeks to inventory EVERY legitimate third-party sender (CRM, ticketing, billing, transactional ESPs) and fix missing DKIM/custom `Return-Path` alignment!
2. Advance to `p=quarantine; pct=10;` -> `pct=50;` -> `pct=100;`, confirming zero legitimate mail failures in RUA telemetry.
3. Enforce `p=reject; pct=100;` (and note: external `rua=` report destinations on a different domain require a DNS authorization TXT record at `<source>._report._dmarc.<report-domain>`).
