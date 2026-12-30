---
name: stateful-keying-and-window-watermarks
description: Design balanced Bytewax partition keys and EventClock wait_for_system_duration bounds for windowed flows.
---
# Balanced State Partitioning & Bounded Event-Time Watermarks

## Operational Guidance
- Key stateful operators (stateful_map, fold_window, join) on high-cardinality entity IDs rather than skewed global keys so Bytewax Timely Dataflow distributes memory and CPU evenly across worker processes.
- Configure EventClock max_out_of_orderness and wait_for_system_duration explicitly so late events are handled predictably and idle Kafka partitions still advance watermarks and emit closed windows.
