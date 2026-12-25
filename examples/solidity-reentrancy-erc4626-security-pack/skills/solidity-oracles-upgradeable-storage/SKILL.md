---
name: solidity-oracles-upgradeable-storage
description: Validating Chainlink answeredInRound/updatedAt/sequencer uptime and preserving ERC-7201 namespaced storage in proxies.
---

# Oracle Staleness/L2-Sequencer Checks & Upgradeable Storage Gaps

## Oracle & Proxy Safety
- Never use spot AMM reserve ratios (`getReserves()`) as an on-chain price oracle (flash-loan manipulable); validate Chainlink `price > 0`, `block.timestamp - updatedAt <= heartbeat`, and L2 Sequencer Uptime Feed + grace period.
- Disable initializers in UUPS/Transparent implementation constructors (`_disableInitializers()`) and use ERC-7201 namespaced storage structs so upgrades cannot corrupt storage slot layouts.
