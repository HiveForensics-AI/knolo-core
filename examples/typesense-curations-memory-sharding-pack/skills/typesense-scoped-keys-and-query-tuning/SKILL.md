---
name: typesense-scoped-keys-and-query-tuning
description: Enforce tenant isolation directly in browser-to-Typesense search using backend-signed Scoped Search API Keys with embedded filter_by and expiry.
---
# Multi-Tenant Scoped Keys & Search Safety

## Security & Tuning
- Never expose the Admin API key or an unscoped multi-tenant search key to browsers: mint short-lived **Scoped Search API Keys** on your backend embedding `filter_by: tenant_id:=acme`, `exclude_fields`, and `expires_at` so clients cannot tamper with tenant filters.
- Set `max_candidates` and `search_cutoff_ms` on heavy typo-tolerant or vector queries so adversarial prefix queries cannot peg CPU.
- Version synonyms, stop-words, and search curations/overrides in Git and apply them idempotently via CI.
