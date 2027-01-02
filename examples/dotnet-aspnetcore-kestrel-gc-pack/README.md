# ASP.NET Core Kestrel Connection Limits, Server GC & Async ThreadPool Starvation Knowledge Pack

High-throughput .NET backend engineering patterns for Kestrel limits, eliminating sync-over-async deadlocks, IHttpClientFactory socket safety, and container GC tuning.

## Included Skills
- `aspnetcore-async-all-the-way-and-cancellation` - Eliminating Sync-over-Async Starvation & Propagating CancellationToken
- `aspnetcore-kestrel-limits-and-httpclient` - Kestrel Body/Rate Limits, IHttpClientFactory & Pooled SocketsHttpHandler
- `dotnet-container-server-gc-and-diagnostics` - Container Server GC, DATAS Memory Limits & Allocation Profiling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 96df5baa7e6cfc3b9f41f6a0a45fa1c1550b8eb8d7a5c29d5dd58f46ca4faf37`)
- Verified `stateRoot`: `sha256-e8fdab9c924e808949c70c038a76467e120be793263f7740c98f438758ce40d5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dotnet-aspnetcore-kestrel-gc-pack/build.mjs
node examples/dotnet-aspnetcore-kestrel-gc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
