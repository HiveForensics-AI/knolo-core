# Ensembles, Decoupled Models & Shared Memory Hygiene

## Avoiding Serialization Bottlenecks
- Use Triton Ensemble pipelines or Business Logic Scripting (BLS) with `decoupled: true` for streaming token generation rather than round-tripping intermediate tensors over HTTP/gRPC between microservices.
- When co-locating a client and Triton on the same host, use System Shared Memory or CUDA Shared Memory (`cudaIpcMemHandle`) to avoid copying large image/embedding buffers across sockets.
- Validate explicit `version_policy` (`specific { versions: [2] }`) in production so accidental uploads to the model repository directory never silently swap serving weights.
