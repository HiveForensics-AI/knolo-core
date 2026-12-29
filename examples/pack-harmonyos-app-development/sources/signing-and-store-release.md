# Signing and store release: debug is not release

HarmonyOS signing separates three things developers constantly
confuse: the certificate (who you are), the profile (what this build
may do, on which devices), and the package (`.hap` per module,
`.app` as the store bundle). Most "works on my phone" release
failures are profile problems wearing a code costume.

## Debug versus release

- A debug certificate plus debug profile runs on registered test
  devices only. The profile names the devices; a new test phone
  means regenerating the profile, not reinstalling harder.
- A release certificate plus release profile is what AppGallery
  Connect (AGC) accepts. It is not device-bound, but it is bound to
  the bundle name and to any ACL grants for restricted permissions.
- Signing configs live in `build-profile.json5`. Keep debug and
  release configs separate and named clearly; shipping a debug-signed
  package to the store fails late and wastes a review cycle.
- Certificates and profiles expire. A build that signed fine last
  quarter can fail today for no code reason. Check expiry dates
  before debugging the toolchain.

## Identity rules that cannot be patched later

- The bundle name is the app's identity. It must be unique, it is
  effectively permanent once published, and changing it creates a
  different app with no upgrade path for existing users.
- `versionCode` must increase monotonically for every upload, even
  for a rejected build you replace. Reusing a version code is a
  mechanical rejection.
- Keep the release keystore backed up and access-controlled. Losing
  it can mean losing the ability to update the published app under
  the same identity.

## Store submission shape

AGC submission is more than uploading the `.app`: app information,
screenshots per device type, a privacy statement that matches the
declared permissions, and content declarations all gate review.
Mismatch between the privacy statement and `module.json5`
permissions is a self-inflicted rejection; generate the statement
from the same list the checker validates.

Plan for review time and staged rollout. A same-day hotfix through
full review is not a strategy; keep the previous release's package
and notes so a rollback decision is a choice, not an archaeology
project.
