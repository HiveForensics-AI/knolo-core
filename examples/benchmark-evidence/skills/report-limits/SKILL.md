---
name: report-limits
description: Report paired counts and the limits of an observed benchmark result.
---

# Report paired evidence without overclaiming

For a matched benchmark, count candidate-only correct, baseline-only correct, both correct and neither correct. The difference in exact-match scores is the number of candidate-only correct results minus baseline-only correct results divided by the number of paired items. Report how many pairs changed. A margin driven by one changed prediction deserves different language from a margin repeated across many independent items.

When an evaluation is incomplete, keep the scores descriptive and show both denominators. List missing and added IDs. A comparison of 3/4 against 3/3 should say that the candidate omitted one case and that the apparent increase cannot support a gain. If the same four cases are rerun, report the paired counts for those exact predictions.

Label synthetic data, sample size and any repeated or grouped observations. Make only split-specific claims when the data are synthetic, hand-picked or small. Use an independently defined dataset and a suitable paired uncertainty analysis before making a general performance claim. Give a separate pointer to the retrieved policy and to the predictions used to compute the result.
