# Dagger Programmable CI/CD Pipelines, BuildKit Cache Volumes & Secret Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Dagger typed Go/TypeScript/Python CI modules, cache-volume keying, service containers, and zero-leak secret handles.

## Included Skills
- `modular-dagger-functions-and-local-parity` - Programmable Dagger Functions & Exact Local/CI Parity
- `cache-volumes-and-service-containers` - BuildKit CacheVolumes & Ephemeral Integration Services
- `secret-handles-and-ci-engine-caching` - Zero-Leak Secret Handles & Remote Engine Cache Persistence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d56751095fff9a33512815cc8a7f404ca01990e993b08bf87ac21df8e91a8e37`)
- Verified `stateRoot`: `sha256-3cb839a19d14bd5cad1a02e659f9057d7202065d42a52657ebf2efd7ffac5500`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dagger-programmable-ci-container-pipelines-pack/build.mjs
node examples/dagger-programmable-ci-container-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
