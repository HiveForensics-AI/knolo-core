---
name: redshift-copy-manifests-and-table-design
description: Load data 100x faster and eliminate network redistribution in Amazon Redshift using S3 Parquet COPY manifests, smart DISTKEY/SORTKEY choices, and AZ64 compression.
---
# Amazon Redshift Loading & Physical Table Design

## Warehouse Performance
- Always load bulk data into `redshift` via parallel S3 `COPY` from compressed Parquet/CSV files (split into files equal to a multiple of cluster slice count, `100–500 MB` each) using an explicit JSON **Manifest** file for exact file-level completeness—never run row-by-row `INSERT` loops.
- Let Redshift Automatic Table Optimization (`DISTSTYLE AUTO`, `SORTKEY AUTO`) manage standard tables, while explicitly setting `DISTKEY` on the common join key of huge fact-to-fact joins (eliminating `DS_BCAST_INNER` / `DS_DIST_BOTH` network redistributions) and `SORTKEY` on the primary timestamp filter column.
- Never apply compression encoding to the leading `SORTKEY` column (or use `ENCODE AUTO` which handles optimal `AZ64`/`ZSTD` encodings automatically).
