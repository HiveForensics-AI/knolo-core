---
name: raw-deployment-vs-serverless-selection
description: Choose KServe RawDeployment for large GPU LLMs and Knative Serverless for bursty lightweight models.
---
# KServe Deployment Mode Selection: RawDeployment vs Serverless

## Operational Guidance
- Select KServe RawDeployment mode for multi-GPU or large-weight LLMs with 30+ second load times so standard Kubernetes HPA/KEDA and direct Gateway API routing avoid Knative cold-start timeouts.
- Reserve KServe Knative Serverless mode (scale-to-zero) for lightweight sub-2-second CPU/ONNX models or bursty dev environments where idle GPU reclamation outweighs cold-start latency.
