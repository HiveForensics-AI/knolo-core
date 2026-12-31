# clinical-dicom-pack

An Apache-2.0 reusable Knowledge Pack for clinical medical imaging governance:
- **DICOM PS3.15 de-identification & PHI boundaries** (`sources/dicom-deid-policy.md`)
- **Edge INT8/FP32 quantization safety & calibration gates** (`sources/edge-quantization-gates.md`)

All documents are synthetic reference policies with zero patient data, credentials, or private transcripts.

A receipt is an integrity check. It does not mean a claim is proven.

## Run locally

From the repository root, with `@knolo/core` and `@knolo/cli` already built:

```bash
npm run build --workspace @knolo/core
node examples/clinical-dicom-pack/run.mjs
```

`run.mjs` packs both sources into a V5 Knowledge Image with a deny-default policy, runs a deterministic local query (`BurnedInAnnotation`), exports the portable receipt bundle (`knolo receipt export`), verifies it against the pinned image (`knolo receipt verify`), emits a `knolo-verified-answer-v1` citation (`knolo receipt cite`), and confirms fail-closed rejection on a tampered pack digest.

---

## License

Apache-2.0
