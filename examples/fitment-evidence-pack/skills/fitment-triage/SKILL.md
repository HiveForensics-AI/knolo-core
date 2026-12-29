---
name: fitment-triage
description: Apply a fail-closed fitment decision and document uncertainty.
---

# Fitment triage and customer reply

FITMENT_DEMO decision states for the example evaluator:

1. `supported`: at least one current explicit matching positive assertion and
   no current matching exclusion. This is evidence for the synthetic schema,
   not permission to promise compatibility for a real part.
2. `excluded`: at least one current explicit matching exclusion and no
   matching positive assertion.
3. `conflict`: current matching assertions disagree; seek clarification.
4. `unknown`: required data is missing, a record is malformed, or there is no
   usable matching assertion. Ask for the missing data or a current source.

Example customer language for an unknown result: “I cannot confirm this
part from the information available. Please provide the body style and side
so we can check the supplier catalog.” For a conflict, identify the two
documents and request a supplier clarification. Do not represent a Knolo
receipt as a supplier guarantee.

The demo uses entirely invented records and fixed dates. Never repurpose its
assertions as real-world fitment data. Verify physical installation,
application-specific details, and return conditions with the actual supplier.
