# Azure Functions Flex Consumption, Durable Orchestrator Determinism & Storage Separation Knowledge Pack

Serverless Azure engineering for Functions Flex Consumption VNet scaling, Durable Functions determinism rules, isolated-worker runtime, and dedicated host storage.

## Included Skills
- `azure-functions-durable-determinism-rules` - Durable Orchestrator Determinism, Replay-Safe APIs & Sub-Orchestrators
- `azure-functions-flex-consumption-and-pooling` - Flex Consumption Always-Ready Instances, Static Client Reuse & Isolated Worker Model
- `azure-functions-storage-isolation-and-identity` - Dedicated AzureWebJobsStorage Per Function App, Managed Identity & Deployment Slots

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bf99895361ff905a50b1f4a9d2bbd8f699816e5e68dfd8ae405f9d7685b1e766`)
- Verified `stateRoot`: `sha256-d8e7ea83846eb762f5b3a615898a056bc12465d0de81a41114ddf758f36952e3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-functions-durable-consumption-pack/build.mjs
node examples/azure-functions-durable-consumption-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
