# Biomarker modeling: independent validation

SPDX-License-Identifier: Apache-2.0

The donor isolation gate applies before model selection. Keep all samples
from one donor in one split, including technical replicates and longitudinal
measurements. Fit imputation, scaling, feature selection and hyperparameter
selection using training data only. Nested cross-validation is appropriate
when tuning and estimating performance on the same development cohort.
A cohort reserved for external validation must not influence the preprocessing,
model choice, threshold selection or stopping rule. Report uncertainty,
calibration and discrimination separately, and assess whether the target
population is represented. If the external cohort is unavailable, say so;
a held-out fold is not an independent clinical validation cohort.

Further reading: TRIPOD+AI (https://www.tripod-statement.org/);
PROBAST (https://www.probast.org/).
This is an original methodological checklist, not reproduced guideline text.
