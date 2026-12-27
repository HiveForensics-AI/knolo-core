---
name: cmake-ninja-ccache-and-remote-cache
description: Accelerate C/C++ CI builds safely with Ninja, ccache base_dir/hash_dir normalization, and JOB_POOLS to stop parallel LTO links from OOMing runners.
---
# Ninja, ccache Hit Rates & Link-Memory Safety

## Speed & Memory Controls
- Wire `ccache` cleanly via `-DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache` with `CCACHE_HASHDIR=false`, `CCACHE_BASEDIR=$PWD`, and `-ffile-prefix-map=$PWD=.` so different CI workspace paths share 90%+ cache hits.
- Limit concurrent heavy link jobs in Ninja using `CMAKE_JOB_POOLS` (`link=2`) and `CMAKE_JOB_POOL_LINK=link` (plus `mold` or `lld` linker) so 32-core CI machines do not OOM during parallel debug/LTO linking.
- Run `ccache -s` in CI logs to verify cache hit rate regressions immediately.
