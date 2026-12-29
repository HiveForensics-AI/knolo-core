# ArkUI state management: pick the decorator by data flow

In ArkUI the decorator on a variable is a statement about who owns the
data and which direction changes travel. Picking by habit instead of
by data flow is the most common source of "the UI did not refresh"
bugs in HarmonyOS apps.

## Direction first

- `@State` is component-private state. Changing it re-renders the
  component that owns it. It is the default for values only one
  component reads.
- `@Prop` is a one-way copy from parent to child. The child gets its
  own copy; editing it inside the child never flows back up, and the
  next parent update overwrites the child's edit. Use it for display
  values the child must not own.
- `@Link` is two-way: child and parent share one source of truth.
  Use it only when the child genuinely edits the parent's value, such
  as a toggle or a text field bound to a form model.
- `@Provide` / `@Consume` share a value across many levels without
  threading it through every intermediate component; the sync is
  two-way, matched by variable name or alias. Reach for them
  when three or more layers would otherwise forward a prop they never
  read. The cost is invisible coupling: renaming the key breaks
  consumers silently, so keep the key a shared constant.
- Nested objects need observation help: a class marked `@Observed`
  with `@ObjectLink` in the child makes property changes inside the
  object visible. Without it, replacing the whole object refreshes
  the UI but mutating a field does not.

## Traps that waste hours

- Initialising `@State` from a `@Prop` copies the value once, at
  construction. Later parent changes do not re-run the initialiser,
  so the child shows stale data that looks like a rendering bug.
- Mutating an array element in place (`list[i] = x`) or pushing into
  a `@State` array may not trigger the update you expect; assign a
  new array when in doubt and let the framework diff it.
- `@Watch` callbacks observe changes, they are not a place to write
  back into the same variable; doing so loops.
- V2 state management (`@ComponentV2` with `@Local`, `@Param`,
  `@Event`, `@ObservedV2` / `@Trace`) is a separate, finer-grained
  system. Do not mix V1 and V2 decorators in one component tree
  casually; migrate a subtree whole or stay on V1.

## Rule of thumb

One owner, explicit direction, smallest scope that works. If two
components disagree about a value, the decorator choice is wrong,
not the framework.
