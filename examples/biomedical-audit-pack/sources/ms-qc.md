# Quantitative mass spectrometry: analytical evidence

SPDX-License-Identifier: Apache-2.0

The analytical release gate is a prerequisite for a research biomarker claim.
Keep the raw-file accession, acquisition mode, peptide-to-protein mapping,
quantification units, transformation, and missing-value flags together.
Never interpret a missing peak as a measured zero. For log2 intensity,
a difference of one corresponds to a twofold ratio, not one concentration unit.
Use pooled QC samples and replicate concordance to examine drift, and distinguish
technical replicates from independent donors. Record acquisition batch and
run order before examining the outcome. If disease status and batch are
perfectly confounded, a batch correction cannot establish a disease effect.

The exact peptide evidence, protein inference ambiguity, and assay QC criteria
should be documented separately from statistical significance. Do not promote
an exploratory association to an analytically validated assay.

Further reading: HUPO Proteomics Standards Initiative (https://www.psidev.info/);
ProteomeXchange data submission (https://www.proteomexchange.org/).
This is an original methodological checklist, not a quotation from those sites.
