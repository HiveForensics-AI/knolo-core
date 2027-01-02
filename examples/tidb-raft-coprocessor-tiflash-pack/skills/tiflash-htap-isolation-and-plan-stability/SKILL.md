# TiFlash Columnar Isolation & SQL Plan Management (SPM)

## Separating HTAP Analytics From OLTP Latency
- Add TiFlash columnar replicas (`ALTER TABLE ... SET TIFLASH REPLICA 2`) for heavy aggregation/reporting tables and isolate analytical sessions with `SET SESSION tidb_isolation_read_engines = 'tiflash,tidb'` plus Resource Control resource groups (`CREATE RESOURCE GROUP`) so OLAP scans never starve OLTP TiKV IOPS.
- Run `EXPLAIN ANALYZE` to confirm predicates, aggregations, and TopN push down to TiKV/TiFlash Coprocessors (`TableFullScan` / `HashAgg` on `cop[tiflash]`) rather than pulling millions of rows into TiDB memory.
- Pin critical OLTP execution plans via SQL Plan Management (`CREATE GLOBAL BINDING`) and keep `ANALYZE TABLE` auto-stats healthy to prevent plan regressions after large bulk loads.\n