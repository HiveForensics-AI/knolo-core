---
name: spark-udf-parquet-partition-pruning
description: Replacing row-wise Python UDFs with Spark SQL/Arrow Pandas UDFs and preserving Parquet predicate pushdown.
---

# Spark Native Expressions Over Python UDFs & Dynamic Partition Pruning

## Catalyst & Pushdown Preservation
- Prefer built-in Spark SQL expressions (or vectorized Arrow `pandas_udf` when Python is mandatory) over row-by-row Python UDFs, which serialize every row out of JVM and block Catalyst filter pushdown.
- Avoid calling `.collect()` or `.toPandas()` on unbounded DataFrames on the driver, and never wrap partition filter columns in UDFs that break Parquet/Iceberg partition pruning.
