---
name: ocr-concurrency-and-tika-gotenberg-isolation
description: Bound Paperless-ngx PAPERLESS_TASK_WORKERS and PAPERLESS_THREADS_PER_WORKER to avoid Tesseract OOM spikes.
---
# OCRmyPDF Worker Concurrency & Office Parser Isolation

## Operational Guidance
- Keep PAPERLESS_TASK_WORKERS * PAPERLESS_THREADS_PER_WORKER at or below available CPU cores and set PAPERLESS_OCR_MODE=skip (or redo) with explicit PAPERLESS_OCR_LANGUAGES so multi-hundred-page scans do not OOM the container.
- Run Apache Tika and Gotenberg on an internal Docker/Kubernetes network without egress internet access when converting untrusted Office/HTML attachments into archival PDF/A.
