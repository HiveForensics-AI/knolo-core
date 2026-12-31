# Paperless-ngx OCR Document Management, Consumer Pipeline, Tika/Gotenberg & Document Exporter Backup Knowledge Pack

Original Apache-2.0 engineering runbook covering Paperless-ngx document_exporter backups, OCRmyPDF language/thread tuning, PostgreSQL + Redis broker sizing, and checksum integrity checks.

## Included Skills
- `document-exporter-and-sanity-checker-backups` - Lossless document_exporter Backups & Sanity Check Drills
- `ocr-concurrency-and-tika-gotenberg-isolation` - OCRmyPDF Worker Concurrency & Office Parser Isolation
- `consumer-polling-and-automated-inbox-workflows` - Reliable Consumption Pipelines & Deterministic Filing Rules

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a22a7921484f18ada6f3b44ae07d67c381d2b915e8cc7424231d882f04a37d1d`)
- Verified `stateRoot`: `sha256-595eae5b6d3ae4253f5d2a2171b0aafbfbabd3de752bedc62139b16b2ff3afbd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/paperless-ngx-ocr-document-archive-operations-pack/build.mjs
node examples/paperless-ngx-ocr-document-archive-operations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
