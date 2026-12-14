# SRT01 Overlapping captions

For a single speaker track, treat each cue as a half-open interval in
milliseconds. Flag a cue if it starts before the latest end of any earlier
cue. A handoff at exactly the end time is fine. Keep the longest active
interval in view. A short cue nested inside it can hide the next collision.

Check the cut and the audio before moving either edge. If two speakers talk
together, review their lines as a pair. Deliberate simultaneous captions
may be right for the project. Trimming automatically could erase a word.
