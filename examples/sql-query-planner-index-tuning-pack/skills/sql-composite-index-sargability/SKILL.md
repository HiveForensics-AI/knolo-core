---
name: sql-composite-index-sargability
description: Designing equality-first composite indexes, INCLUDE covering columns, and rewriting non-sargable expressions.
---

# SQL Composite B-Tree Ordering & Sargable Predicates

## Index Column Ordering
- Order composite B-tree columns as Equality predicates first, then ORDER BY / Range columns (ESR rule), and place read-only projected columns in INCLUDE (...) for index-only scans without bloating non-leaf index pages.
- Keep predicates sargable: rewrite `WHERE DATE(created_at) = '2026-12-25'` into `WHERE created_at >= '2026-12-25' AND created_at < '2026-12-26'` so the planner uses the index instead of scanning every row.
