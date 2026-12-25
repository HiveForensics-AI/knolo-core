# create-knolo-app

This package is `6.2.1`. Generated applications depend on `@knolo/core`
`^6.0.0` and `@knolo/cli` `^6.0.0`. Those ranges can resolve published
`@knolo/core` `6.2.7` and `@knolo/cli` `6.2.13`. This tree's CLI package file
is `6.2.13` and requires `@knolo/core` `^6.2.3` and `@knolo/exchange` `^0.1.1`. `@knolo/cli@6.2.8` has no `ask.mjs` and no `--category`. `@knolo/cli@6.2.7` does not include `knolo research verify` or `knolo exchange relay`.
npm `latest` for the CLI includes `knolo kite`. `@knolo/cli@6.2.5` does not.
This tree's core package file is `6.2.7`, which is npm `latest`.
Generated applications target the Knolo V4 TypeScript retrieval path, with the
V5 foundation available beside it. Packs are V4 by default and can be checked
with `knolo verify`. Rust and ICP stay `5.5.1`. Rust evaluates public KAR V5
and replays a KITE certificate. Python is `5.6.0` and does the same. Neither
implements composition or Cortex. ICP does not implement KAR, composition, or
Cortex.

V5 Knowledge Image inspection is available after generation with
`knolo v5 info`, `knolo v5 health`, and `knolo v5 studio`. See the
[implementation roadmap](../../docs/ROADMAP.md).

Bootstrap a new KnoLo-powered application in seconds.

Creates a Next.js app preconfigured with:

- `@knolo/core`
- `@knolo/cli`
- Knowledge folder
- Build scripts
- Example agents
- Example namespaces

---

## 🚀 Usage

```bash
npx create-knolo-app my-app
cd my-app
npm install
npm run dev
```

`npm run dev` and `npm run build` first build the pack from `docs`. To see
changes to a document in a running app, keep `npm run knolo:dev` open in a
second terminal.

---

## 📁 Generated Structure

```
my-app/
  knowledge/
  dist/
  knolo.config.ts
  package.json
  app/
```

---

## 🧠 What You Get

- Working Next.js playground
- Deterministic knowledge querying
- Agent resolution examples
- Example structured documents
- Fully local-first setup

---

## 📦 Included Scripts

```json
{
  "scripts": {
    "dev": "knolo build && next dev",
    "build": "knolo build && next build",
    "start": "next start",
    "knolo:build": "knolo build",
    "knolo:dev": "knolo dev"
  }
}
```

---

## 🔍 Example Query

```ts
query(pack, {
  namespace: 'mobile',
  q: 'react native bridge',
});
```

---

## 🤖 Agent Support

Includes example agent definitions with:

- System prompts
- Tool policies
- Routing metadata
- Patch variables

You can experiment directly in the playground UI.

---

## 🎯 Ideal For

- Building AI apps without vector DBs
- Mobile-first AI
- On-device LLM experiments
- Deterministic AI systems
- Agent routing research

---

## 🗺 Roadmap

The active roadmap is maintained in [`../../docs/ROADMAP.md`](../../docs/ROADMAP.md).
The starter currently generates the stable V4 retrieval path; V5 image
inspection can be added without changing that application behavior.

---

## 📄 License

Apache-2.0
