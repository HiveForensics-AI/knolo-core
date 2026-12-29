---
name: partial-fill-stop-hygiene
description: Audit stop-loss resizing, reduce-only capping, cooldowns, and daily drawdown circuit breakers under partial fills.
---

# Partial-Fill and Risk-Exit Hygiene

Strategies that pass visual chart review often misbehave under simulated book
depth and partial fills. When an entry fills partially, a protective stop sized
for the full target quantity can over-cover the position unless reduce-only
semantics cap it.

## Audit Checklist

1. **Protect every partial fill:** verify that protective stops and take-profit
   orders are marked reduce-only and capped at the current net open quantity so
   a stop fill cannot flip a long position into an unintended short.
2. **Log and inspect resize caps:** treat informational messages about stops
   covering more than the position as real audit signals — confirm the venue
   capped the exit safely and total closed quantity matches filled entry
   quantity.
3. **Gate re-entries explicitly:** enforce `onlyWhenFlat: true` on single-shot
   entry actions and model explicit phase transitions (`entry -> manage` on
   fill, `manage -> entry` on position close) so repeat entries cannot stack
   while an existing position is unwinding.
4. **Enforce layered circuit breakers:** pair per-trade risk sizing
   (`riskPercent` capped by `maxPercentOfBalance`) with a losing-trade cooldown
   (`cooldownBars`), a time stop (`timeStopBars`), and a daily loss cap
   (`dailyLossPct`) to bound worst-case churn in choppy regimes.

## End-of-Window Check

Always record both closed and open position counts. If a position remains open
at the end of the backtest window, report cash balance, open base-asset
quantity, realized PnL, and unrealized PnL separately rather than presenting
realized-only or cash-only figures as total equity.
