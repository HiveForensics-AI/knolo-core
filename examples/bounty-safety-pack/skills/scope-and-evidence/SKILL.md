# Scope and evidence for bounty submissions

The goal is a small, verifiable contribution that matches the written terms.

## Before editing

- Restate the acceptance criteria as observable checks: inputs, outputs, exact
  error messages, unchanged behavior, and files allowed to change.
- Run the existing test suite and the task checker before changing anything.
  Save the baseline failure. Distinguish a missing feature from a broken
  environment.
- Identify work that is explicitly out of scope. Do not implement unrelated
  roadmap items to make a patch look larger.

## While implementing

- Make the smallest coherent change that satisfies the contract.
- Preserve existing public behavior unless the task requires a change.
- Do not edit acceptance tests, hidden-test guesses, checker files, or
  fixtures to manufacture a pass. Test additions belong only where the task
  asks for them.
- Check boundary cases implied by the wording: empty input, missing values,
  duplicate occurrences, case sensitivity, order, defaults, and error text.
- Respect the repository license and contribution rules. Disclose AI
  assistance when the repository or task requires it.

## Before claiming success

- Run the full regression suite and every public task check again after the
  final edit.
- Report exact commands and counts: passed, failed, skipped. Quote relevant
  output for any manual checks.
- State what was not verified. Passing visible tests can earn zero if hidden
  tests differ or another submission scores higher.
- Never describe a local patch as paid, merged, or accepted until the
  maintainer and payment record confirm it.
