# Memcached Slab Class Sizing & Automove Hygiene

## Operational Rules
- Enable modern slab rebalancing (`-o modern`, which turns on `slab_automove=1`, segmented LRU, and background LRU crawler) so memory shifts automatically out of cold slab classes instead of triggering slab calcification.
- Tune the slab growth factor (`-f`, default 1.25) only after measuring real value-size histograms with `stats items` and `stats slabs`; oversized chunks waste RAM while tiny factors fragment slab pages.
- Keep cached item payloads well below the default 1 MB item ceiling (or compress payloads >2 KB with LZ4/Zstd client-side) to maximize hit density per GB.
- Alert on rising `evictions` combined with low `evicted_time` (<300s), which signals an undersized cache pool or a hot-key churn storm.

## Verification Checklist
- Inspect `stats slabs` and confirm `used_chunks / total_chunks` stays balanced without starving hot slab classes.
- Verify `evictions` and `reclaimed` counters remain within normal baseline thresholds.\n