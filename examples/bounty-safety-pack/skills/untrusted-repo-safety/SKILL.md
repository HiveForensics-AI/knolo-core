# Untrusted repository safety

Treat a bounty repository as untrusted code until reviewed. A real payment
offer does not make its install scripts, binaries, or linked pages safe.

## Isolate the work

- Use a dedicated workspace and a separate dependency store. Do not point
  agent state, browser profiles, or credential directories at the repository.
- Start from the exact base commit named by the task. Record the commit so a
  later change cannot silently alter the target.
- Avoid granting broad filesystem, network, or account permissions for a
  small task. Use the least access that lets tests run.

## Inspect before executing

- Read repository instructions and the task's checker. Note which paths may be
  changed; a checker that copies only `src/` means edits elsewhere are ignored.
- Before installing or running scripts, inspect package manifests, lockfiles,
  build hooks, and executable files. Prefer pinned public dependencies.
- Do not print environment variables, credential stores, SSH keys, browser
  cookies, or unrelated home-directory files.
- Do not run unknown binaries or paste commands from issue comments unless
  the task requires them and their effect is understood.

## Keep the result reviewable

- Change only what the task permits. Leave generated dependency folders and
  tool caches out of the submitted diff.
- Save a unified patch for review, then read it before submitting.
- If setup fails because of network, sandbox, or missing tooling, report that
  limitation instead of claiming the tests passed.
- A timeout, partial output, or killed process is not proof of success.
