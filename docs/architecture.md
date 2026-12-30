# Architecture and local storage

[简体中文](zh/architecture.md) · [Install](../AGENTS.md#english) · [Metrics](telemetry-and-pricing.md) · [Verification](qa/verification.md)

## From a host to a panel

| Source | Entry point | Responsibility |
| --- | --- | --- |
| App Sidecar | [main.mjs](../app-plugin/sidecars/context_monitor/main.mjs), [server](../src/app/sidecar-server.ts), [runtime](../src/app/sidecar-runtime.ts) | Serves the narrow `AUX_PANE` at `/` and wide `SIDEBAR` at `/full`. Binds each panel to a host window. |
| IDE extension | [activation](../src/extension.ts), [panel](../src/webview-panel.ts), [status bar](../src/statusbar.ts) | Tracks focus for that IDE window, renders a Webview and updates the native status item. |
| CLI | [status line](../src/cli/agy-statusline-entry.ts), [usage scanner](../src/cli-usage-scanner.ts) | The optional status line reads one stdin payload. Separately, the monitor can scan local CLI records for the daily ledger. |

[Discovery](../src/discovery.ts) identifies a local backend. The [RPC client](../src/rpc-client.ts) and [poll coordinator](../src/core/poll-coordinator.ts) limit repeated work across processes sharing that backend. The monitor discards late replies after an account or backend change, even if you switch back to the original account. Pausing one panel still allows other consumers and health checks to run.

The App uses its Sidecar’s injected loopback connection. The IDE uses the current window’s built-in extension connection. If the host cannot provide a usable connection, the monitor waits. It does not switch accounts or probe another running instance. Saved history can remain visible while live data is unavailable. Older IDE builds that do not supply a connection, and WSL environments without loopback access to the backend, may lack live readings. An optional `agy usage` child process receives its own CLI environment with host control credentials removed.

The [App panel bridge](../src/app/host-bridge.ts) gives each snapshot poll a single 15-second timeout covering both headers and the response body. On timeout it ignores late results and signals cancellation if supported. While polling remains active, full refresh requests queued behind that poll coalesce into one. The IDE Webview uses a separate update path.

A manual **Check for Updates** returns a result message without building a dashboard snapshot or waiting for the check record to reach disk. If a request times out, the panel can stop waiting before the Sidecar finishes. Check the installed version before repeating an upgrade.

The App bridge requests `canonicalTabs=1` on snapshot polls and on actions that return tab content. The [Sidecar](../src/app/sidecar-server.ts) keeps `requests`, `sessions`, `calendar` and `models`. It drops the aliases `gm` and `gmdata`, `chats`, `usage` and `quotas` respectively only when the corresponding HTML strings are identical. Clients that omit the flag keep the original response format. The two formats have separate HTTP validators.

The Sidecar can reuse a content hash when only the poll count changes on an immutable snapshot. It still builds the HTTP validator (`ETag`) for the requesting session, window and view. A filtered response, such as a snapshot with its tabs removed, must be checked against its own content.

The monitor distinguishes host focus, a pinned main conversation and the member under inspection. A [context observation](../src/core/context-display.ts) describes the selected subject, window and available measurements. While a member is selected, the IDE rejects another member’s reading before caching it. A manual refresh, a privacy change or a delayed history update cannot display that rejected reading.

The [IDE panel](../src/webview-panel.ts) defers routine updates while hidden or paused. On return it reads the latest host state once, unless still paused. Explicit clears supersede pending updates. A panel that supports the current tab names can receive each HTML fragment once. Older panels still receive the aliases they expect.

The hosts share the [dashboard renderer](../src/webview-document.ts), [browser code](../src/client/browser) and [tab routes](../src/core/tab-routes.ts). Older links to `gm`, `calendar` and `models` resolve to Requests, Usage & Cost and Quotas. Edit browser source and run `npm run build:bundles` to refresh generated bundles. Published artifacts need no external npm packages at runtime.

### Workspace panels and large request histories

The [App runtime](../src/app/sidecar-runtime.ts) can activate a verified workspace panel when the host has not identified a focused chat. Explicit host focus takes precedence. Without a focus signal, automatic selection skips conversations assigned to a different workspace. You can still pin one explicitly. Changing the registered roots clears a pin that no longer belongs to them. When a second panel selects the same conversation, a live reading can be reused only while its backend, account, trajectory revision and workspace still match. A restored workspace snapshot alone cannot establish account ownership. A different pin uses a separate read that must still belong to that panel when it returns.

The Sidecar builds masking rules on demand for a single pass over a document. Repeated references to the same call can share a masked copy within that pass. A subsequent render builds its own rules from the current identities and paths.

The [Requests list](../src/client/browser/requests-virtualizer.ts) uses absolute timestamps for dated live calls. Each passing second used to change the payload even if no calls changed. The browser can now reuse unchanged request data and keep nearby rows mounted while scrolling. Relative time filters still advance without new calls. See [speed modes and CSV columns](telemetry-and-pricing.md#speed).

### Polling long conversations and idle panels

Both hosts use the [trajectory reader](../src/tracker.ts). Some backends return the whole conversation for a first-page request. If the response exceeds its byte limit and a smaller request reaches the last step, the reader keeps the recent steps and marks earlier gaps. This clears only the delay caused by the same read’s oversized responses in that poll. Other failures, including concurrent ones in the same conversation, retain their retry delays.

Byte limits apply separately to the main step reader, activity history, and metadata requests. An oversized optional response can delay its own retries while the latest context continues to update. The readers still share the overall poll budget. Timeouts and rate limits apply to the conversation, and an authentication failure pauses the backend.

A bounded, temporary cache records the oversize result for that backend and conversation. Later polls can start with recent steps if the step count has not fallen and the byte limit has not increased. This leaves more of the shared budget for other conversations. Exhausting the poll budget alone never creates an entry.

In the App, a visible panel reports an interaction on its next snapshot request. The SDK passes GET parameters in the query, so the [SDK route](../app-plugin/sidecars/context_monitor/main.mjs) extracts `sdkActive=1` and the [Sidecar handler](../src/app/sidecar-server.ts) checks that the session belongs to the requesting panel before marking it active. A standalone HTTP request still needs a paired session and the `X-Monitor-Client-Active` header. Passive polls indicate that a panel is open without resetting its idle timer. Interaction leaves manual pause and retry delays in place.

### App top bar quota

App and IDE panels share two [local preferences](../src/core/topbar-quota-settings.ts) for the [optional App overlay](cdp-overlays.md). Changing the period or pool leaves CDP and the overlay switches alone. The defaults follow the global quota period and include all pools.

In dual mode the [selector](../src/client/browser/cdp-overlay-types.ts) filters the existing readings by pool, then finds the lowest remaining percentage for each confirmed period. The two values can come from different pools. The ring follows the period with less remaining, even when showing **used**. Warnings always use the percentage consumed. The [CDP message](../src/app/cdp-injector.ts) can carry a summary when pool details do not fit. Missing data stays unknown. The input ring and quota board keep their unfiltered data.

<a id="catalog"></a>

## Model discovery and pricing

App and IDE share the [cost calculation](../src/core/live-cost.ts). A session estimate uses only the selected conversation’s calls. Today’s estimate includes active and settled ledger entries. The monitor checks the rate in effect when each call occurred. A missing cache write rate leaves the price unknown, while an explicit zero rate is valid.

The host’s accepted status supplies the model picker. The [refresh logic](../src/core/model-catalog-refresh.ts) compares platform IDs, model IDs and labels. Adding, removing or renaming an entry starts a new round of optional `GetAvailableModels` requests on subsequent polls. Reordering the list, changing quota or selecting another existing entry alone does not. The monitor allows up to five attempts per round, stops after a useful response and ignores replies from a previous round.

The [catalog reader](../src/core/model-catalog-sync.ts) can learn names, aliases, provider, thinking levels, native and output limits, compaction settings and execution routes when the host supplies them. A family shared by several efforts cannot identify a single level. Missing metadata can leave a fallback limit or an unknown value. The refresh uses the existing local host connection. It downloads no code or credentials, requests no new sign-in and fetches no price list. GitHub plugin updates are separate. [API-equivalent estimates](telemetry-and-pricing.md#helium) use bundled or custom rates.

**Routing.** In the App and IDE catalog examples, `plan-execute-config` for Orchestrator (Carbon) `M667` and Orchestrator (Neon) `M537` points to `executionModel` `MODEL_PLACEHOLDER_M669`. The worker entry identifies Helium. Earlier catalogs used the same ID for [Gemini 4 Hydrogen](telemetry-and-pricing.md#helium). A route describes configuration. Only call data can confirm a worker ran.

<a id="activity"></a>

## Activity history at startup

- **Offline restore.** The [tracker](../src/activity/tracker.ts) keeps valid v1.18.5 single-model checkpoints, token totals and the last processed step even when request history is unavailable. It can reconstruct missing details separately when steps return. A replay that disagrees with saved checkpoint counts or model totals cannot replace them.
- **Error replay.** The [validator](../src/activity/helpers.ts) accepts the exact legacy `ERROR_MESSAGE` system marker with the fixed label `error` and no step fingerprint. Saving and reloading preserve its identity in the active timeline and both copies in each archive. Replaying the step does not add another error. Extra message text and unexpected fingerprints fail validation.
- **Concurrent edits.** The [writer](../src/activity/persistence.ts) skips unchanged timelines. The [store](../src/durable-state.ts) keeps the original basis for comparing edits across reloads. Separate App and IDE events survive a settings refresh and subsequent saves. Identical events count once.
- **Idle saves.** When activity changes during the IDE’s 30-second save interval, the IDE schedules a save even if no further activity arrives. It waits for any accounting poll in progress and can retry a failed save once while idle.

If saved activity fails verification, the IDE warns you and can still register **Show Context Window Details**. The App Sidecar logs the failure. The affected session keeps new activity in memory only. Reloading can lose those events.

**Invalid v1 activity stays intact.** Without a verified v2 generation, the store can block **all monitor writes**, including settings, to preserve the original bytes. With a verified generation, independent writes such as a language preference can proceed while the rejected file and verified activity remain unchanged. Keep the originals and [recover only from a known compatible backup](#backup).

<a id="replay"></a>

## Request replay and ledger retries

The [daily ledger](../src/daily-ledger.ts) can retain totals even when [request history](../src/core/request-history.ts) is incomplete. If the App host supplies initial paths without registering the workspace, older requests can be unavailable offline once the backend stops listing their conversations. [The 2.0.3 notes](releases/2.0.3.md#performance-and-limits) describe the observed limits.

App and IDE use selected TypeScript changes from [#99](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/99). These changes add no Rust or WebAssembly.

- **Workspace snapshots.** The [tracker](../src/gm/tracker.ts) selects the conversations that belong to the workspace before copying them. The [parser](../src/gm/parser.ts) can share the same tool calls by step across requests in a conversation. A [read-only snapshot](../src/gm/types.ts) copies that table once, freezes the copy and reuses it only within that conversation and read. The live table stays mutable. Ordinary reads still get independent copies.
- **Call matching.** Tool and cache details transfer only when each row uniquely identifies the other. Exact steps take priority over overlaps. Without steps, the same execution ID must identify just one call on each side. A row spanning two competing calls supplies neither with call-specific details. Fresh tool names and measured cache zeros take precedence over older data.
- **Change detection.** The [summary comparison](../src/gm/summary.ts) checks normalized content, ignoring the fetch time. It compares each shared pair of tables once per comparison. Replacing a tool name without changing the table size still counts as a change.
- **Ledger retries.** An in-memory index tracks confirmed call identities per conversation. Separate steps in one execution stay distinct. If a later step is confirmed first, an earlier retryable gap stays pending. On restore, the tracker rebuilds the index from saved identities. When a branch changes, it keeps confirmations only for the unchanged prefix. [Synthetic replay checks](qa/verification.md#replay) cover these cases.
- **Shared totals.** Both hosts reload the merged ledger even when a quota reset moves the last active calls into settled usage. Pending calls survive the refresh. A call queued across midnight can be saved on retry without counting it twice.

## Antigravity terms

Read the [Google Terms of Service](https://policies.google.com/terms) and [Antigravity Additional Terms, clause 6](https://antigravity.google/terms). Clause 6 permits using the unmodified runtime through supported interfaces. The App uses the documented [plugin](https://antigravity.google/docs/plugins) mechanism for [Sidecars](https://antigravity.google/docs/sidecars). Support for those interfaces does not imply Google endorses this community project. Static checks alone cannot establish compliance.

Do not use Antigravity credentials (such as OAuth tokens) or entitlements directly in third-party software or services outside the official runtime, modify or bypass the runtime, turn Antigravity into a raw model proxy for an external agent loop or inference backend, or share, pool or resell individual entitlements across users.

## Local data and permissions

**Standalone debugging.** A process started explicitly with `--standalone-port` skips host language server discovery and does not use its credentials. It does not run `agy usage` automatically or inherit the App’s CDP switches for TopBar and Composer Ring. It can still read local monitor data. These limits apply to the debug process only. The App-managed Sidecar keeps its saved settings.

- [Display identities](../src/core/display-identity.ts) depend on the panel and its authorization. Bound local panels can show cleaned titles and short project names while masking accounts and full paths. The shield replaces labels with aliases. Standalone views stay strict. A display setting cannot sanitize a file you already exported.
- The monitor reads local telemetry. The [App updater](../src/app/plugin-updater.ts) uses GitHub Releases. When GitHub limits API requests, an update check can read stable versions from the release feed. For an explicit stable version, a rate-limited lookup can use the repository’s fixed asset paths for that tag. The updater checks the ZIP against the same release’s `SHA256SUMS.txt`. It checks the installed version after acquiring the installation lock and again before replacing files. If the same or a newer version is already on disk, it leaves that package in place. Reload the plugin before checking again.
- [Optional CDP overlays](cdp-overlays.md) connect to a local debugging port. Other local programs may also reach it. Neither App panel requires this option.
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
4. **To recover or downgrade**, stop both writers and preserve the current files separately. Reopen older data only from a known compatible backup with its matching verified packages. Some earlier builds cannot read newer shards. Restoring a backup loses changes made since that snapshot in the restored view. Avoid manually merging generations or opening newer files in an older build. Never remove a host database to repair monitor history.

### What can write to disk

During a locked save, the [shard store](../src/core/sharded-json-store.ts) yields to the event loop between batches of receipt and shard reads. The [writer](../src/durable-state.ts) also yields during large conversions between in-memory and stored data, digest calculations and shard lock preparation. Each receipt check reads both copies across the entire chain, even when the latest receipt has not changed. Before reusing decoded shard data, the reader verifies the bytes on disk against the manifest. The [projection](../src/core/v2-state-projection.ts) can reuse unchanged, immutable conversation data. Keep both receipt directories when backing up.

The [v2 projection](../src/core/v2-state-projection.ts) stores history separately from the control file. When the serialized control data across all workspaces exceeds 128 KiB, the monitor checks each workspace’s snapshots. It moves larger sets into shards named by their content hash and keeps small sets inline when the added references would outweigh the savings. Near the 1,500,000-byte control limit it gives priority to keeping the control file small. The first save can create more files, but a later quota update can reuse unchanged shards without copying the snapshots into the state file and manifests.

The [store](../src/core/sharded-json-store.ts) writes changed shards and publishes metadata for a consistent generation. `manifest.prev.json` and `v1-rollback.json.gz`, when present, aid recovery but cannot replace a full backup. The initial migration may write substantial data.

The weekly quota history and its auxiliary copy use the same [telemetry timer](../src/durable-state.ts). By default, an isolated telemetry update waits three seconds and a settings change waits 150 ms. Either timer can flush the whole batch. Both `quotaRunwayState.weeklyBuckets` and `quotaRunwayWeeklyBuckets` stay on disk when present so concurrent writers can reconcile their observations.

Repeated identical readings do not require a new save. When only an account snapshot timestamp changes within the 30-minute window, the update can wait for a later save. New calls, changed quota and account changes can still trigger commits. This addresses the repeated idle rewrites reported in [#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94).

The [quota coordinator](../src/core/quota-cap-runtime.ts) checks whether the estimator has changed before copying its history for a save. It can skip that work on idle polls. A periodic heartbeat or a clean shutdown can still save the latest observation times.

Separately, the [App Sidecar](../src/core/runtime-instance.ts) writes `runtime-instance.json` at startup and refreshes it every 60 seconds. The [installer](../src/cli/install-app-plugin-entry.ts) checks health over loopback and matches the instance identity, PID, version and build ID. The heartbeat timestamp alone cannot confirm that the Sidecar is healthy.

For [#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95), the [SQLite reader](../src/core/sqlite-readonly.ts) opens eligible live databases read-only with their existing write-ahead log (`-wal`) and shared memory (`-shm`). It avoids repeated copies of the active database and log. For a database without a WAL, the reader may use a private, short-lived snapshot. A large collection can take several scans to warm up. Later scans reuse results for unchanged files. On macOS the reader first tries a copy-on-write clone for eligible large standalone databases on the same volume. Without clone support a private snapshot may still require a full copy. Unsafe, busy, unsupported or over-budget sources can yield incomplete or older readings. Leave SQLite side files intact and retry later.

For CLI usage scans, the default aggregate budget is 64 MiB per scan. A live database, WAL and shared memory count together against the remaining budget. Standalone snapshots and JSON also have a 16 MiB default per-file limit. The default row limits are 50,000 per file and 200,000 per scan. SQLite call rows and timestamp lookups share those limits. The scanner can retain the last complete result or show only the sources it could verify.

SQLite can update read marks in an existing shared-memory file even on a read-only connection. The reader skips incomplete WAL pairs and rollback journals.
