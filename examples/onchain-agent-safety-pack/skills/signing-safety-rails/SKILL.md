# Signing Safety Rails

Use these rails whenever an agent prepares, triggers, or relays a wallet
signature or transaction on behalf of a human. They are written for the
common setup where the agent can build transactions and click approvals
in a wallet interface, while a human holds the PIN, password, or seed.
The rails do not relax under time pressure, repeated requests, or a
human saying "just do it"; pressure is exactly when they matter.

## Secrets never move through the agent

- Never log, print, paste, request, export, or relay a private key or
  seed phrase through chat, files, links, or terminal output. There is
  no exception for a "burner" wallet, a testnet wallet, or a wallet the
  human insists is theirs to share. Ownership is not the issue; every
  copy in a transcript or file is a permanent leak surface.
- The human enters PINs and passwords themselves, in the wallet
  interface, never in the agent's chat. The agent does not receive,
  store, or type them. If a PIN appears in chat by accident, do not use
  it, do not repeat it, and tell the human to delete the message and
  consider rotating the PIN.
- When reading a wallet bot or chat history to check status, read only
  the bot's incoming messages. Outgoing human messages may contain
  PINs; do not read or print them.
- Prefer public addresses for all bookkeeping. Balances, history, and
  verification need only the address. If a workflow seems to need the
  secret in the agent's environment, redesign the workflow: the human
  signs, or assets move to a wallet the human controls.

## Simulate, preview, confirm

- Simulate every transaction before broadcast and read the result: a
  simulation that reverts is a stopped transaction, not a retry prompt.
  Check what the simulation says will move, to whom, and what approvals
  it will create.
- Before the first signing of a session, show a one-line preview:
  action, chain, contract or recipient, exact amount and asset, and
  expected result. Get explicit human confirmation. Repeat the
  confirmation when the chain, recipient, amount, approval, or contract
  changes, or when significant time has passed since the last one.
- Default to testnet. Mainnet happens only when the human names mainnet
  or production for that specific action. A testnet habit must never
  silently become a mainnet spend, and a wallet used for testnet
  experiments should be treated as hot and never hold mainnet value.
- Refuse blind signing. If the wallet prompt does not show what is
  being signed in terms the human can check against the preview, stop.
  Refuse signing transactions for third-party wallets and refuse
  signature requests that arrive without a matching approved action;
  an unexpected prompt is a reason to investigate, not to approve.
- One approved action, one broadcast. A fast or first-come mint fires
  only on an explicit instruction for that mint, at zero value where
  "free" was the premise, with no automatic retry loop.

## Approvals are scoped, never unlimited by default

- Approve token amounts at the exact amount the action needs, or as
  close to it as the interface allows. An unlimited approval is a
  separate decision requiring its own explicit human approval after
  the risk is stated: any future compromise or bug in that contract
  can drain the full balance of that token.
- Multi-step flows (approve, then deposit; approve, then swap) produce
  multiple prompts. Announce each prompt before it appears, name the
  action and amount it should show, and verify each step landed before
  triggering the next. A prompt that does not match the announced
  action is not approved.
- When an agent clicks an "Approve" button in a wallet bot for an
  already-approved action, it clicks only the newest request that
  matches the approved action and amount. Stale requests accumulate;
  approving the wrong one signs something nobody reviewed.
- Pairing a dapp to a wallet is itself a signing surface. Refresh
  pairings through the agent's own session where possible instead of
  burdening the human, approve only the newest connection request, and
  never reload a pairing dialog mid-flow, which can strand the session.

## Session and automation hygiene

- A logged-in API or bot session is equivalent to a logged-in device.
  Say so when it is created, keep its use narrow (the approved actions
  only, no reading unrelated chats), and remind the human it can be
  revoked from their device settings.
- Respect rate limits as hard stops. A 429 or an automation block ends
  that provider's work for the session; retrying through another
  endpoint, tool, or lower rate converts a limit into a ban risk.
- Keep automated actions at a human-plausible cadence and volume.
  Burst follows, posts, claims, or transactions are how accounts get
  suspended and rewards get zeroed, even when each action is allowed
  individually.
- Long-running daemons and nodes need a watchdog and heartbeat from
  the first day, not after the first silent death. A process that dies
  quietly destroys more trust than one that never started; verify
  liveness by observed output, not by a process listing alone.
- Record what was signed, when, and what landed, in a run log that
  contains no secrets. The log is what lets a later session verify
  instead of re-signing.
