# mitmproxy Interactive HTTPS Debugging, Python Addon Scripting, Transparent Mode & CA Trust Hygiene Pack

Original Apache-2.0 engineering runbook covering mitmproxy/mitmdump headless Python addons, ephemeral CA trust isolation, HAR/flow replay, and reverse-proxy API contract testing.

## Included Skills
- `ephemeral-ca-trust-and-ignore-hosts-hygiene` - Isolated Dev CA Trust & Pinned-Host Bypass Rules
- `headless-mitmdump-python-addons-in-ci` - Headless mitmdump Python Addons for Contract & Chaos Testing
- `streaming-large-bodies-and-reverse-proxy-mode` - Large-Body Streaming & Reverse-Proxy Inspection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4c5001b680580ed0f34c930550897af92768dbf0daf32ff65ec5b02c4679d60c`)
- Verified `stateRoot`: `sha256-9ad3946a224e0b1c0b484687b9dc7805de5253813ca69ad1a82049ce8fd9d7a2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mitmproxy-http-tls-debugging-scripting-pack/build.mjs
node examples/mitmproxy-http-tls-debugging-scripting-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
