# One app, many screens: breakpoints over device checks

HarmonyOS runs on phones, tablets, foldables, watches, and car
screens. The maintainable way to adapt is by window width
breakpoints, not by sniffing device models. A foldable unfolded, a
tablet in split screen, and a phone in landscape can all present the
same width and deserve the same layout.

## Breakpoints, not devices

ArkUI grid layout works with width breakpoints (commonly `sm`,
`md`, `lg`, and larger). Design each screen at the smallest width
first, then decide what extra width buys: a second column, a master
detail split, wider margins. If the answer is "the same column,
stretched", cap the content width instead of letting text lines run
the full tablet width.

Measure in `vp`, the density-independent unit, not raw pixels.
Hardcoded pixel values are how a layout that looked right on the
developer's phone breaks on a denser or larger screen. Font sizes
use `fp` so user font scaling keeps working; test with the largest
system font, because that is where clipped labels appear.

## Window changes at runtime

Rotation, folding, split screen, and free-form windows all resize
the window while the app runs. Layout must respond to the current
window size, and state must survive the resize. The failure mode to
test explicitly: rotate or unfold mid-task (half-typed form, playing
video, open dialog) and confirm nothing resets, duplicates, or
loses input.

## Device types are a declaration

Supported device types are declared in `module.json5`
(`deviceTypes`). Declaring a type you never tested invites store
review on that form factor and user reviews you cannot reproduce.
Declare what you test; add types deliberately, with screenshots and
layout checks per type, because AGC asks for material per device
class.

## Practical checklist

- Smallest width first; extra width buys structure, not stretch.
- `vp` for layout, `fp` for text, no raw pixel constants.
- Largest system font and longest translated string in every test
  pass.
- Resize mid-task on a foldable or split screen before release.
- `deviceTypes` matches what was actually tested.
