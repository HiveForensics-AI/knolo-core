# OCI Digest Pinning and BuildKit Attestations

Mutable image tags such as `:latest` or `:22-alpine` can change silently between builds, breaking reproducibility and opening supply-chain substitution vectors.

## Immutable base image references

- Pin every `FROM` instruction to a full SHA-256 manifest digest (`FROM node:22.20.0-alpine@sha256:...`) so BuildKit verifies content identity on every pull.
- Pin third-party GitHub Actions and BuildKit frontends (`# syntax=docker/dockerfile:1.10`) and enforce digest-only pulls in production deployment manifests.

## Generating and verifying provenance + SBOM attestations

- Enable BuildKit attestations during CI image builds (`docker buildx build --provenance=mode=max --sbom=true --push ...`) so in-toto SLSA provenance and SPDX SBOMs are attached as OCI referrer/index manifests alongside the image digest.
- Sign the pushed image digest (never the mutable tag) using keyless or KMS-backed `cosign sign` and enforce signature + provenance policy at admission time before scheduling workloads.
