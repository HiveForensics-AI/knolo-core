# Stage model: UIAbility lifecycle and page routing

HarmonyOS apps use the Stage model. The unit the system starts,
foregrounds, backgrounds, and kills is a `UIAbility`; pages live
inside it. Most lifecycle bugs come from treating a page like an
ability or an ability like a page.

## The lifecycle that matters

- `onCreate` runs when the ability instance is created. It receives
  the `Want` that started it, including caller parameters. Do cheap
  setup here; the window does not exist yet.
- `onWindowStageCreate` is where the window stage arrives and the
  first page is loaded with `loadContent`. UI work belongs after
  this point, not in `onCreate`.
- `onForeground` / `onBackground` bracket visibility. Pause timers,
  sensors, and playback in `onBackground`; resume them in
  `onForeground`. Anything that must keep running in the background
  needs a declared background mode and a service ability, not hope.
- `onDestroy` is a courtesy, not a guarantee. The system can reclaim
  a backgrounded process without a tidy shutdown, so persist state
  when it changes, not when the ability dies.

## Want and launch behaviour

A `Want` names the target ability (bundle name plus ability name) and
carries parameters. Treat parameters as untrusted input: another app
can craft a Want, so validate before acting on it, especially for
exported abilities.

Launch type decides instance reuse. `singleton` (the default) keeps
one instance and delivers later Wants to it; `multiton` creates a
new instance per start; `specified` reuses the instance matching a
caller-supplied instance key. Picking the
wrong one shows up as duplicated windows or a start request that
seems to do nothing because the existing instance swallowed it.
Handle the new-Want callback for the singleton case instead of
assuming `onCreate` runs again.

## Routing inside the ability

Page navigation inside one UIAbility is the router's job
(`router.pushUrl` / `replaceUrl` in classic ArkUI, or the
`Navigation` component for a declarative stack). Crossing to another
ability is a Want. Keeping that boundary straight prevents the
classic bug where a "page" is registered as an ability and the back
stack, recent-tasks list, and lifecycle all behave strangely.

## Configuration anchor

The entry ability is declared in `module.json5` (`mainElement` plus
the `abilities` list with `srcEntry` paths). If the app installs but
will not launch, diff those declarations against the files on disk
before debugging code.
