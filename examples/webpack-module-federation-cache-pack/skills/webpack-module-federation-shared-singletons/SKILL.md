---
name: webpack-module-federation-shared-singletons
description: Prevent duplicate React runtime crashes and broken micro-frontends in Webpack Module Federation with singleton shared configs and error boundaries.
---
# Webpack Module Federation Singleton & Resilience Rules

## Micro-Frontend Contracts
- Always mark stateful host libraries (`react`, `react-dom`, router, auth context) in `webpack` `ModuleFederationPlugin` `shared` config as `{ singleton: true, requiredVersion: deps.react }` so remotes never load a second React instance and break hooks.
- Bootstrap host entrypoints asynchronously (`import('./bootstrap')`) so Module Federation finishes shared-scope negotiation before evaluating app modules.
- Wrap every federated remote mount in a React Error Boundary + timeout loader so an offline remote `remoteEntry.js` degrades gracefully instead of crashing the host shell.
