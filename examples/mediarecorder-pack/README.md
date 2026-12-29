# Browser MediaRecorder lifecycle knowledge pack

An Apache-2.0 Knowledge Image for browser audio recording. The original skills summarize public MDN guidance on microphone permission, dataavailable chunks, and stop ordering. No recordings or private data are included.

`pack/skills.v5` is the exported image. `pack/export-report.json` records its SHA-256, stateRoot, byte count, chunk count, and license. The image path in that report is relative.

## Rebuild
From this directory, with Node.js and @knolo/box 0.1.2 and @knolo/cli 6.2.11 installed:
```sh
BUILD_HOME=$(mktemp -d)
mkdir -p "$BUILD_HOME/managed-skills"
HOME="$BUILD_HOME" knolo-box init --config "$BUILD_HOME/box.config.json" --skills "$PWD/skills" --managed-skills "$BUILD_HOME/managed-skills" --agent publisher
HOME="$BUILD_HOME" knolo-box build --config "$BUILD_HOME/box.config.json"
knolo verify "$BUILD_HOME/.knolo/box/skills.v5"
HOME="$BUILD_HOME" knolo-box export --config "$BUILD_HOME/box.config.json" --out "$PWD/rebuilt" --license Apache-2.0
cmp rebuilt/skills.v5 pack/skills.v5
```

## Mount and receipt
With @knolo/mcp 0.2.4, configure a mount as below, replacing placeholders with absolute paths and the two pin values from `pack/export-report.json`. Use a fresh audit directory.
```json
{"agentId":"pack-reader","auditDir":"<absolute audit dir>","mounts":[{"id":"skills","path":"<absolute path to pack/skills.v5>","sha256":"<sha256>","stateRoot":"<stateRoot>","policyPath":"<absolute path to pack/policy.json>","agents":["pack-reader"],"principal":"box:reader"}]}
```
Start `knolo-mcp --config <config>` over stdio and call `knolo_search` with `{"query":"MediaRecorder stop dataavailable","limit":3}`. Export the returned receipt ID with `knolo receipt export <id> --config <config> --redact --out search.receipt.json`.

The committed redacted receipt was produced by that query. Verify and cite it offline:
```sh
knolo receipt verify pack/search.receipt.json --pack pack/skills.v5
knolo receipt cite pack/search.receipt.json --pack pack/skills.v5 --out verified-answer.json
```
The recorded verification returns ok: true and decision: allow. These checks validate the receipt and image, not browser behavior.

## Pin

SHA-256: `87c4f4347f9bfb45fd661ba0d0bfc2c49b623fccb96fcbc0af99ec993ff6183d`

stateRoot: `sha256-f457774361518160ae49773ff2fb49c15fac0e755073cab3c72fbdc13e036cb2`

