---
name: estargz-lazy-pulling-for-large-images
description: Convert multi-gigabyte ML/AI images to eStargz with nerdctl image convert for sub-second cold starts.
---
# eStargz Lazy Image Pulling & Snapshotter Alignment

## Operational Guidance
- Optimize large Python/CUDA images with nerdctl image convert --estargz --oci so nodes running the stargz-snapshotter start containers immediately while streaming needed files over HTTP Range requests.
- Ensure both build pipelines and target Kubernetes nodes enable the matching stargz/nydus snapshotter and registry HTTP Range support, falling back cleanly to standard overlayfs where unsupported.
