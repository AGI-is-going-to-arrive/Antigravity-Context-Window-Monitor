# Monitor resource use

This branch targets the App Sidecar and IDE in v2.0.1. The storage format,
polling schedule, RPCs, UI clients and installation procedure stay the same.
A normal build reads a checked-in Rust module and uses Node built-ins.
There is no separate service, native addon, setup download or background
worker. The numeric module runs on the polling thread.

## Where the work happens

- `native/monitor.rs` implements stable timeline ordering, prefix search for
  the first qualifying call, overlap and timestamp joins, and a single pass
  over Live statistics. It uses `no_std` and has no imports. The host supplies
  numbers and batch-local IDs. It handles locale-sensitive ties, pricing,
  account visibility, masking, rendering and storage.
- `src/core/native-monitor.ts` loads one instance lazily. The first 64 KiB
  page holds the stack and static data. Scratch grows on demand by whole
  pages up to 4 MiB and stays allocated for the instance lifetime. Host
  objects, ID maps and returned arrays are separate from this bound. Small
  inputs use TypeScript. Reentrant calls, unavailable WebAssembly, traps,
  incompatible indices, excessive hash probes and oversized requests take
  the TypeScript path. An unsuccessful batch never publishes partial output.
- `src/gm` shares repeated tables within a detached read-only conversation.
  Mutable callers still get separate tables. Equality compares content
  without stringifying the same table once per row. Privacy projections
  have separate per-render maps. They are discarded after use.
- Ledger indexes live for a synchronous operation. Quota replay is scoped
  to an estimator and catalog revision. It compares the actual accounts,
  model groups, resets, prices, call fields and ordering. The input snapshot
  is limited to 160,000 scalar fields and 1,500,000 string code units.
  Unusual inputs take the full observation path. Time, pending expiry and
  heartbeat updates still reach the estimator on every replay.
- Durable reads reuse internally detached, frozen data. A flush only copies
  the local telemetry fields in its write set. Unchanged telemetry comes
  from the latest verified generation under lock. Legacy merges and reloads
  keep their complete private copies. The projection digest reuses at most
  512 short encoded field names during one calculation. Private projections
  preserve repeated tables after validating the original input. Verified
  conversation shards can share equal adjacent tables in memory. Publication
  still uses the original locks, checksums, readback, rollback and sync
  barriers. The repeated tables remain expanded on disk for compatibility.
  Large files can still be expensive to read or publish.
- Compact displays request only the primary metrics and the relevant
  session price. History and reports retain the full calculations. Turn
  diagnostics materialize only the visible tail while counting all turns.

## Maintaining the numeric module

Ordinary Node builds require no Rust toolchain. When editing the kernel use
Rust 1.100.1 with the `wasm32-unknown-unknown` target and Node 24.24.0 for
the reproducible image. No Cargo dependency or WASI runtime is needed.

```sh
rustfmt --edition 2021 --check native/monitor.rs
test_dir=$(mktemp -d)
rustc --edition=2021 --test -Dwarnings native/monitor.rs -o "$test_dir/tests"
"$test_dir/tests"
node scripts/build-monitor-core.mjs
node scripts/build-monitor-core.mjs --check
```

Review the source and generated `src/core/monitor-wasm.generated.ts`
together. The builder checks the import table, initial memory and ABI.
The tests check its digest, bounds, reference behavior, missing runtime,
memory denial and growth. For a new operation, extend the operation IDs,
validate the word counts in Rust and the host, and include differential
tests for the scalar and accelerated paths. No host object or string should
escape into scratch memory.

## End-to-end checks

Use an isolated profile and synthetic data for local testing.

```sh
npm ci
npm run typecheck
npm run typecheck:client
npm run typecheck:tests
npm test
npm run test:integration
npm run gate:ast
npm run gate:tos
npm run package
node scripts/package-app-plugin.mjs --require-all
npm run test:dist
```

The repository's distribution tests need their usual history, App CLI
and Node compatibility runtime. Compare `dist-stage/client` byte for byte
against the release built with the same toolchain.

## Offline resource comparison

Use a clean source export of tag `v2.0.1` as `$BASE`. Prepare dependencies
and generated clients in both trees. Run the following from this branch.

```sh
node scripts/benchmark-monitor.mjs "$BASE"
node scripts/benchmark-resources.mjs "$BASE" 5 > resources.jsonl
node scripts/benchmark-resources.mjs "$BASE" 3 hostIdle,hostPanel,repeat
node --expose-gc --max-old-space-size=512 scripts/benchmark-resources.mjs --soak "$BASE" 180 > base.jsonl
node --expose-gc --max-old-space-size=512 scripts/benchmark-resources.mjs --soak . 180 > current.jsonl
node --expose-gc --max-old-space-size=96 scripts/benchmark-resources.mjs --soak . 180 fallback > fallback.jsonl
node scripts/benchmark-resources.mjs --check-soak base.jsonl current.jsonl
node scripts/benchmark-resources.mjs --check-soak base.jsonl fallback.jsonl
```

Each comparison uses separate Node processes in alternating order. The
harness asserts matching output hashes for every pair before publishing
medians and individual samples. It replaces external RPC and host services
with fixtures, pins time and display salts, and uses disposable directories.
It checks four complete HTML renderings, including masked and unmasked
views. Commit cases use the filesystem and verify the result with the other
build. The repeat case also requires zero file publications. Reopen starts
from a generation written by the reference build.

| Metric | Scope |
| --- | --- |
| `wallMs` and `cpuMs` | Timed operation after setup, before comparison and forced collection. CPU includes user and system time. |
| `peakKiB` | Process high-water RSS through the operation, including startup and fixture preparation. |
| `allocBytes` | Cumulative V8 allocation estimate from GC traces. Invalid counters yield `null`. |
| `autoCollections` | Observed collections between forced GCs, excluding the final forced collection. |
| `retainedDelta` | Change in used JS heap after forced GC. A negative delta is possible. |
| `publications` and `publishedBytes` | Successful atomic file replacements and their lengths, excluding lock traffic and physical device overhead. |

`hostIdle` runs 32 polls with the writer drained at each 15-second gap.
`hostBatch` drains once after the loop. `quotaLoop` advances 120 consecutive
readings by five seconds each after warmup. The auxiliary panels use fixture
snapshots. The full panel and tracked cases use the real metadata tracker. Some cases
deliberately stress a single algorithm, such as many calls sharing an
execution or the same step table.

The soak advances the clock through a day boundary. Each of 180 blocks
records 32 polls, process CPU, post-GC heap, sampled RSS and hashes. Compare
`polls`, `hash`, `storageHash`, `publications` and `publishedBytes` at every
block. The storage hash covers the relative paths and final bytes of touched
files in a temporary fixture with a fixed synthetic installation key.
Elapsed real time is shorter than the simulated day. Neither test includes
a live model, network delays, a real user profile or the host's renderer
process. A speedup in one task does not establish an app-wide multiplier.
