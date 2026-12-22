# Unmatched key press

If a key is still down, lifting the pedal alone cannot release it. Check the
same channel and pitch for a Note Off or a MIDI 1.0 Note On with velocity zero.
Look just beyond the cut before adding an event. A clipped tail may already
contain the release, or the next clip may intentionally continue the phrase.

For a standalone export, retain the intended release and then check the
pedal state at that tick. A release while the pedal is down can still leave
a note sounding. Do not send a global reset into a shared performance.
