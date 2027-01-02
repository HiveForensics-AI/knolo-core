---
name: aspnetcore-kestrel-limits-and-httpclient
description: Harden ASP.NET Core Kestrel against Slowloris/payload exhaustion and prevent SNAT port exhaustion with IHttpClientFactory.
---
# Kestrel Hardening & Outbound Socket Management

## Network & Resource Limits
- Configure explicit Kestrel limits (`MaxRequestBodySize`, `MaxConcurrentConnections`, `MinRequestBodyDataRate`, `RequestHeadersTimeout`) and enable built-in `AddRateLimiter` middleware on public APIs.
- Never instantiate `new HttpClient()` per request (causes `TIME_WAIT` socket exhaustion); use `IHttpClientFactory` typed clients or a long-lived `SocketsHttpHandler` with `PooledConnectionLifetime = TimeSpan.FromMinutes(2)` for DNS refresh.
- Always dispose `HttpResponseMessage` and pass `HttpCompletionOption.ResponseHeadersRead` when streaming large bodies.
