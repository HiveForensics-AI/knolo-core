---
name: oracle-staleness-and-l2-sequencer
description: Audit Chainlink freshness, L2 sequencer uptime grace windows, Pyth confidence bounds, and multi-hop decimal scaling.
license: Apache-2.0
---

# Oracle Freshness, L2 Sequencer Uptime, and Decimal Scaling

## Spot AMM Reserve Prohibition

Never price collateral or liquidations from instantaneous AMM reserves (`getReserves`, Uniswap v3 `slot0`, or raw pool `balanceOf`), as single-block flash-loan swaps manipulate spot ratios at negligible cost.

## Chainlink `latestRoundData()` Verification Checklist

Every Chainlink feed read must assert all four invariants:

1. `answer > 0` (reject zero or negative prices).
2. `updatedAt != 0` and `block.timestamp - updatedAt <= maxHeartbeat` using a feed-specific heartbeat threshold (e.g., `3600s` for ETH/USD, `86400s` for stablecoins).
3. `answer > minAnswer && answer < maxAnswer` (detect circuit-breaker clamping during extreme depegs).
4. On L2 rollups (Arbitrum, Optimism, Base), query the Chainlink L2 Sequencer Uptime Feed: revert when `sequencerAnswer != 0` (down) OR when `block.timestamp - startedAt < GRACE_PERIOD_TIME` (typically `3600s`), preventing unfair liquidations immediately after sequencer recovery.

## Pull Oracles (Pyth / RedStone) and Multi-Hop Decimals

- For Pyth feeds, check both `publishTime` staleness and relative confidence width `conf / price <= maxConfBps`, and verify `expo` sign handling.
- For multi-hop price composition across mixed-decimal assets (`USDC` 6 dec, `WBTC` 8 dec, `WETH` 18 dec, Chainlink USD 8 dec), compute exact scaling exponents using integer arithmetic and check for intermediate overflow or precision loss.
