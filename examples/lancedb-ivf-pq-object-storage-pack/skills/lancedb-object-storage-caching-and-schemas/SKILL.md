---
name: lancedb-object-storage-caching-and-schemas
description: Keep S3-backed LanceDB queries sub-50ms by sizing local NVMe index caches, defining strict PyArrow schemas, and separating binary blobs.
---
# Object-Storage Caching & Schema Discipline

## Performance & Modeling
- When hosting LanceDB tables on S3/GCS/R2, mount fast local NVMe/SSD cache directories and size `index_cache_size` / `metadata_cache_size` so IVF centroids and HNSW graphs stay warm locally rather than re-fetching over HTTP.
- Declare explicit PyArrow / Pydantic schemas (`pa.list_(pa.float32(), 1536)`) at table creation rather than relying on sample inference, ensuring fixed-size vector columns match ANN index requirements.
- Store large video/image blobs in dedicated binary columns or external S3 URIs and use `.select([...])` projections on queries so search responses never read heavy payload columns.
