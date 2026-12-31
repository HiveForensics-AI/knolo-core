# Research audit decision: conditional release

SPDX-License-Identifier: Apache-2.0

The conditional release rule requires both the analytical release gate
(ms-qc) and donor isolation gate (validation). Preserve their independently
pinned images as composition members rather than embedding untracked copies.
A worked synthetic case: a pilot study has 24 donors, two runs per donor;
all cases were acquired in batch A and all controls in batch B.
One run per donor was randomly assigned to training and the other to testing.
The appropriate decision is ABSTAIN from a validated biomarker claim:
donor overlap leaks information and case-control status is inseparable
from batch. Group the runs by donor, obtain independently balanced
acquisition and validate in a separate cohort before revisiting the claim.
No patient measurements or clinical decision are included in this example.

A verified retrieval receipt records what the system retrieved from a pinned
image, not whether a scientific conclusion is correct. A cited attestation
records the composition relationship, not authorship, scientific approval
or an institutional endorsement.
