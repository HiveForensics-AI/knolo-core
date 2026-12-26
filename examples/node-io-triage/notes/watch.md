# EMFILE on watcher attachment before any change

A directory watcher fails to attach. A scan runs. The replacement watcher
fails with EMFILE, and an idle directory keeps the process busy. This can
start with a synchronous throw or an error event on a newly returned handle.

Count failed attachments between real change events. Compare the number
of scans on an idle fixture with the configured polling interval. Two
failures alone do not establish a loop. A scheduled retry with a delay can
produce the same count. Record the trigger for each scan separately.

Treat the failed handle as unusable. Keep one owner for every live watch,
release obsolete registrations and coalesce retries. Put a delay or the
next scheduled poll between attempts. If polling is disabled, make the
loss of coverage visible to the operator. Silently dropping all watches
can leave an image stale.

Rehearse with one failing test double. Let the next registration succeed,
edit one fixture, verify the new image and stop the watcher. Check that no
retry survives shutdown. There is no need to exhaust real file handles.
