# Receive a draft without promoting it

A writer sends a CI guide to an editor. A reader accepts releases only from
the editor. Even the editor can send the next revision by mistake. A query
receipt kept by the reviewer tells the reader which edition was approved.

## Run both handoffs offline

Use Node 20 or 22. From the repository root, install and build once.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/exchange
node --test examples/team-receive/smoke.mjs
```

The two tests use temporary directories. The transfer uses temporary signing
keys, local directory export and import, and the
[Windows CI image and query receipt](../windows-node-ci-pack/README.md).
It opens no network listener and leaves your stores alone.

| Sent to the reader                     | Imported into cache | Can the example promote it?               |
| -------------------------------------- | ------------------- | ----------------------------------------- |
| Writer, `ci.release`                   | No                  | No                                        |
| Editor, `ci.review` or no namespace    | No                  | No                                        |
| Editor, `ci.release`, next edition     | Yes                 | No, the query receipt names another image |
| Editor, `ci.release`, reviewed edition | Yes                 | Only after separate approval in the test  |

## Check an existing configuration

Choose a policy for the **receiver**. Each file contains the value of the
`policy` field in an [Exchange config](../../packages/exchange/README.md).

- [review.json](review.json) lets the editor receive `ci.review` from
  `writer-a` and `writer-b`.
- [release.json](release.json) lets the reader receive `ci.release` only
  from `editor`.

Both accept only `knowledge-image` up to 1 MiB and keep `adopt` at `deny`.
Replace the sample sender names with principals your team trusts. Review
and keep that copy separately. Set the sender's `namespace` in
`exportExchangeDirectory` as in [smoke.mjs](smoke.mjs). An empty receiver
namespace list removes the namespace restriction.

```sh
node examples/team-receive/check.mjs examples/team-receive/release.json ./exchange.json
```

Exit 0 means the loaded policy matches. List order does not matter.
Exit 1 names differing fields, such as `receive.namespaces`. Exit 2 means
invalid input or usage. The check reads the two files without changing them.
It does not load keys, print local values or check the rest of the setup
against the preset. Protect the config itself, which may contain a token.

## Before adoption

The Exchange receipt records a transfer. The independently held query bundle
lets the reader check the cached image against the reviewed edition. Supply
that bundle from a trusted review, separately from the delivery. A receipt
cannot establish who approved it or whether a claim is true.

The example checks both receipts on the path to a fresh test store. Its
operator simulates a separate approval. Exchange itself does not require a
query bundle to adopt. Keep that check in your own promotion process.
