# Deferred damper release

Every key has a matching release in this example. The piano can still ring.
A MIDI 1.0 Note Off (or Note On with velocity zero) moves a key to the
sustained set if CC64 is at least 64. The set belongs to that channel.

Read the last pedal lift in hex. B1 40 00 lifts channel 2. A note on
channel 1 needs B0 40 00 at the intended end of its sustain. Before changing
the channel, check whether the other piano also needs its own lift. Replay
both tracks together. Lifting a pedal frees all deferred notes on its
channel, so moving it earlier can shorten another part of the chord.
