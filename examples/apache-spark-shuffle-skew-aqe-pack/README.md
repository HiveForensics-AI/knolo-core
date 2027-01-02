# Apache Spark AQE Skew Joins, Shuffle Partition Sizing & Spill Prevention Knowledge Pack

Apache-2.0 distributed data engineering pack for Spark Adaptive Query Execution, broadcast join thresholds, shuffle spill avoidance, and executor memory overhead tuning.

## Included Skills
- `spark-aqe-skew-joins` - Spark AdaptiveSkewJoin, Partition Coalescing & Broadcast Thresholds
- `spark-memory-overhead-spill` - Spark Executor Memory Overhead, Shuffle Spill & GC Tuning
- `spark-udf-parquet-partition-pruning` - Spark Native Expressions Over Python UDFs & Dynamic Partition Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e605d9002fa4c5e6363b5e3f228fde9a1d01be714a05ad53862cbbf9244ac540`)
- Verified `stateRoot`: `sha256-3ca86a41d72ba93a584582f30aaae3ddf4d811e2bff58a7f2bfc08189781fe66`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-spark-shuffle-skew-aqe-pack/build.mjs
node examples/apache-spark-shuffle-skew-aqe-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
