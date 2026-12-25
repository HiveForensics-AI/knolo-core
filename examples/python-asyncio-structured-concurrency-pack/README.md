# Python Asyncio TaskGroup, Blocking Isolation & Memory Hygiene Knowledge Pack

Apache-2.0 Python async backend pack for asyncio.TaskGroup structured concurrency, strong task references, asyncio.to_thread offloading, and graceful cancellation.

## Included Skills
- `python-asyncio-taskgroup-refs` - Python asyncio.TaskGroup & StrongTaskReference Garbage-Collection Safety
- `python-asyncio-blocking-offload` - Python Asyncio Blocking Isolation, to_thread & Bounded Semaphores
- `python-asyncio-timeouts-clients` - Python asyncio.timeout(), Shared httpx/aiohttp Sessions & Shutdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 55b584b7f1c02cd04c1d21113f7f7981ca55aa6c31fe27d03afd44686fc81ce1`)
- Verified `stateRoot`: `sha256-e19c27a30663a7eca4bc7edf5d3d360ebdfbbeab65e25810aacecabeefc8c711`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/python-asyncio-structured-concurrency-pack/build.mjs
node examples/python-asyncio-structured-concurrency-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
