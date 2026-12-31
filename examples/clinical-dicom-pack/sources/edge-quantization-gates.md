# Edge Quantization & Clinical Inference Safety Gates

- **Dual-pass verification:** An INT8 scout pass may triage slices, but any positive or borderline lesion finding must escalate to FP32 verification before clinical review.
- **Calibration drift:** Reject quantized weights if Dice similarity drops more than `0.015` or sensitivity drops more than `0.010` against the FP32 validation baseline.
- **Offline determinism:** Clinical edge workstations must run without outbound network calls or unpinned external model downloads.
- **Audit trail:** Every inference decision must bind its model digest, policy root, and input series checksum into a verifiable receipt.
