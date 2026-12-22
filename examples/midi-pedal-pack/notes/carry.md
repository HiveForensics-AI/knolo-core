# Pedal carryover

CC64 is down at the cut even though no released note is waiting for it.
The next phrase on that channel may inherit the pedal. With a binary switch,
a value of 64 engages it and 63 disengages it.

Keep the order of events at the same tick. When Note Off precedes pedal
down, the key is already free. Reverse the pair and the note can linger.
To check a standalone edit, append a short test note on that channel in a
copy. If its release is deferred, confirm the intended boundary and place
a pedal lift before that note. A continuous performance may deliberately
carry the pedal across the cut.
