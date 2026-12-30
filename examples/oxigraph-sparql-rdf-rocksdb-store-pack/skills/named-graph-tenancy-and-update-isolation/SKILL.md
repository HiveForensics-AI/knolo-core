---
name: named-graph-tenancy-and-update-isolation
description: Separate ontologies and tenant datasets using RDF Named Graphs and split read-only vs update endpoints.
---
# Named-Graph Partitioning & Read/Update Endpoint Hardening

## Operational Guidance
- Isolate provenance, ontologies, and customer graphs into explicit RDF Named Graphs (GRAPH <urn:tenant:...> { ... }) so updates and deletes drop or replace a single graph atomically.
- Expose oxigraph serve --read-only to public or agent SPARQL consumers behind a reverse proxy that enforces per-request query timeouts, while restricting SPARQL Update endpoints strictly to internal ETL networks.
