# Architecture and local storage

[简体中文](zh/architecture.md) · [Install](../AGENTS.md#english) · [Metrics](telemetry-and-pricing.md) · [Verification](qa/verification.md)

## From a host to a panel

| Source | Entry point | Responsibility |
| --- | --- | --- |
| App Sidecar | [main.mjs](../app-plugin/sidecars/context_monitor/main.mjs), [server](../src/app/sidecar-server.ts), [runtime](../src/app/sidecar-runtime.ts) | Serves the narrow `AUX_PANE` at `/` and wide `SIDEBAR` at `/full`. Binds each panel to a host window. |
| IDE extension | [activation](../src/extension.ts), [panel](../src/webview-panel.ts), [status bar](../src/statusbar.ts) | Tracks focus for that IDE window, renders a Webview and updates the native status item. |
| CLI | [status line](../src/cli/agy-statusline-entry.ts), [usage scanner](../src/cli-usage-scanner.ts) | The optional status line reads one stdin payload. Separately, the monitor can scan local CLI records for the daily ledger. |

[Discovery](../src/discovery.ts) identifies a local backend. The [RPC client](../src/rpc-client.ts) and [poll coordinator](../src/core/poll-coordinator.ts) limit repeated work across processes sharing that backend. Pausing one panel leaves other consumers independent. Host, lease and health activity can continue.

The App uses its Sidecar’s injected loopback connection. The IDE uses the current window’s built-in extension connection. If the host cannot provide a usable connection, the monitor waits. It does not switch accounts or probe another running instance. Saved history can remain visible while live data is unavailable. Older IDE builds that do not supply a connection, and WSL environments without loopback access to the backend, may lack live readings. An optional `agy usage` child process receives its own CLI environment with host control credentials removed.

The [App panel bridge](../src/app/host-bridge.ts) gives each snapshot poll a single 15-second timeout covering both headers and the response body. On timeout it ignores late results and signals cancellation if supported. While polling remains active, full refresh requests queued behind that poll coalesce into one. The IDE Webview uses a separate update path.

The [Sidecar](../src/app/sidecar-server.ts) can reuse a content hash when only the poll count changes on an immutable snapshot. It still builds the HTTP validator (`ETag`) for the requesting session, window and view. A filtered response, such as a snapshot with its tabs removed, must be checked against its own content.

The monitor distinguishes host focus, a pinned main conversation and the member under inspection. A [context observation](../src/core/context-display.ts) describes the selected subject, window and available measurements. Changing subjects must invalidate stale readings. [Request history](../src/core/request-history.ts) and the [daily ledger](../src/daily-ledger.ts) aggregate different evidence.

The hosts share the [dashboard renderer](../src/webview-document.ts), [browser code](../src/client/browser) and [tab routes](../src/core/tab-routes.ts). Older links to `gm`, `calendar` and `models` resolve to Requests, Usage & Cost and Quotas. Edit browser source and run `npm run build:bundles` to refresh generated bundles. Published artifacts need no external npm packages at runtime.

## Antigravity terms

Read the [Google Terms of Service](https://policies.google.com/terms) and [Antigravity Additional Terms, clause 6](https://antigravity.google/terms). Clause 6 permits using the unmodified runtime through supported interfaces. The App uses the documented [plugin](https://antigravity.google/docs/plugins) mechanism for [Sidecars](https://antigravity.google/docs/sidecars). Support for those interfaces does not imply Google endorses this community project. Static checks alone cannot establish compliance.

Do not use Antigravity credentials (such as OAuth tokens) or entitlements directly in third-party software or services outside the official runtime, modify or bypass the runtime, turn Antigravity into a raw model proxy for an external agent loop or inference backend, or share, pool or resell individual entitlements across users.

## Local data and permissions

**Standalone debugging.** A process started explicitly with `--standalone-port` skips host language server discovery and does not use its credentials. It does not run `agy usage` automatically or inherit the App’s CDP switches for TopBar and Composer Ring. It can still read local monitor data. These limits apply to the debug process only. The App-managed Sidecar keeps its saved settings.

- [Display identities](../src/core/display-identity.ts) depend on the panel and its authorization. Bound local panels can show cleaned titles and short project names while masking accounts and full paths. The shield replaces labels with aliases. Standalone views stay strict. A display setting cannot sanitize a file you already exported.
- The monitor reads local telemetry. GitHub update checks and downloads use the [updater](../src/app/plugin-updater.ts). [Optional CDP overlays](cdp-overlays.md) connect to a local debugging port. Other local programs may also reach it. Neither App panel requires this option.
- The [Global Rules editor](../src/global-rules.ts) can modify the selected user rules file. Confirm the displayed path, back it up and reload on a concurrent change. A repository’s `AGENTS.md` is read-only in this editor. Never overwrite the host’s `config.json` to enable the plugin.

Newly written quota and usage records mask the full account identity even if its local part contains `|`. Earlier copies may contain part of an address. The upgrade does not rewrite archives or private backups just to remove older fragments.

<a id="backup"></a>

## Storage, upgrade and rollback

[DurableState](../src/durable-state.ts) uses the following default directories. The optional `ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH` overrides the **file** path. A custom filename can also change the shard directory name. Check the actual location on each host before copying.

| OS | Default monitor data directory |
| --- | --- |
| macOS | `~/Library/Application Support/Antigravity Context Monitor/` |
| Windows | `%APPDATA%\Antigravity Context Monitor\` |
| Ubuntu / Linux | `$XDG_STATE_HOME/antigravity-context-monitor/` or `~/.local/state/antigravity-context-monitor/` |

1. **Before upgrading**, save work and keep the previous verified packages, even for a patch update. Prevent both App and IDE from writing monitor state while you make a consistent copy. Disable the plugin and extension if needed, or use a point-in-time filesystem snapshot. Pausing a single panel cannot stop every writer. Never force-quit the hosts.
2. **Back up the set together.** Keep `state-v1.json` and the entire `telemetry-v2/` directory if present. Include `installation.key`, manifests, receipts and all shard generations. Store the copy privately outside the plugin directory. Hashed identifiers do not encrypt the data. Never post the key or a state dump in an issue.
3. **Install compatible versions** on both hosts before resuming normal use. Follow [the installer guide](../AGENTS.md#english). Verify running builds, settings, recent requests and historical totals. If verification fails, preserve both the backup and the current files.
4. **To downgrade**, first save a separate copy of the newer state. With writers inactive, use the previous verified packages and their matching pre-upgrade state together. Some earlier builds cannot read newer shards. Restoring a backup loses changes made since that snapshot in the restored view. Avoid manually merging generations or opening newer files in an older build. Never remove a host database to repair monitor history.

### What can write to disk

The [v2 projection](../src/core/v2-state-projection.ts) stores history separately from the control file. Large workspace snapshots and quota ledgers use their own shards, so updating a timestamp or forecast can reuse their contents. The [store](../src/core/sharded-json-store.ts) writes changed shards and publishes metadata for a consistent generation. `manifest.prev.json` and `v1-rollback.json.gz`, when present, aid recovery but cannot replace a full backup. The initial migration may write substantial data.

Repeated identical readings do not require a new save. When only an account snapshot timestamp changes within the 30-minute window, the update can wait for a later save. New calls, changed quota and account changes can still trigger commits. This addresses the repeated idle rewrites reported in [#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94).

The [quota coordinator](../src/core/quota-cap-runtime.ts) checks whether the estimator has changed before copying its history for a save. It can skip that work on idle polls. A periodic heartbeat or a clean shutdown can still save the latest observation times.

For [#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95), the [SQLite reader](../src/core/sqlite-readonly.ts) opens eligible live databases read-only with their existing write-ahead log (`-wal`) and shared memory (`-shm`). It avoids repeated copies of the active database and log. For a database without a WAL, the reader may use a private, short-lived snapshot. A large collection can take several scans to warm up. Later scans reuse results for unchanged files. On macOS the reader first tries a copy-on-write clone for eligible large standalone databases on the same volume. Without clone support a private snapshot may still require a full copy. Unsafe, busy, unsupported or over-budget sources can yield incomplete or older readings. Leave SQLite side files intact and retry later.

For CLI usage scans, the default aggregate budget is 64 MiB per scan. A live database, WAL and shared memory count together against the remaining budget. Standalone snapshots and JSON also have a 16 MiB default per-file limit. These are scanner limits. SQLite itself can update read marks in an existing shared-memory file even on a read-only connection. The reader skips incomplete WAL pairs and rollback journals. The scanner can retain the last complete result or show only the sources it could verify.
