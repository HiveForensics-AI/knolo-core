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
- A `docs` folder with two sample files
- Build scripts

---

## 🚀 Usage

```bash
npx create-knolo-app my-app
cd my-app
npm install
npm run knolo:build
npm run dev
```

Open http://localhost:3000 and ask about the files in `docs`. The app reads
`dist/knowledge.knolo`, so run `npm run knolo:build` again after you change a
file, or keep `npm run knolo:dev` open in a second terminal.

---

## 📁 Generated Structure

```
my-app/
  app/
    api/chat/route.js
    globals.css
    layout.js
    page.js
  docs/
    citations.md
    getting-started.md
  .gitignore
  README.md
  knolo.config.json
  next.config.mjs
  package.json
```

---

## 🧠 What You Get

- Working Next.js playground
- Deterministic knowledge querying
- Two sample documents in Markdown
- Fully local-first setup

---

## 📦 Included Scripts

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "knolo:build": "knolo build",
    "knolo:dev": "knolo dev"
  }
}
```

---

## 🔍 Example Query

```js
import { query } from '@knolo/core';
import { mountPack } from '@knolo/core/node';

const pack = await mountPack({ src: './dist/knowledge.knolo' });
const hits = query(pack, 'grounded citations', { namespace: 'docs', topK: 4 });
```

`namespace` is the `name` of a source in `knolo.config.json`.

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
