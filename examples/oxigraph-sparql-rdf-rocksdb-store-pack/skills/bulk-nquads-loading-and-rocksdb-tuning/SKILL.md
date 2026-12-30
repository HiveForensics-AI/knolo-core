---
name: bulk-nquads-loading-and-rocksdb-tuning
description: Ingest large RDF/N-Quads knowledge graphs offline via oxigraph load before serving live SPARQL queries.
---
# Offline N-Quads Bulk Loading & RocksDB Storage Hygiene

## Operational Guidance
- Load multi-million-triple RDF datasets offline using oxigraph load --lenient=false with N-Triples or N-Quads streams instead of HTTP SPARQL INSERT DATA calls so RocksDB writes sorted SSTables cleanly.
- Run oxigraph optimize after major bulk ingests or deletes to compact RocksDB levels and reclaim disk space before shipping the store directory to read-only query replicas.
