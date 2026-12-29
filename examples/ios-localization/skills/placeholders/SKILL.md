# Placeholder parity before translation approval

For each catalog key, record argument position, type and multiplicity in the source and localized format. Ignore literal %% escapes. Compare by position, not appearance. If arguments change order, number every consuming conversion. Never accept a changed conversion type on the strength of a screenshot. Escalate dynamic width or precision and strings with substitutions to a formatter test rather than counting percent signs.

Fixture: source "%1$@ saved %2$ld files" takes an object then a long. German "%2$ld Dateien von %1$@ gespeichert" preserves both positions. Reject "%2$@ Dateien von %1$@ gespeichert" until the integer conversion is restored. Confirm the rendered result with an asymmetric pair such as Ada and 17. Record the key and locale, not the customer's text.
