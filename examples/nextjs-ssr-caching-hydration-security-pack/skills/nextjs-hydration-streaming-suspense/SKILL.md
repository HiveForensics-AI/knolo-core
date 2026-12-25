---
name: nextjs-hydration-streaming-suspense
description: Avoiding SSR/client hydration mismatches from Date.now()/locale/window checks and isolating slow Server Components with Suspense.
---

# Next.js Deterministic Hydration, Error Boundaries & Streaming Suspense

## Rendering Stability
- Keep initial render output identical between server and client: avoid unseeded `Math.random()`, unformatted `new Date().toLocaleString()`, or `typeof window` branches during initial render; defer client-only formatting into `useEffect` or explicit timezone props.
- Wrap slow dynamic Server Components in `<Suspense>` + route `error.tsx` boundaries so one slow backend query does not block TTFB for the entire page shell.
