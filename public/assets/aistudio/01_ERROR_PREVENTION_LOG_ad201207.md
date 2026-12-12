# 01_ERROR_PREVENTION_LOG: TidyBoxHub Zero-Error Log

| # | Date | Error / Vulnerability | Root Cause | Engineering Prevention Rule |
|---|---|---|---|---|
| 1 | 2026-12-11 | Memory Leak on Large Scans | Unbound file streams | Enforce Kotlin Coroutines `use` / `try-finally` stream scoping |
| 2 | 2026-12-11 | NDK 16KB Alignment Fault | Default 4KB page alignment | Add `-z max-page-size=16384` to Rust/NDK CFLAGS |
