# Linux Traffic Control (tc), CAKE/fq_codel AQM, TCP BBR & Bufferbloat Elimination Pack

Original Apache-2.0 engineering runbook covering Linux tc-cake/fq_codel queue disciplines, TCP BBR pacing, HTB bandwidth shaping, and bufferbloat latency diagnostics.

## Included Skills
- `cake-and-fq-codel-bufferbloat-control` - CAKE & fq_codel Active Queue Management Against Bufferbloat
- `tcp-bbr-with-fq-pacing` - TCP BBR Congestion Control Paired with sch_fq Pacing
- `ingress-ifb-shaping-and-dscp-hygiene` - IFB Ingress Shaping & DSCP Priority Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a26fea289f6a323bed96e8e0b2afefb408fbb0cd0327e6bf0814143c22d7192b`)
- Verified `stateRoot`: `sha256-c90457acd234c0b2012787f0ad0776d755b4737f96fd2c4c5930bbfecaa48b4c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-tc-cake-fq-codel-bbr-congestion-pack/build.mjs
node examples/linux-tc-cake-fq-codel-bbr-congestion-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
