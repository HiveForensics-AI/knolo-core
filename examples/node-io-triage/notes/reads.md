# Repeated successful source reads in one rebuild

One changed input causes two passes over the same large tree. In a fixture
with 17 distinct files read once during comparison and again during
publication, there are 34 completed reads and 17 repeat visits.

Start a fresh measurement for a single rebuild. Give each source a stable
opaque key. Count successful reads, distinct keys and repeats. Count the
bytes too if one file is much larger than the rest. A retry after a failed
open contributes only one successful read. Two rebuilds, aliases, and
different versions of a file can all change the interpretation.

Check whether the comparison pass discards validated data that publication
needs moments later. If the consistency contract permits reuse, retain a
complete checked snapshot for the duration of that rebuild. Preserve any
intentional second check and account for peak memory before adopting this.

Test idle, changed and rejected inputs. Compare the resulting bytes and
pin with an independent fresh build. A rejection must preserve the last
good image. A lower read count by itself cannot establish correctness.
