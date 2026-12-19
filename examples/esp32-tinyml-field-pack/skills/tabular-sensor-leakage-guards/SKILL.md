---
name: tabular-sensor-leakage-guards
description: Prevent plot-ID leakage, constant-column noise, and visit-imbalance bias in small agricultural and IoT sensor datasets.
---

# Tabular Sensor Leakage Guards

Field sensor datasets often contain repeated measurements from the same plot
or visit, alongside weather columns shared across an entire week. Naive random
row splits severely overstate real generalization performance.

## Validation Hygiene

1. Split strictly by held-out group (plot, subject, or field site) rather than
   random rows. Perform every preprocessing step — median imputation, clipping
   bounds, feature standardization, and target scaling — using fit-split rows
   only.
2. Weight training loss and validation metrics per visit (`1 / visit_count`)
   when repeated readings occur at the same visit, so densely sampled plots do
   not dominate the model or evaluation score.
3. Keep hyperparameter selection inside nested fit-only leave-one-group-out CV.
   Select one identical model recipe across all folds rather than tuning
   separate architectures per fold.

## Feature Diagnostics

Before fitting nonlinear models on small tabular groups (under 30 plots):

- Check `nunique()` per week or per plot. Drop weekly-constant weather or
  irrigation columns when they cannot distinguish plots within a week and add
  variance across unseen weeks.
- Check near-constant soil chemistry columns for corrupt outlier spikes (for
  example, a constant `0.11` column containing rare `75.0` sensor glitches).
- Check pairwise correlation (`R^2`) across chemistry columns (`EC`, `TDS`,
  `Salinity`, `P`, `K`); keep a single representative feature instead of
  feeding redundant collinear copies into small MLPs or Ridge models.
