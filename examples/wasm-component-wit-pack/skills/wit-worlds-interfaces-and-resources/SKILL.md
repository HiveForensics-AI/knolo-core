# WIT World, Interface, and Resource Design

WIT (WebAssembly Interface Types) defines strongly typed, language-neutral APIs between host runtimes and guest components compiled from Rust, Go, Python, C/C++, or JavaScript.

## Core WIT structuring rules

- Version every package explicitly (`package acme:policy@1.0.0;`) and keep `world` definitions minimal: a `world` declares the exact set of `import`s (host capabilities granted) and `export`s (guest functions exposed) — NEVER import wide umbrella worlds (`wasi:cli/command`) into untrusted plugins when only a narrow pure-compute or single-interface world is needed!
- Use typed `result<T, E>` and `variant` enums for fallible boundaries instead of encoding errors inside raw strings or magic integer codes.
- Model host-held handles (file descriptors, HTTP streams, mounted read-only snapshots) as WIT `resource` types: guests receive opaque integer handles managed by the Component Model handle table and CANNOT forge, inspect, or outlive host ownership without calling explicit resource methods (or dropping via destructor).
