# Cosmetic product lot trace procedure

A cosmetic-quality alert identifies one exact lot identifier. Use assembly
records to find matching assembly IDs and unit counts. Then use dispatch
records to find recorded shipments from those assemblies.

Never use a substring of an identifier as a join key. Keep unmatched units
visible; no dispatch record is not evidence of a stock location. Missing
assembly records also do not establish that a lot is safe or absent from the
real world. The result is a snapshot for human review, not authorization to
contact customers or perform a recall.
