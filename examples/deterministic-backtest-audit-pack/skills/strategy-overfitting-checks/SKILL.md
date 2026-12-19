---
name: strategy-overfitting-checks
description: Separate genuine strategy logic from parameter cloning, synthetic-regime bias, and fee-blind backtest evaluation.
---

# Strategy Overfitting and Originality Checks

High backtest numbers on a short synthetic dataset are easy to manufacture and
rarely survive live trading fees or regime shifts. Treat every strategy audit
with skepticism until originality, fee drag, and execution assumptions are
explicitly verified.

## Review Rules

1. **Verify structural originality:** compare indicator combinations, entry
   triggers, and exit mechanics rather than tweaking periods on an existing
   strategy. Distinct submissions should solve distinct market regimes (for
   example, volatility squeeze breakouts, trend pullbacks, or intraday VWAP
   momentum) with clear rationale.
2. **Always evaluate net of realistic fees:** report gross-to-net fee drag by
   showing total commissions alongside net PnL. High-turnover signal rules on
   1-minute bars frequently show positive gross edge that turns strongly
   negative after taker fees.
3. **Disclose synthetic-data limits:** explicitly label synthetic random-walk
   or single-window sample results as non-predictive of live returns. A rising
   synthetic sample strongly favors long-only trend-following rules and masks
   drawdown risk in bear or sideways markets.
4. **Reject unprofitable or unverified claims:** never submit a losing or
   non-reproducible strategy simply to fill a quota. Check win rate, profit
   factor, max drawdown percentage, expectancy, and trade count together — a
   tiny trade count (under 15 closed positions) carries huge variance.
