# Kedro Modular Data Pipelines, Declarative DataCatalog & Environment Configuration Knowledge Pack

Original Apache-2.0 engineering runbook covering Kedro pure node functions, typed DataCatalog datasets, layered conf/base vs conf/local configs, and pipeline testing.

## Included Skills
- `declarative-datacatalog-and-versioned-datasets` - Pure Node Functions & Versioned DataCatalog Hygiene
- `omegaconf-environments-and-credentials-safety` - OmegaConf Environment Layering & Credential Hygiene
- `modular-pipelines-and-namespace-reuse` - Reusable Namespaced Pipelines & Targeted DAG Execution

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9f968188ba5cf59c7b315bae36a73dbcb6a3a7fb30a25ad14f260745a1abefd0`)
- Verified `stateRoot`: `sha256-702cc471466d8434e5f76e6d801e2dae0794473bd434c09e6516a0f16302b113`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kedro-modular-data-catalog-pipelines-pack/build.mjs
node examples/kedro-modular-data-catalog-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
