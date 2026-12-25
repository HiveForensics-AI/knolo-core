---
name: fluentbit-kubernetes-filter-and-metrics
description: Protect the Kubernetes API server from Fluent Bit DaemonSet thundering herds and alert on dropped chunks via /api/v1/metrics/prometheus.
---
# Kubernetes Metadata Filtering & Pipeline Observability

## Cluster Safety
- Set `Use_Kubelet On` or tune `Kube_Meta_Cache_TTL 300` and `Buffer_Size 0` on the `kubernetes` filter so large clusters do not flood `kube-apiserver` with pod lookup requests.
- Disable `K8S-Logging.Parser On` unless workloads are trusted, preventing arbitrary pod annotations from injecting expensive custom regexes.
- Scrape Fluent Bit's built-in `/api/v1/metrics/prometheus` endpoint and alert on `fluentbit_output_dropped_records_total` and `fluentbit_storage_overlimit`.
