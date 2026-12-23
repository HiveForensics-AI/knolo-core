# Disk Watermarks (`85%` / `90%` / `95%`) and Flood-Stage Recovery

Elasticsearch / OpenSearch enforces three automatic disk allocation watermarks to protect data nodes from 100%-full filesystem corruption:

## Three watermark tiers

1. **Low (`85%`)**: stops allocating NEW shards to the node.
2. **High (`90%`)**: actively relocates existing shards OFF the node onto peers with free space.
3. **Flood stage (`95%`)**: locks EVERY index holding a shard on that node with `index.blocks.read_only_allow_delete: true`, failing ALL writes immediately with HTTP `429` / `ClusterBlockException`!

## Clean recovery after hitting flood stage

- Free disk space FIRST (delete expired indices, shrink/force-merge cold read-only segments, or add data nodes — remember deleting documents inside an active index does NOT reclaim disk until Lucene segment merges run!).
- Verify nodes drop cleanly below the high watermark (`GET _cat/allocation?v`), then clear any lingering read-only index blocks (`PUT /_all/_settings { "index.blocks.read_only_allow_delete": null }` — newer versions auto-release once below high watermark, older clusters require explicit clearing!).
- On multi-terabyte NVMe volumes, switch watermarks from percentages to explicit byte thresholds (`50gb` / `30gb` / `15gb`) so 5% of a 10 TB disk doesn't waste 500 GB unnecessarily.
