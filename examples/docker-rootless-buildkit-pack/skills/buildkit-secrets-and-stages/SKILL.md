# BuildKit Secret Mounts and Hermetic Multi-Stage Builds

Secrets passed via `ARG`, `ENV`, or copied files remain permanently recoverable from OCI image layers and history metadata even if deleted in a later `RUN` instruction.

## Safe secret handling during builds

- Always pass private registry tokens, SSH keys, or netrc files using BuildKit ephemeral mounts (`RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci`) or `--mount=type=ssh`; BuildKit mounts secrets on tmpfs during that single `RUN` step and never commits them to any layer.
- Audit Dockerfiles in CI to fail builds containing `ARG *TOKEN*`, `ARG *SECRET*`, `ENV *KEY*`, or unignored `.env` files (maintain a strict `.dockerignore` excluding `.git`, `.env*`, `node_modules`, and local keys).

## Minimal runtime stages

- Separate build toolchains (`golang`, `rustc`, `gcc`, `npm`) into a builder stage and copy ONLY compiled artifacts and minimal runtime assets into a distroless, `scratch`, or stripped minimal base image.
- Pass `--chown=65532:65532` on `COPY --from=builder` so application binaries are owned by root or read-only non-root without making the app directory writable by the runtime UID.
