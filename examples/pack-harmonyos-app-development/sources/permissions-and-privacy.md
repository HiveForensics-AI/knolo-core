# Permissions and privacy: declare, justify, ask late

HarmonyOS permissions are declared in `module.json5` under
`requestPermissions`, and the declaration is only half the job. The
other half is convincing both the user at runtime and the store
reviewer that each permission earns its place.

## Two kinds of grant

- System-grant permissions (for example `ohos.permission.INTERNET`)
  are granted at install. Declare them and move on.
- User-grant permissions (camera, microphone, precise location) need
  a runtime request and a user decision. The declaration must carry
  a `reason` string resource and a `usedScene` saying which ability
  and when. A missing or vague reason is a common review rejection
  and a common runtime surprise.

Permission names are exact strings in the `ohos.permission.*`
namespace. A typo does not fail the build loudly; it fails later,
when the feature silently has no access. That is why the checker in
this pack validates the declaration shape mechanically.

## Ask late, degrade well

- Request a user-grant permission at the moment the feature is used,
  not on first launch. A camera prompt before the user has seen a
  camera button reads as surveillance and gets denied.
- Denial is a normal state, not an error. The feature should explain
  what is unavailable and offer a path to settings; it must not loop
  the prompt or crash.
- Prefer permission-free system pickers where they exist. Letting the
  user pick a photo through the system picker avoids broad media
  access entirely and removes a whole class of review questions.
- Approximate location is enough for weather, store finders, and
  regional content. Asking for precise location without a navigation
  feature invites rejection.

## Restricted permissions and ACL

Some permissions are restricted to specific app categories and need
an ACL (access control list) grant tied to the signing profile.
If a permission works in a debug build and fails in the release
build, suspect the profile and ACL before suspecting code: debug
signing is more permissive than what the store ships.

## Review readiness

For every user-grant permission, be able to answer in one sentence:
what breaks without it, and where in the UI the user sees that
trade-off. If the sentence is hard to write, the permission is
probably not needed.
