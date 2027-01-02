---
name: skaffold-tilt-file-sync-and-local-registry
description: Cut local Kubernetes edit-to-test cycles from 90 seconds to 2 seconds using Skaffold sync / Tilt live_update and a local kind/k3d registry.
---
# Sub-Second Inner Dev Loops

## Dev-Loop Speed
- Configure Skaffold `sync.infer` or Tilt `live_update` (`sync('./src', '/app/src')` + `run('npm ci', trigger=['package-lock.json'])`) so routine source edits sync directly into running containers without rebuilding Docker layers or restarting pods.
- Pair `kind` or `k3d` with a local loopback OCI registry (`localhost:5000`) and BuildKit cache mounts so full image rebuilds skip remote network pushes completely.
- Add strict `.dockerignore` files excluding `.git`, `node_modules`, `dist`, and test artifacts so file watchers do not thrash CPU or send 500 MB build contexts.
