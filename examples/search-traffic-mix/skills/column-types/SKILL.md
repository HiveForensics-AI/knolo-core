---
name: column-types
description: Keep identifiers intact when importing a delimited file.
---

# Preserve leading zeros

CSV017 flags a code that changed after import. Compare the original field
with the loaded value before trying to reformat it. For example, the
identifier `00127` can collapse to `127` when a reader infers an integer.

Declare that column as text before loading. Read the original again and
compare the identifiers as strings, including their lengths. Padding the
imported value to an assumed width would also change a genuine `127`.
