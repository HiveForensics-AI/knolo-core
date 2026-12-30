---
name: modular-pipelines-and-namespace-reuse
description: Compose reusable Kedro modular pipelines with explicit namespaces and run targeted --from-nodes/--to-nodes.
---
# Reusable Namespaced Pipelines & Targeted DAG Execution

## Operational Guidance
- Package repeated feature-engineering or scoring subgraphs as namespaced Kedro modular pipelines so multiple business units reuse identical tested nodes with isolated parameter and catalog prefixes.
- Validate full pipeline DAG integrity in CI via kedro registry list and dry-run node unit tests before packaging with kedro package or deploying onto Airflow/Kubeflow/Argo.
