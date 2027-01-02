---
name: render-isolation-and-key-stability
description: Prevent wasteful React reconciliation cascades using state colocation, children composition, and stable keys.
---
# React Reconciliation, Component Composition & Key Stability

## Preventing Render Cascades
- Colocate volatile UI state (hover, input text, modal open) inside leaf components or pass expensive subtrees as `children` props before reaching for `React.memo`.
- Split frequently changing context values from stable dispatch/action callbacks (`StateContext` + `DispatchContext`) so consumers of actions do not re-render on every state tick.
- Never use array indices or `Math.random()` as React `key` values on mutable lists; unstable keys destroy DOM focus, reset uncontrolled inputs, and break reconciliation.
