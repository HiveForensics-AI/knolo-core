---
name: json-streaming-and-log-volume-control
description: Emit structured JSON Zeek logs with timestamps and tune conn/files/http fields to control SIEM ingestion cost.
---
# Structured JSON Telemetry & High-Volume Log Cost Hygiene

## Operational Guidance
- Load policy/tuning/json-logs.zeek (with ISO8601 timestamps) and stream conn, dns, ssl, x509, http, ssh, and notice logs directly into ClickHouse, OpenSearch, or S3 Parquet via Vector/Fluent Bit.
- Monitor capture_loss.log and reporter.log continuously; rising capture_loss percentages indicate overloaded workers, NIC drops, or asymmetric SPAN/TAP routing requiring BPF filter tuning or horizontal worker scaling.
