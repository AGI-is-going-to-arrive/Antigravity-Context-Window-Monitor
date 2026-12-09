# Antigravity Context Window Monitor v2.1 — Architecture & Development Specification

> **Document Owner:** `author-arch` (Architecture & Core Systems Specification)  
> **Baseline Audited:** `v1.18.4` (`HEAD 8b3ffd8`, `<repo-root>`)  
> **Evidence & Gate Taxonomy:** Historical host measurements (`2026-12-07` macOS App `2.38.0` + IDE telemetry snapshot) and measured local `v1.18.4` release artifacts on disk (`623,628 B` VSIX / `633,875 B` App ZIP in `dist/`, git-ignored per `.gitignore:4`) are distinguished explicitly from **`Planned Gate / 待执行门禁`** Phase 0–5 runtime implementations and planned new `[NEW v2.1]` modules.  
> **Design Alignment:** Unified `v2.1` Architecture (7 Primary Tabs + Topbar `ⓘ About`, 5 Ambient Display Surfaces [4 GUI Synced + 1 Pure-Stdin CLI], Restored D9 3-Field Swarm Root Lock, Calm Graphite Chrome + Low-Chroma Mineral Palette, 4 Primary Themes `亮色 Light / 暗色 Dark / 宣纸 Paper / 松烟 Ink` + Host High-Contrast `hc-dark / hc-light` + Orthogonal `色觉友好纹理` Overlay = 8 WCAG 2.1 AA Palette & Component States, Plain-Language First `copyRegister: 'plain' | 'technical'` + Dual-Layer `?` Explain Cards, Left-First Quota Default + Empirical Pool-Weighted Valuation `QuotaValuationBasis`, Hardened Provider-Aware Empirical Cache & Net Cost Savings Engine, Strict `AGENTS.md` Technical Boundaries, Phase-0 Generation-Addressed Lossless Sharded Storage & Legacy-Compatible Fenced Concurrency, `<= 680.0 KiB` (`696,320 B`) VSIX / `<= 696.3 KiB` (`713,031 B`) App ZIP Budget).  
> **Companion Deliverables (`docs/magpie-upgrade-v2/`):** `README.md`, `PRD.md`, `TEST_TOS_CROSSPLATFORM_PLAN.md`, `prototype-v2-full.html`, `widget-inline-preview.html`.

---

## 1. Architectural Principles, Safety Boundaries & Unified Display Projection

### 1.1 Antigravity `AGENTS.md` Technical & Security Boundaries
Every runtime module, installer path, and CI static check in `v2.1` enforces all 7 engineering boundaries below. *(Scope framing note: these invariants constitute strict engineering adherence to `AGENTS.md` and documented passive/local technical boundaries — never phrased as an external legal certification of upstream Terms of Service.)*

1. **Zero Host Binary / `app.asar` Modification (`AGENTS.md` Rule #1):** Never modify `/Applications/Antigravity.app`, `Antigravity.exe`, `app.asar`, host `Info.plist`, `language_server`, `agy`, or Electron helpers, and never re-sign host binaries. *(Narrow opt-in companion launcher note: `src/core/cdp-launcher-core.ts` & `src/app/cdp-launcher.ts` generate a standalone wrapper bundle `/Applications/Antigravity (CDP).app` with its own companion `Info.plist` only when explicitly invoked by the user via `--setup-cdp-launcher` or Settings; CI AST checks inspect resolved write targets so host binaries remain 100% untouched.)*
2. **Zero Agent/Plugin Host Process Termination (`AGENTS.md` Rule #2):** Runtime code, Sidecar handlers, IDE commands, and AI agent scripts MUST NEVER invoke `kill`, `pkill`, `killall`, `taskkill`, `Stop-Process`, or `osascript` quit against the user's running Antigravity App or IDE host process. Plugin reloads happen strictly via `[Antigravity Context Monitor](customization://antigravity-context-monitor)` (**Off → On**) or **Developer: Reload Window**. *(Two narrow non-host-terminating distinctions in CI `TOS-02`: (a) only the user-double-clicked macOS `Antigravity (CDP).app` AppleScript wrapper presents a foreground confirmation dialog with **`Cancel` as the default button** before requesting a clean relaunch when an argless instance is already open; (b) `scripts/test-dist.mjs:893, 1006` spawns and tears down its own isolated temporary child Sidecar HTTP process handle `proc.kill('SIGTERM')` inside `os.tmpdir()` — never signaling any external Antigravity App or IDE process.)*
3. **Zero MITM / Reverse Proxy / OAuth Replay (Preserving User Outbound `HTTPS_PROXY` / `ALL_PROXY` / `NO_PROXY` TLS Tunnels):** Never spawn a local HTTP(S) proxy (`tls.createServer`, `http-proxy`), install CA certificates, mutate `HTTPS_PROXY` / `https_proxy` / `HTTP_PROXY` / `ALL_PROXY` / `all_proxy` / `NO_PROXY` / `no_proxy` / `NODE_EXTRA_CA_CERTS` / `NODE_TLS_REJECT_UNAUTHORIZED`, extract or replay Google OAuth tokens / OS Keychain secrets, or call undocumented upstream cloud endpoints (`googleapis.com`, `cloudcode-pa`). Outbound HTTPS `443` is restricted exclusively to the GitHub Release updater allowlist in `src/core/release-security.ts` (`github.com`, `api.github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com`). *(Outbound corporate proxy compatibility: `src/app/plugin-updater.ts:191-212, 247` and `src/cli/install-app-plugin-entry.ts:611, 643` explicitly permit and honor **user-preconfigured** `HTTPS_PROXY` / `https_proxy` and `ALL_PROXY` / `all_proxy` outbound `CONNECT` tunnels together with `NO_PROXY` / `no_proxy` bypass rules and full end-to-end TLS certificate verification to those 4 approved GitHub hosts, matching `tests/integration/proxy-tls-and-standalone.integration.test.ts:284-295` — CI `TOS-03` forbids creating proxies, intercepting traffic, or mutating proxy/TLS env vars.)*
4. **Zero CDP Payload Sniffing, Single Positive CDP Allowlist & Full Backup Consent Strip:** Optional CDP overlays (`appComposerRingEnabled`, `appTopBarEnabled`, both default `false`) connect exclusively to loopback `127.0.0.1` (`DevToolsActivePort`) and enforce **one unified positive method allowlist** inside `CdpWebSocketClient.send()` (`src/app/cdp-injector.ts:700, 801`), matching the exact two real call sites (`L839` and `L1988`):
   ```ts
   export const ALLOWED_CDP_METHODS: ReadonlySet<string> = new Set([
       'Runtime.evaluate', // Approved internal cdp-overlay-assets.ts Shadow DOM bundles ONLY (L839)
       'Page.enable',      // Read-only Page.frameNavigated origin-revalidation & reload signal ONLY (L1988)
   ]);
   ```
   Any call to a method outside `ALLOWED_CDP_METHODS` (explicitly blocking `Runtime.enable`, `Network.*`, `Fetch.*`, `Storage.*`, `DOMStorage.*`, `IndexedDB.*`, `Cookies.*`, `Page.captureScreenshot`, `Page.captureSnapshot`, `Input.*`, `Emulation.*`, `Debugger.*`, `HeapProfiler.*`, and `Target.createTarget`) synchronously throws an `Error` with **`code = 'ECDPFORBIDDENMETHOD'`** before serializing or writing any WebSocket frame, and `Runtime.evaluate` accepts expression payloads strictly from internal `src/app/cdp-overlay-assets.ts` producers. Restoring a portable settings backup JSON via the shared `parseAndValidateSettingsBackup()` decoder (`src/app/sidecar-types.ts:1080-1096`, `src/app/sidecar-runtime.ts:6808`, and `src/extension.ts`) **strips the entire CDP consent & overlay key family (`appTopBarEnabled`, `appComposerRingEnabled`, `cdpOverlayFontSize`, `cdpOverlayHighContrast`, `cdpTopBarDensity`, and any `cdpOverlay*` key)** into `strippedKeys` so importing a backup from another machine never activates or reconfigures CDP without explicit local opt-in. Core Sidecar views (`AUX_PANE` `/`, `SIDEBAR` `/full`) and `#nativeHudHost` work 100% without CDP.
5. **Zero Raw Prompt or Secret Persistence (Zero-Content-Retention Contract):** Never persist raw user prompts, assistant responses, thinking prose, tool arguments, tool outputs, checkpoint `fullText`, git URL credentials, or raw upstream error strings in `state-v1.json`, `telemetry-v2/**` (including decompressed `v1-rollback.json.gz` — `telemetry-v2/**` holds `0` raw text at every instant, and ephemeral Tier-3 SQLite snapshot copies use `<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/` strictly **outside** `telemetry-v2/**`, unlinked synchronously in `finally` + `> 60s` startup orphan sweep!), VS Code `context.globalState` / `workspaceState`, `vscode.setState()`, `sessionStorage`, shared `/tmp` copies, or diagnostic logs. Phase-0 migration actively scrubs legacy `v1.18.4` text fields (§2.1). On-demand `ctxtext` inspection (§3.6) uses server-issued principal/window/inode-bound handles and runs **pre-slice sliding-window secret redaction** + `mcp_config.json` value blocking in memory (`Cache-Control: no-store`), aborted and purged immediately on close or re-mask.
6. **Zero External Runtime npm Dependencies (`AGENTS.md` Rule #5):** `scripts/build-bundles.mjs` (`createZeroRuntimeDepsPlugin`, `L110`) hard-fails if any bundle imports third-party runtime npm modules. All visualizations, streaming JSONL lexers, protobuf readers, and optional `node:sqlite` readers run on pure Node built-ins and standard DOM/SVG. Standalone HTML prototypes under `docs/magpie-upgrade-v2/*.html` are likewise 100% self-contained offline files with zero external CDN `<script>`/`<link>` tags.
7. **Loopback ConnectRPC Hygiene, Active-UI Leases & Pre-I/O Cross-Window Claim Leases:**
   - **Active vs Unfocused/Minimized IDE Backoff:** When `vscode.window.state.focused === false`, throttle `GetUserStatus` to `>= 120s` (vs `>= 60s` focused) **AND** throttle background `GetCascadeTrajectory` polling to `>= 60s`.
   - **App Sidecar `30s` Active-UI Lease (Distinguishing Interactive UI from Passive Polls):** `sidecar-runtime.ts` updates `lastActiveUiLeaseMs` only on explicit interactive UI presence (`/', '/full'`, `/api/action`, `/api/overlay/action`, or `/api/snapshot` carrying `X-Monitor-Client-Active: 1` from a visible document (`document.visibilityState === 'visible'`) or enabled CDP overlay — preserving `tests/sidecar-idle-backoff-and-gm-cache.test.ts:285`). When `nowMs - lastActiveUiLeaseMs > 30_000`, Sidecar enters idle backoff (`GetUserStatus >= 180s`, trajectory scan `>= 60s`, capping unattended running-cascade polls at `src/app/sidecar-runtime.ts:4971` to `>= 30s`).
   - **Pre-I/O Fenced Cross-Process Poll Lease (`(N+1)× -> 1×`):** Coordinate `GetUserStatus` (`freshnessMs = 45_000`) and `agy usage --json` (`cooldownMs = 300_000`, preserving `src/core/agy-usage-cli.ts:856`'s 5-minute CLI cooldown separately from `45s` RPC freshness!) via `<appSupportDir>/telemetry-v2/shared-rpc-lease.json` + atomic pre-I/O `.claim` lockfile keyed by **`(method, sharedBackendFingerprint)`** where `sharedBackendFingerprint = sha256Hex24(`${verifiedAccountHash}|${lsPid}:${lsProcessStartTime}`)` — a verified cross-process backend/account identity (never process-local `backendEpoch`, which initializes independently at `src/extension.ts:307` and `src/app/sidecar-runtime.ts:1789`!). When verified `(accountHash, lsPid, lsProcessStartTime)` is not yet available, fall back to process-local single-flight deduplication without publishing a cross-process claim. Peers observing an active live-PID claim wait/reuse the fenced result rather than thundering-herd launching 3 concurrent subprocesses on an empty cache; crashed claimers are reclaimed via `(pid, processStartTime)` dead-owner check. **Zero CSRF tokens and zero LS ports are ever written to disk.**
   - **Typed Per-Cascade Circuit Breakers (Including Oversized Active Cascades):** Map real low-level errors from `src/rpc-client.ts:314, 352` and `src/tracker.ts:1093, 1434` (`Trajectory poll byte budget exhausted`, `RPC response exceeded \d+ bytes`, `RPC timeout`, HTTP `429`, `UNAUTHENTICATED` / `401`, `404`, `501`) into typed `RpcFailureKind` discriminants (`'BYTE_BUDGET' | 'RPC_TIMEOUT' | 'RATE_LIMITED' | 'UNAUTHENTICATED' | 'UNSUPPORTED' | 'TRANSIENT'`). Apply exponential backoff (`30s → 2m → 10m` after `<= 2` consecutive failures, global pause on `UNAUTHENTICATED` until LS discovery refresh) per `cascadeId` — **including active running oversized cascades** (falling back to lightweight local streaming JSONL tail metadata so one oversized worker never starves 23 peers). Never bind `0.0.0.0`.

### 1.2 Unified Thresholds & Single-Source Session Projection (`src/core/context-display.ts`)
All 7 primary tabs and all **4 GUI ambient surfaces** (`TopBar`, `Composer Ring`, `IDE Status Bar`, `#nativeHudHost`) project from a single deeply-frozen `ProjectedSessionObservation` built by `projectSessionDisplay(subject, basis, prefs)` (extending `PublishedMonitorObservation` at `src/core/context-display.ts:70`; pure-stdin `agy-statusline.mjs` is explicitly isolated per §7.6):

| Contract Parameter | `v1.18.4` Baseline State | **`v2.1` Locked Default & Validation Rule** | Config Key (`AppSettings`) |
| --- | --- | --- | --- |
| **Context Elevated / Warning** | `65%` (`context-display.ts:242`) vs **`50%` bug** (`statusbar.ts:476`) | **`65%`** (`40 <= contextWarnPct < contextCriticalPct`, evaluated on unrounded `rawDisplayPct`) | `contextWarnPct: 65` |
| **Context Critical / Near Full** | `80%` (`context-display.ts:243`) | **`85%`** (`contextWarnPct < contextCriticalPct <= 99`, Hanko Vermilion alert) | `contextCriticalPct: 85` |
| **Context Overflow** | `>= 100%` | **`>= 100%`** (unrounded `rawDisplayPct >= 100`: `Free = 0`, Hanko `已超上限 / Overflow` badge) | fixed `100%` |
| **Basis & Honest Ruler Ticks** | Desynced mini-bars on `1M` toggle | Synced **`compaction` (`512K`) ↔ `native` (`1M`)** across 7 tabs & 4 GUI surfaces; on flat-`1M` Gemini 4 (`src/pricing-store.ts:128`), `200K` tick is labeled **`200K 长上下文参考线 / 200K Long-Ctx Ref`** (never mislabeled as a flat-rate tier surcharge!) alongside **`512K` compaction** tick + `compactionProximityNotice` in `1M` mode | `contextPctBasis: 'compaction'` |
| **Swarm Focus & Root Lock** | D9 3-field state (`conversation-selector.ts:109`) | **100% Preserved D9 3-Field Root Lock** (`observedHostFocus`, `lockedRootId`, `inspectedMemberId`, `Lock to Main`, Worker Banner, `← Back to Main`) | `lockToMainAgent` |
| **Quota Direction, Color & Valuation** | `remaining`, unweighted `1×` API-$ cap | **`remaining` (`剩余优先 Left`)** synced across GUI; bar color **strictly by `usedPct`** (`<65%` Graphite, `65–84%` Warn, `>=85%` Danger); pace deadband `> +5% / > +15%`; Tab 6 `QuotaValuationBasis` toggle (`actual_api_1x` vs `pool_baseline_weighted`, Tab 5 stays `1×` API-$) | `quotaDirectionMode: 'remaining'`, `quotaValuationBasis: 'pool_baseline_weighted'` |
| **Prompt Cache Engine** | Global hardcoded `180s`/`300s` (`telemetry-metrics.ts:58-61`) | **Hardened Provider-Aware Empirical Cache Engine** (Gemini empirical survival vs Claude `~5m`/`1h` `2,700s`, affirmative `'unreported'` exclusion, independent spend, Token Reuse % vs Net Cost Savings %) | automatic per `(cascadeId, branchId, modelFamilyEpochId)` |
| **8-State Theme + A11y Matrix** | `light` / `dark` / `hc` | **`auto` (`light-dark` or `paper-ink` via live `matchMedia`) · `light` · `dark` · `paper` · `ink`** × **`a11yPatternOverlay`** + top-priority **`hc-dark` / `hc-light`** | `themeMode`, `autoThemePair`, `a11yPatternOverlay` |
| **Copy Register & Language** | `'auto' \| 'en' \| 'zh' \| 'both'` (`i18n-core.ts:13`) | **`copyRegister: 'plain' \| 'technical'`** (default `'plain'`, `词元/秒` in `zh-CN` plain) × **`'auto' \| 'zh' \| 'en' \| 'both'`** (narrow `<=480px` single-lang folding) | `copyRegister: 'plain'`, `languagePreference: 'auto'` |
| **Privacy Mask Scope** | GUI account mask | Synchronized across **7 tabs + 4 GUI ambient surfaces** (pre-DOM `[已打码]` / `[Masked]`, zero CSS `blur()`, instant drawer/HUD/CSV purge); pure-stdin CLI honors `--privacy-mask` / `stdin.privacy_masked` independently | `privacyMasked` |
| **Currency & Partial Spend** | 10 currencies (`currency.ts:11`, USD leak in `activity-panel.ts`) | All 10 currencies delegated directly to `src/core/currency.ts:52-200` mode-aware table (`USD $`, `CAD CA$`, `AUD A$`, `HKD HK$`, `CNY ¥`, `EUR €`, `GBP £` `2` standard/compact/`4` micro decimals; `TWD NT$` `2` standard/`0` compact decimals; `JPY JP¥`, `KRW ₩` `0` standard/compact/`2` micro decimals) + `+` partial unpriced badge + `With Cache ↔ Uncached` toggle | `displayCurrency`, `costWithCache` |

```ts
/** Restored v1.18.4 D9 3-Field Swarm Root Lock State Machine (src/conversation-selector.ts:109-111). */
export interface SwarmFocusLockState {
    readonly observedHostFocus: ObservedHostFocus | null; // Latest host-reported active cascade (never mutates lock!)
    readonly lockedRootId: string | null;                 // Non-null when user toggles "Lock to Main / 锁定主对话"
    readonly inspectedMemberId: string | null;            // Non-null when temporarily inspecting a child worker
}

/** Single-Source Session Display Projection — drives all 7 tabs & 4 GUI ambient surfaces synchronously. */
export interface ProjectedSessionObservation {
    readonly subjectCascadeId: string;
    readonly rootCascadeId: string;
    readonly isInspectingChildWorker: boolean;
    readonly basis: 'compaction' | 'native';
    readonly usedTokens: number | null;          // null ONLY when usedTokensProvenance === 'unavailable' (never silently coerced to exact 0!)
    readonly usedTokensProvenance: DataProvenance; // 'exact' | 'step_estimated' | 'reconciled_estimate' | 'unavailable' (src/core/context-display.ts:15,82)
    readonly limitTokensProvenance: 'exact' | 'catalog_fallback' | 'unavailable'; // Independent denominator provenance!
    readonly effectiveBaselineStatus: 'measured_turn1' | 'static_fallback_estimated' | 'unavailable'; // Unified across README, PRD, ARCH & TEST_PLAN!
    readonly rawTurn1Measured: boolean;          // Derived from transcript Head Window firstPlanner !== null INDEPENDENTLY of whether current usedTokens is null!
    readonly compactionLimit: number | null;     // null when limitTokensProvenance === 'unavailable' (src/core/context-display.ts:82)
    readonly nativeLimit: number | null;         // null when limitTokensProvenance === 'unavailable'
    readonly activeLimitTokens: number | null;   // null when selected basis limit is unavailable
    readonly rawDisplayPct: number | null;       // null when usedTokens === null || !activeLimitTokens; else unrounded (usedTokens / activeLimitTokens) * 100
    readonly rawCompactionPct: number | null;    // null when usedTokens === null || !compactionLimit; else unrounded (usedTokens / compactionLimit) * 100
    readonly severity: 'normal' | 'warning' | 'critical' | 'overflow' | 'unavailable'; // 'unavailable' when rawDisplayPct === null
    readonly compactionProximityNotice: boolean; // True when basis === 'native' && rawCompactionPct >= contextWarnPct
    readonly watermarks: readonly {
        /** 'long_ctx_200k_ref' on flat-1M Gemini 4; 'billing_tier' ONLY when ModelPricing defines a >200K step! */
        readonly kind: 'long_ctx_200k_ref' | 'billing_tier' | 'compaction_line';
        readonly tokens: number;
        readonly pctOfBar: number;               // Positioned dynamically against max(usedTokens, activeLimitTokens)
    }[];
    readonly headroomTurns: number | null;       // Math.floor(max(0, activeLimitTokens - usedTokens) / medianPositiveDelta)
    readonly providerFamily: 'gemini' | 'anthropic' | 'other';
    readonly primaryQuotaPoolId: string | null;  // Scoped to subject providerFamily + active accountHash!
    readonly empiricalCache: EmpiricalCacheReadout; // Scoped to (subjectCascadeId, activeBranchId, modelFamilyEpochId)!
    readonly activeWorkers: readonly SwarmWorkerSummary[]; // Scoped strictly to rootCascadeId (empty on standalone Claude!)
}
```

---

## 2. Phase-0 Foundation: Generation-Addressed Sharded Storage, Legacy-Safe Locks & Memento Reconciliation

Phase 0 resolves the historical host storage & IPC bottleneck (`27.33 MB` `state-v1.json`, `5.52 MB / 10s` IDE `mainThreadStorage` writes, `44× ELOCKTIMEOUT`) while guaranteeing **100% lossless telemetry & accounting retention**, **zero raw-text persistence (including decompressed rollback archives)**, **crash-atomic immutable-generation commits**, and **zero-crash `v1.18.4` downgrade & mixed-host coexistence**.

### 2.1 `state-v1.json` Envelope (`version: 1`), Complete `global.*` Extraction & Immutable Generation-Addressed Shards

#### Historical Live-Host `27.33 MB` `state-v1.json` Breakdown (`2026-12-07` Recon Snapshot)
Inspection of `<appSupportDir>/state-v1.json` (`27.33 MB`) showed `workspaces[*]` held `18.37 MB` (17 workspace buckets duplicating `gmConversations` because `MonitorStore._trim()` at `src/monitor-store.ts:184-209` only trims `_gmConversations` when `_snapshots.size > 200`), **AND `global.*` alone held `8.96 MB`** (`6×` over the `1.5 MB` gate):
- `global.dailyStoreState`: **`2.82 MB`** (`src/daily-store.ts:964`)
- `global.activityTrackerState`: **`1.73 MB`** (`src/extension.ts:4462`)
- `global.quotaCapState`: **`1.47 MB`** (`src/durable-state.ts:3154`)
- `global.gmTrackerState`: **`1.45 MB`** (`src/extension.ts:4058`)
- `global.gmDetailedSummary`: **`838 KB`**
- `global.dailyLedgerState`: **`399 KB`** (`src/extension.ts:4059`)
- Remaining `global.*` settings, `accountSnapshots`, `cachedModelConfigs`, `modelDNAState`: `~255 KB`.

Bumping `state-v1.json` or nested `MonitorStoreState` (`src/monitor-store.ts:10-15, 225`) to a higher schema version number breaks `v1.18.4`'s `parseStateFile()` (`src/durable-state.ts:484-512`), which returns `null` when `parsed.version !== 1` (wiping settings in memory and throwing `EINVALIDSTATE` on flush at `src/durable-state.ts:4071`) and reconstructs only `{ version: 1, global, workspaces }`.

#### Authoritative v2.1 Storage Topology (`version: 1` Control Plane + Generation-Addressed `telemetry-v2/`)

```text
<appSupportDir>/   (macOS: ~/Library/Application Support/Antigravity Context Monitor)
├── state-v1.json                         # BACKWARD-COMPATIBLE "version": 1 CONTROL PLANE
│                                         #   Target: ~350–600 KB | Hard Pre-Flush Cap: <= 1,500,000 B (v2-controlled states)
│                                         #   - version: 1 (zero EINVALIDSTATE on v1.18.4 downgrade!)
│                                         #   - global.v2StorageMeta: { epoch: 2, manifestGeneration, lastWriterFence,
│                                         #       writerHeartbeats, workspaceIndex, v2Workspaces, sweptMementoScopes, prunedWorkspaceTombstones }
│                                         #     * global.v2StorageMeta.v2Workspaces[wsKey]: { monitorSnapshotState:
│                                         #       { version: 1, currentCascadeId, snapshots: Record<string, SlimContextUsage> } }
│                                         #       (dedicated v2 structural map physically separate from legacy state.workspaces[literalKey],
│                                         #        preserved verbatim by v1.18.4 parseStateFile at src/durable-state.ts:492,506;
│                                         #        structured roots/lastSeenAt/claims live in global.v2StorageMeta.workspaceIndex!)
│                                         #   - global.appSettings, languagePreference, displayLanguage,
│                                         #     customModelPricing, orchestratorPricingMode, subscriptionPlan,
│                                         #     accountBillingDays, accountSnapshots (masked-safe scalars),
│                                         #     cachedModelConfigs, cachedPlanName, cachedTierName,
│                                         #     dailySummaryRing30d (< 24 KB), quotaActiveGauges (< 32 KB)
│                                         #   - workspaces[legacyLiteralKey]: legacy v1 compatibility/downgrade map ONLY (never aliased by v2ws:*)
├── state-v1.json.lock                    # v1-compatible colon-delimited lockfile (Total Lock Order Rank #6)
├── ephemeral-sqlite-tmp/                 # Tier-3 private 0o700 ephemeral SQLite snapshot dir (<runUuid>/, STRICTLY OUTSIDE telemetry-v2/**;
│                                         #   verified point-in-time inputs only; no ordinary live DB/WAL copies; finally cleanup + stale-orphan sweep!)
└── telemetry-v2/
    ├── manifest.json                     # Atomic commit root: { schemaVersion: 2, generationId, committedAtMs, retainedManifestRoots,
    │                                     #   shardPaths: Record<logicalKey, relGenFilename>, shardDigests,
    │                                     #   totals: { totalConversations: number; totalCalls: number; totalInputTokens: number;
    │                                     #             totalOutputTokens: number; totalCacheReadTokens: number; totalThinkingTokens: number } }
    ├── manifest.prev.json                # previous-root retention only; recovery.g<gen> independently stores ALL sanitized bytes of the matching generation; dual durable commit receipts bind gen + both digests
    ├── gc-retirements.json               # Post-publication durable retirement observation timestamps: Record<genId, postPublishRetiredAtMs>
    ├── conversations-index.p0.g<gen>.json# Paged metadata index (CONVERSATIONS_INDEX_PAGE_SIZE = 2,500 convs/page across all docs; ~350 KB on 439-conv historical fixture)
    ├── conversations/
    │   └── <encodedId>.g<gen>.json       # Lossless UTF-16LE-hashed immutable-generation per-cascade call shard (100% lossless;
    │                                     #   ~15–60 KB typical on 439-conv fixture, unbounded call list; 400×120 is RAM LRU only)
    ├── gm-accounting.g<gen>.json         # Canonical logical shard "telemetry-v2/gm-accounting.json" (schemaVersion: 2):
    │                                     #   baselines, callBaselines, needsStartupBaseline, pendingStartupBaselines,
    │                                     #   archivedCallIds, archivedModelCutoffs, archivedAccountModelCutoffs,
    │                                     #   exactArchivedAccountModels, callAccountMap, ledgerPositions, ledgerCallIdentities, tool counts & error codes
    ├── daily-archive/
    │   └── <YYYY-MM>.g<gen>.json         # Monthly sharded DailyStore & 371-day (53–54w Mon-aligned) heatmap buckets (relocates 2.82 MB)
    ├── daily-ledger-active.g<gen>.json   # Active day, pending clock-skew & cross-midnight buckets (relocates 399 KB)
    ├── activity-recent.g<gen>.json       # Canonical logical shard "telemetry-v2/activity-recent.json" (relocates 1.73 MB; 0 text!)
    ├── quota-history.g<gen>.json         # Account-scoped quotaCap observations (incl. modelCosts) & <=400-pt quotaCurve series
    ├── topology-edges.g<gen>.json        # Permanent metadata-only parent-child & inherited pre-fork call-fingerprint ledger
    ├── transcript-meta-cache.json        # Rebuildable { dev, ino, size, mtimeMs, headHash16, committedByteOffset, lexerState }
    ├── shared-rpc-lease.json             # Pre-I/O fenced claim lease for GetUserStatus (45s) & agy usage (5m) (0 CSRF/ports)
    └── v1-rollback.json.gz               # 30-day SANITIZED v1-readable rollback archive (built AFTER text/credential scrubbing!)
```
*(Notation: external docs and tests refer to logical shard keys `telemetry-v2/conversations/<cascadeId>.json`, `telemetry-v2/conversations-index.json`, `telemetry-v2/activity-recent.json`, `telemetry-v2/daily-archive/YYYY-MM.json`, `telemetry-v2/daily-ledger-active.json`, `telemetry-v2/quota-history.json`, `telemetry-v2/gm-accounting.json`, and `telemetry-v2/topology-edges.json`; `manifest.json.shardPaths` resolves each logical key to its currently committed immutable `.g<gen>.json` file on disk.)*

#### Concrete Storage, Sanitized Rollback, Immutable 2PC, Concurrency & Coexistence Mechanics

1. **Mandatory Purge of Existing `v1.18.4` Raw-Text & Credential Leaks (Including Decompressed `v1-rollback.json.gz`!):**
   Every writer in `v2.1` uses strict allowlist metadata projections, and the Phase-0 migrator scrubs all legacy payloads **in memory before writing ANY output file (including `v1-rollback.json.gz`)**:
   - **`ActivityTracker` identity, original `source` and actual v1 compatibility (`src/activity/helpers.ts:146-167,308-326`, `src/activity/tracker.ts:534,571,660,1563`, `src/activity/types.ts:45,78`):** Before scrubbing, the planned `buildActivityStepFingerprint(rawEvent)` must derive an opaque versioned ID using a persistent private installation HMAC key. Encode a fixed ordered array of **typed, length-delimited fields**, distinguishing absent/null/empty and encoding strings losslessly by UTF-16 code units (incl. lone surrogates): `cascadeId`, original `source`, `stepIndex`, `category`, `timestamp`, `icon`, `toolName`, `detail`, `userInput`, `fullUserInput`, `aiResponse`, `fullAiResponse`, with a separate domain/tag for a previously supplied fingerprint. The legacy helper's delimiter-joined key is **not** canonical encoding; never persist a text-bearing caller-supplied fingerprint unchanged. Migration, persisted-epoch replay and re-ingestion of the same raw event must map to one identity even when a raw producer supplies or omits a fingerprint; if fields differ because the legacy writer truncated them, require independent unambiguous evidence linking both representations or abstain. Do not re-HMAC already validated v2 IDs, create a fresh salt per replay, or merge two distinct originals because an alias matches. Preserve `source` exactly: v1 compaction uses `stepFingerprint` only for `source === 'step'`; indexed `gm_user`/`gm_virtual` and missing/`estimated` (also GM without a step index) follow separate branches. A different HMAC **does not** save two scrubbed records that v1 maps to one key. Before publishing, pass the sanitized data through the **unmodified v1 reader** and its actual compaction/replay path; compare cardinality, original source, identity correspondence, archive/window counters and numeric fields against independent pre-scrub evidence, including a repeated raw delivery. If a lossless, idempotent legacy representation cannot be demonstrated (e.g. two distinct missing-source or estimated entries become indistinguishable), **block migration, publish no manifest or rollback, leave the original state unslimmed, report a non-sensitive reason**. Never relabel entries as `step`, add discriminator text or fabricate a count. Strip `userInput`, `fullUserInput`, `aiResponse`, `fullAiResponse`, `detail`, `gmPromptSnippet` and `browserSub`; preserve the structural and numeric allowlist (including separate `gmCacheReadTokens`, `gmCacheCreationTokens`, `gmCredits`, prompt/output/thinking/timing, original sources and indices) and `warmedUp`, sanitized `archives`, `subAgentTokens`, `checkpointHistory`, `conversationBreakdown`, `trajectoryBaselines`, `gmTotals`, `gmModelBreakdown`, `windowOutsideAttribution` across `activity-recent`, control and rollback representations. Neither raw fields nor fingerprint inputs may leak into logs or receipts.
   - **`GMTracker.serialize()` → `telemetry-v2/gm-accounting.json` → `GMTracker.restore()` Exact Field Mapping (`src/gm/types.ts:50-86`, `src/gm/tracker.ts:862, 1113-1114, 2537-2625, 2740`):**
     - Scrub `checkpointSummaries` to preserve exact `GMCheckpointSummary` numeric/structural fields **`{ checkpointNumber, stepIndex, tokens, fullText: "" }`** (`checkpointNumber: number` **required** per `src/gm/types.ts:50-59`, keeping `.fullText` as `""` so `v1.18.4` readers accessing `.fullText.length` at `src/activity-panel.ts:5455` never throw!) and scrub `systemContextItems` to **`{ type, stepIndex, tokens, label: sanitizedCategoryLabel, fullText: "", ...(item.checkpointNumber !== undefined ? { checkpointNumber: item.checkpointNumber } : {}) }`** (`checkpointNumber?: number` **optional — preserved if present, omitted when absent** per `src/gm/types.ts:74-86` so numbered checkpoint badges at `src/activity-panel.ts:5501` survive!).
     - Persist and restore **100% of `GMTrackerState` non-call fields** 1:1 in `telemetry-v2/gm-accounting.json` (`schemaVersion: 2`): `baselines` → `_cache` step stubs, `callBaselines` → `_callBaselines`, **`needsStartupBaseline` → `#needsBaselineInit` (`L2562, 2598`), `pendingStartupBaselines` → `#pendingStartupBaselines` (`L2563, 2599`)**, `archivedCallIds` → `#archivedCallIds`, `archivedModelCutoffs` → `#archivedModelCutoffs`, `currentAccountEmail` (accountKey/masked) → `#currentAccountEmail`, `hasSwitchedAccount` → `#hasSwitchedAccount`, `accountSwitchedAtMs` → `#accountSwitchedAtMs`, `callAccountMap` → `#callAccountMap`, `archivedAccountModelCutoffs` → `_archivedAccountModelCutoffs`, `exactArchivedAccountModels` → `#exactArchivedAccountModels`, `persistedToolCallCounts` → `#persistedToolCounts`, `persistedToolCallCountsByConv` → `#persistedToolCountsByConv`, `persistedToolCatalogByAccount` → `#persistedToolCatalogByAccount`, account-scoped structured `persistedRetryErrorCodes*` / `persistedRecentErrors*` / `persistedUniqueErrors*`, **AND `ledgerPositions` → `_ledgerPositions` + `ledgerCallIdentities` → `#ledgerCallIdentities` (`L2580-2588, 2740`)** so neither pending-startup sessions nor settled sessions ever rebill on restart!
   - **Git Remote URL Sanitization (`src/tracker.ts:386`):** Sanitize production DTO field `gitOriginUrl` (plus any legacy `remoteUrl` alias) via `sanitizeGitRemoteUrl()`, stripping RFC-3986 `username:password@` userinfo, `?token=...` query parameters, and `#fragment` secrets.
   - **Account-Scoped Structured Errors (`src/gm/tracker.ts:1511, 1560`):** Abolish cross-account `'__shared__'` free-text error messages; store per-`accountHash` structured `{ errorCode, httpStatus, count, firstSeenIso, lastSeenIso }`.
   - **Sanitized `v1`-Readable `v1-rollback.json.gz` Contract:** `v1-rollback.json.gz` is built through the actual `v1` DTO sanitizer/serializer from the **already-scrubbed** `version: 1` state (retaining `{ checkpointNumber, stepIndex, tokens, fullText: "" }` [**required** `checkpointNumber: number`] on `checkpointSummaries`, `{ type, stepIndex, tokens, label, fullText: "", ...(checkpointNumber !== undefined ? { checkpointNumber } : {}) }` [**preserve-if-present** optional `checkpointNumber?: number` per `src/gm/types.ts:86` & `src/activity-panel.ts:5501`] on `systemContextItems`, sanitized `gitOriginUrl`, and 100% of numeric call/daily/quota totals, settings, custom pricing, billing days, `needsStartupBaseline`, `pendingStartupBaselines`, `ledgerPositions`, `ledgerCallIdentities`, and archival cutoffs). CI `TOS-06` MUST `zlib.gunzipSync()` `v1-rollback.json.gz`, assert zero canary substrings, **AND load/render the gunzipped JSON through the real `v1` `parseStateFile()` + `GMTracker.restore()` + `ActivityTracker.restore()` readers** asserting exact numeric accounting parity and structural field preservation!
   - **Unified Representation- & Subject-Keyed Pre-Render `provider.getSnapshot()` Cache + HTTP `304` / SDK `200 { unchanged: true }` Validators (`src/app/sidecar-server.ts:1132, 1155, 1171-1184, 1612`, `src/app/sidecar-runtime.ts:5656-5680`):** Define **one shared `computeSnapshotRepresentationKey(ctx)` helper** used identically by **both** `provider.getSnapshot()`'s pre-render `snapshotCache` (`src/app/sidecar-runtime.ts:5656`, before validator computation!) **and** `handleSnapshotRequest()`'s validator `hash` (`src/app/sidecar-server.ts:1155-1184` — driving **both** HTTP `ETag: "${hash}"` → `304 Not Modified` at `L1172-1177` **and** Host SDK `queryEtag`/`ifNoneMatch` → `200 { unchanged: true, hash }` at `L1179-1183`), encoding **`effectiveRepresentation = `${viewMode}:tabs=${effectiveIncludeTabs ? 1 : 0}:html=${effectiveIncludeHtml ? 1 : 0}:mask=${effectivePrivacyMasked ? 1 : 0}:lang=${effectiveLang}:reg=${effectiveCopyRegister}``** inside **`snapshotRepKey = `${stateRevision}|${dataRevision}|${selectionRevision}|${selectedAccountKey}|${effectiveAuthScope}|${verifiedPrincipalId}|${sessionId}|${boundWindowId}|${effectiveRepresentation}|${effectivePollIntervalMs}``** (`validatorHash = sha256Hex24(`${snapshotRepKey}|${payloadDigest}`)`). Thus fresh `200` responses always render and return the exact subject/window/representation-specific body, and presenting Subject A's validator under Subject B (or across window/mask/tab representation changes) never yields HTTP `304` or SDK `200 { unchanged: true }`!
   **Wire replay versus migration replay:** Keep the v2 HMAC identity distinct from the v1 rollback `stepFingerprint`. A real v1 producer emits `buildRawStepFingerprint(step, cascadeId)` from independently verifiable `cascadeId`, `step.type` and `metadata.createdAt`; the unmodified `_findMatchingStepTimelineEvent()` compares it by exact equality. For a v1 `source:'step'` record, a validated, non-sensitive native fingerprint reproducible byte-for-byte from those allowlisted fields can survive in the rollback, with a private v2 alias to the canonical HMAC. Do not replace that rollback key by an HMAC which the v1 caller cannot emit; do not trust arbitrary pre-existing fingerprint strings or synthesize missing `type`/`createdAt` from guesses. Absent native keys follow v1's actual legacy path; only allow a safe mapping if the real restore plus raw replay confirms original identities and zero new/missing events. Otherwise refuse publication as above. Check independently unique mappings with absent/present legacy keys, delimiter-bearing fields, same metadata/different previews and repeated raw delivery.
2. **Lossless UTF-16LE Shard Filenames (`encodeShardId`) & Unconditionally Parent-Synced 2PC (`src/core/sharded-json-store.ts [NEW v2.1]`):**
   - **Lossless UTF-16LE Collision- & Case-Safe Shard/Lock Encoding:** `utf16CodeUnitBytes(rawId)` serializes every 16-bit code unit `rawId.charCodeAt(i)` losslessly into a `2 * rawId.length` little-endian `Buffer`; `encodeShardId(rawId)` maps canonical lowercase UUIDs (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/`) to `uuid-${rawId}` and any other string (including unpaired surrogates `"\uD800"` vs `"\uD801"`) to `u16-${sha256Hex32(utf16CodeUnitBytes(rawId))}`, used identically for **both** `<encodedId>.g<gen>.json` shard files and `<encodedId>.lock` lockfiles, asserting `path.dirname(resolvedPath) === shardDir` containment and verifying stored exact `rawId` inside the shard header on resolution!
   - **Preflight & Un-Resettable 5-Minute Circuit Breaker:** Include the full independent image, receipt redundancy, retained generations and uncompressed peak staging in `estimatedWriteBytes` (stream the image; no full-RAM copy). Check `fs.statfsSync(appSupportDir)` (`freeBytes >= Math.max(3 * estimatedWriteBytes, 32 * 1024 * 1024)`). On `ENOSPC`, `EROFS`, or `EDQUOT`, trip `writeCircuitOpenUntilMonoMs = performance.now() + 300_000` (modifying `DurableState` so incoming mutations at `src/durable-state.ts:3796` NEVER clear an open disk-failure circuit breaker!); always `unlink(tmpPath)` in `finally`.
   - **Immutable Generation-Addressed Commit Sequence (All-Platform `manifest.prev.json` + `>= 2`-Checkpoint Pinning; Platform Flush Primitive Split: POSIX File + Parent-Dir `fsync` vs Windows `FlushFileBuffers`):**
     1. **One committed high-water mark on every OS:** A previous generation is not recovery for an acknowledged edit unique to the next. For every G, stage both the primary indexed shards and a **complete, independently readable sanitized recovery image** (`recovery.g<gen>`). The image contains its own index, all required payload bytes (including unchanged pages, deltas already compacted into the full state, and control metadata), per-record digests and a whole-image digest; no reference to the same files, inode, hardlinks or backing extents under test. This model tolerates one corrupt/missing data path, not loss of the storage device. Keep two physically independent, checksummed append-only commit-receipt streams; each record binds generation, predecessor receipt digest, primary manifest digest and independent image digest. Reader high-water is the highest valid committed record across both streams; a conflict/gap or inability to establish the acknowledged high-water mark is a recovery failure, not permission to guess.
     2. Compute `nextGen = prevManifest ? prevManifest.generationId + 1 : 1`. Write only modified shards to brand-new immutable filenames `<encodedShard>.g${nextGen}.json` (via `.tmp.<pid>.<nonce>` -> `handle.sync()` -> `renameWithRetry`), leaving `<encodedShard>.g${prevGen}.json` **100% untouched on disk**!
     3. **3-Tier Execution/Anchor/Occurrence Call Reconciliation with Provisional-to-Settled Promotion (`mergeConversationCallsLossless`, matching `src/gm/tracker.ts:89-118` & `tests/codex-review-remediation-core.test.ts:623-649`):**
        - *(i) Known `executionId` + valid step anchor:* **`exec:${executionId}|step:${Math.min(...validStepIndices)}`** (parallel tool steps appending `[3] -> [3, 4]` stay one call; token counters & `createdAt` are **merge payload data**, never part of known-`executionId` keys!);
        - *(ii) Known `executionId` + NO valid step (`stepIndices` empty, `src/gm/tracker.ts:99`):* **`exec:${executionId}|provisional|ord:${perExecNoStepOrdinal}`** (zero mutable token counters in the key! Two distinct step-less `executionId`s stay two distinct calls, **AND whenever a settled Tier-*(i)* record `exec:${executionId}|step:${minStep}` exists or arrives for that same `executionId` occurrence — e.g. streaming `no-step / 12 out` settling to `step [3] / 320 out` at `tests/codex-review-remediation-core.test.ts:623, 641` — `mergeConversationCallsLossless` promotes and merges the provisional record into `exec:${executionId}|step:${minStep}` in place and deletes the provisional entry so exactly `1` billed call remains!**);
        - *(iii) No `executionId`:* `archive|ord:${noexecOccurrenceIdx}|model:${model}|in:${inputTokens}|out:${outputTokens}|think:${thinkingTokens}|cache:${cacheReadTokens}|start:${startStepIndex}`.
     4. For initial migration, sync the sanitized `v1-rollback.json.gz` and verify the staged shards and real v1 reader restore/replay against TEST §5.3.1's **independent same-generation pre-migration baseline** (including per-cascade identities and numeric totals, original DTO paths/members and required/optional fields, activity cardinality and separate cache/credit counters). Derive expectations under the generation fence from the strictly read-only legacy input before mutation; keep raw baseline/identity material in memory only. Never use values derived from the candidate rollback/manifest as its own oracle. Clean-but-empty envelopes, silently missing members, lost numeric values, equal totals with swapped owners, or unavailable/mismatched baseline must block publication; a zero-data baseline passes only when the authoritative input was independently empty. No raw source, prompt or secret in receipts or logs.
     5. **Stage and verify both paths before publication** on all platforms: stream the independent recovery image, read it back via its own index, validate its full membership and numeric totals against the fenced input, and re-read all primary shard digests independently. Rotate the previously validated committed root to `manifest.prev.json` with its pinned shards for rollback of **uncommitted** work only. Flush every staged artifact before rename, including the complete image; on POSIX `fsync(fileFd)` plus directory `fsync` on every affected path after rename, including `<appSupportDir>` unconditionally on first migration/recovery even after `EEXIST`. On Windows ensure file `FlushFileBuffers` **and a verified durable namespace-publication primitive**, not mere rename retries. Where the required durability cannot be established, do not ACK or slim.
     6. Under a reverified Rank-1 `manifest.lock` fence, publish/flush `manifest.json`, re-read **both G roots independently**, then append/flush the bound G commit receipt on the two independent metadata streams (including directory-entry barriers as applicable), re-read both receipts, and only then ACK. The first durable receipt is the commit decision; a crash before ACK can expose the complete G to a retry, which must be idempotent. A valid higher receipt takes precedence over an older replica; repair a missing/degraded replica only after the exact same-generation state is verified. Never interpret a readable but unreceipted `manifest.json` as an acknowledged generation.
     7. **Recovery by committed generation (POSIX and Windows):** before any new commit decision, load the last receipted generation, or the original unslimmed state on initial G0→G1. Once G is committed (whether or not ACK reached the caller), load G’s primary only if its bound root and all shards validate, otherwise reconstruct **the same G** from the independently validated full image. Repair into fresh files, reverify the reconstructed root and complete membership, then expose G; never silently substitute G−1 or ignore G-only acknowledged calls. If neither G path or the high-water mark is verifiable, return explicit storage-unavailable and preserve evidence: no stale success, fresh empty state, destructive repair or GC. Recovery of an unacknowledged staged candidate must not discard an intervening legacy update.
     8. **Post-commit reachability GC:** pin both data paths and receipts for the active and previous committed generation, and pin all candidates still needed to recover an interrupted commit. `retiredAtMs` may be observed only after the platform barriers, receipt, primary and independent recovery image of a newer G are revalidated. Unknown retirement age pins forever until verified. Retain at least two committed checkpoints and at least 60,000 ms after durable retirement; neither old file mtime nor a newer generation number starts that clock. Never collect an image/receipt needed by the highest acknowledged generation.
     9. **First slim on every OS:** retain the original unslimmed `state-v1.json` until the first complete generation, its **independent same-generation image** and both bound commit receipts are durably visible and read back. Recheck the legacy input has not changed under the write fence; if changed, merge and revalidate instead. Only then atomically publish a slimmed `version: 1` control file (`global.v2StorageMeta.epoch = 2`, updated fence, encoded size `<= 1,500,000 B`). Never require a previous G0 manifest to exist or claim first-generation slim safety from POSIX rename alone.

3. **Realistic Unmodified `v1.18.4` Coexistence Mode (Tagged `'ABSENT' | 'PRESENT:<sha256>'` Per-Setting 3-Way Merge):**
   - Unmodified `v1.18.4` writes whole documents (`src/durable-state.ts:3437, 4096`) while preserving unknown `global.*` keys verbatim (`L492`) without advancing `global.v2StorageMeta.lastWriterFence`. **`<appSupportDir>/telemetry-v2/v2-settings-overlay.json` is the single authoritative store** (unified across `ARCH` & `TEST_PLAN`) for **`lastObservedEnvelopeSha256`, `lastObservedWriterFence`, `perSettingMergeBase: Record<settingKey, unknown>`, and `perSettingBaseDigests: Record<settingKey, string>`**, where **`canonicalSettingSlotDigest(container, key): string = (container && Object.prototype.hasOwnProperty.call(container, key) && container[key] !== undefined) ? 'PRESENT:' + sha256Hex(canonicalJsonStringify(container[key])) : 'ABSENT'`** (distinguishing an absent/deleted key `'ABSENT'` from an explicit `null` value `'PRESENT:' + sha256Hex('null')` on nullable settings such as `lastUpdateCheck: null` at `src/durable-state.ts:124` as well as additions/deletions at `src/durable-state.ts:523, 537`, while sorting plain-object keys recursively so re-parsed unchanged objects compare equal!). `v2.1` detects an active `v1.18.4` write whenever `diskEnvelopeSha256 !== lastObservedEnvelopeSha256` while `lastWriterFence` is unchanged/missing (catching **cold-start settings-only `v1` edits**!) OR whenever legacy `gmConversations` / `dailyStoreState` reappear (`legacyWriterActiveUntilMs = nowMs + 300_000`).
   - **Tagged-Presence Canonical-Digest Per-Setting 3-Way Merge & Zero Raw Re-Serialization:**
     1. Import any incoming `v1.18.4` telemetry deltas non-destructively into `telemetry-v2/` shards, and perform a **field-by-field 3-way merge** across the union of keys in `(base, disk, overlay)` on `appSettings` / `languagePreference` / `customModelPricing` using **`slotDigest(src, k) := canonicalSettingSlotDigest(src, k)`**: let `baseDig = perSettingBaseDigests[k] ?? 'ABSENT'`, `diskDig = slotDigest(disk, k)`, `overlayDig = slotDigest(overlay, k)`, `diskChanged = diskDig !== baseDig`, and `overlayChanged = overlayDig !== baseDig`. Disjoint additions, deletions (`'ABSENT'`), explicit `null` resets (`'PRESENT:...'`), and structured object edits (`!diskChanged && overlayChanged` keeps `overlay` state incl. deletion; `diskChanged && !overlayChanged` adopts `disk` state incl. deletion) preserve **both** sides (`0` false conflict on unchanged object settings and `0` `ABSENT` vs `null` confusion!); on a genuine same-field conflict (`diskChanged && overlayChanged && diskDig !== overlayDig`), choose `overlay.fieldUpdatedAtMs[k] >= diskMtimeMs ? overlay : disk` for key `k` and update `perSettingMergeBase` + `perSettingBaseDigests[k]` in `telemetry-v2/v2-settings-overlay.json`.
     2. While `legacyWriterActiveUntilMs > nowMs`, `v2.1` writes settings edits (`150 ms`) strictly to `v2-settings-overlay.json` (never re-serializing raw legacy `state-v1.json`), folding the 3-way-merged settings into a freshly scrubbed `<= 1,500,000 B` `state-v1.json` at the throttled `5-minute` re-slim boundary;
     3. Display a non-blocking upgrade banner in Overview & Settings (`检测到另一宿主窗口仍在运行旧版 v1.18.4，建议同步升级以完成存储瘦身`).

4. **Window- & Generation-Fenced Async Sidecar Delivery + Dedicated `global.v2StorageMeta.v2Workspaces` Map Physically Separate from Legacy `workspaces`:**
   - **Window- & Workspace-Generation Fencing on Every Async Continuation (`src/app/sidecar-runtime.ts:1397, 4763, 4824-4829, 6423-6424`):** Switching workspaces in Sidecar invokes `MonitorStore.resetAndInit(workspaceState)`, increments `windowWorkspaceGeneration[windowId]`, partitions `allTrajectoryUsages` per `windowId`, and fences **every** async continuation (`fetchGM` / `gmTracker` at `L4824-4829`) by `(pollWindowId, pollBackendEpoch, pollWorkspaceGeneration)`, filtering `recordGMConversations()` strictly to that window's workspace roots!
   - **Dedicated `global.v2StorageMeta.v2Workspaces` Structural Map Physically Separate from Legacy `state.workspaces` (`src/durable-state.ts:492, 498, 506`, `src/app/sidecar-runtime.ts:1397, 6401`):** Because `v1.18.4` Sidecar accepts arbitrary non-empty workspace strings (`L6401`) and indexes flat `state.workspaces[primaryRoot]` (`L1397`), storing v2 hashed keys inside flat `state.workspaces` would still collide whenever an existing legacy literal key `k` (or a `v1.18.4` downgrade write to `state.workspaces[k]`) literally equals `'v2ws:' + sha256Hex24(...)`! Therefore — locked identically across `README.md`, `ARCHITECTURE_DEV_SPEC.md`, and `TEST_TOS_CROSSPLATFORM_PLAN.md` — **`v2.1` stores all v2 structural workspace buckets (single-root AND multi-root alike, keyed by `wsKey = 'v2ws:' + sha256Hex24(JSON.stringify(canonicalSortedRoots))`) at the exact serialized path `global.v2StorageMeta.v2Workspaces[wsKey]`** (preserved verbatim by `v1.18.4`'s `parseStateFile()` at `src/durable-state.ts:492, 506`!) paired with `global.v2StorageMeta.workspaceIndex[wsKey]` and `global.v2StorageMeta.prunedWorkspaceTombstones[wsKey]`, **physically separate from legacy `state.workspaces[literalV1Key]`** (which `v2.1` treats strictly as a read-import / legacy-coexistence source, retaining ambiguous legacy `|` entries conservatively without guessing). Temp (`> 24h`, `0` live claims) and deleted local (`ENOENT`, `> 14d`) workspaces record tombstones `{ deletedAtMs, generation }`. Deleting `~/.gemini/antigravity/worktrees/*` never deletes `telemetry-v2/conversations/*` or `topology-edges`.

5. **`DurableState` Ingress + Egress Cloning/Freezing, ABA-Safe Generation Digests & Dual-Deadline Timers (`src/durable-state.ts:3091-3135, 3674, 3718, 3730`):**
   - Structural-clone and `deepFreeze()` values **both on ingress inside `update(key, value)` / `_set()` (`src/durable-state.ts:3718, 3730`) AND on egress in `_createBucket().get()` (`L3674`)** + `this._baseData`, so callers retaining a reference passed to `update()` cannot mutate `this._data` after the call or desynchronize `_diskCommittedSliceDigests` / `_diskCommittedFenceSeq` across intervening peer writes!
   - Compare dirty slice digests against `_diskCommittedFenceSeq` & `_diskCommittedSliceDigests` (updating baseline digests on peer reload so `A → peer B → local A` always persists!).
   - Schedule `Math.min(_settingsDeadline150ms, _telemetryDeadline3000ms)` with independent bounded `maxWait` (`500 ms` settings / `10,000 ms` telemetry).

6. **Legacy-Compatible Colon-Delimited Lock Header, Strict `(rank, canonicalKey)` Total Lock Order & Zero-Empty-Window Publishing (`src/core/sharded-json-store.ts [NEW v2.1]` & `src/durable-state.ts:2667, 2741, 2763, 2810`):**
   - **Strict Total Lock Order on `(rank, canonicalKey)`:** Multi-lock acquisitions sort strictly by `(rank, canonicalKey)` in UTF-8 code-point order:
     - `Rank 1`: `telemetry-v2/manifest.lock`
     - `Rank 2`: `telemetry-v2/conversations-index.lock`
     - `Rank 3`: `telemetry-v2/conversations/<encodedId>.lock` (sorted lexicographically by `<encodedId>`)
     - `Rank 4`: `telemetry-v2/daily-archive/<YYYY-MM>.lock` (sorted lexicographically by `<YYYY-MM>`)
     - `Rank 5`: `telemetry-v2/<store>.lock` sorted alphabetically: `activity-recent.lock` → `daily-ledger-active.lock` → `gm-accounting.lock` → `quota-history.lock` → `topology-edges.lock`
     - `Rank 6`: `state-v1.json.lock`.
   - **`v1.18.4`-Compatible Colon-Delimited Lock Wire Format (`src/durable-state.ts:2667`):** Never write JSON into `state-v1.json.lock`. All lockfiles use:
     `${pid}:${effectiveNowMs}:${nonce}:${localHostId}:${bootId}:${processStartTime}:${fenceSeq}:${heartbeatMs}\n`
     (`v1.18.4` reads fields `0..3` cleanly; `v2.1` reads fields `0..7`!).
   - **Pre-Populated Staging Publish (POSIX & NTFS) + Zero Age-Only Reclaim of Unidentified Empty Locks (`src/durable-state.ts:2741, 2821`):** Always write and `handle.sync()` the full colon header into `.lock.init.<pid>.<nonce>` *before* publishing to `<target>.lock` via atomic `fs.promises.link(initPath, lockPath)` on **both POSIX and Windows NTFS** (falling back to `open('wx')` **only** when `link()` returns `EXDEV` / `EOPNOTSUPP` / `ENOSYS`, and rethrowing all non-`EEXIST` errors!). **Never reclaim an unidentified `0`-byte siblingless `<target>.lock` (`src/durable-state.ts:2821`) on `mtime` age alone — even past `60_000 ms`!** Reclaiming any lock requires **positive dead-owner evidence** (a parsed `holderPid` confirmed dead via `checkPidAlive(holderPid) === false` or `(bootId, processStartTime)` mismatch) or an explicit user-invoked offline recovery command; any unidentified `0`-byte lock (including a siblingless `v1.18.4` `open('wx')` initializer paused `> 60s` before writing its PID) **defers cleanly (`ELOCKDEFERRED`, retaining dirty keys in RAM)** rather than breaking exclusion! Re-verify `(ino, nonce, fenceSeq)` ownership immediately before every protected rename.
   - **Windows NTFS Backoff (`EPERM` / `EBUSY` / `EACCES`):** Monotonic jittered backoff (`15ms → 35ms → 80ms → 180ms → 400ms`, async `setTimeout` in runtime stores, non-spinning `Atomics.wait` in sync CLI/rules helpers at `src/global-rules.ts:303-320` and `src/cli/install-app-plugin-entry.ts:948`).

### 2.2 Value-Hash-Bound Memento Reconciliation & `CAST(value AS BLOB)` Byte Budget (`src/durable-state.ts:3665-3694`, `src/extension.ts:4509`)
- **Two Hazards Solved Together:**
  1. *2nd-Window Re-Seeding:* Un-gated `fallback.get()` (`src/durable-state.ts:3680`) re-seeds `5.52 MB` into `_data` after `state-v1.json` is slimmed.
  2. *Intervening `v1.18.4` Memento Write Between Import & Delete + CJK UTF-8 Byte Undercount:* Legacy `v1.18.4` writes Memento first at `src/durable-state.ts:3688`, so a scope-only receipt could delete a newer value written by an uncooperative `v1.18.4` peer between import and delete; meanwhile `customModelPricing` (`~139 KB`) exceeds `64 KB`, and SQLite `length(value)` on `TEXT` counts Unicode characters rather than UTF-8 bytes (`22,000` Han chars = `22,000` chars but `66,000` UTF-8 bytes!).
- **Authoritative Solution:**
  ```ts
  /** Scalar-only bootstrap keys mirrored to VS Code Memento after v2 reconciliation (< 1 KB total). */
  export const MEMENTO_FALLBACK_ALLOWLIST: ReadonlySet<string> = new Set([
      'languagePreference',
      'displayLanguage',
      'schemaMigratedV2',
      'lastKnownVersion',
  ]);
  export const MEMENTO_MAX_VALUE_BYTES = 4_096; // Verified via Buffer.byteLength(json, 'utf8') <= 4_096
  ```
  1. **Continuous value-digest reconciliation (`reconcileMementoBeforeSweep`):** On every IDE activation/workspace open, including previously swept scopes, check only own top-level properties explicitly registered for that scope's versioned migration (e.g. `dailyStoreState` in global scope). Preserve new or changed registered values via their type-specific import and privacy rules before committing `sweptMementoScopes[scopeId] = { manifestGen, importedKeyDigests, importCommitted: true, cleanupCompleted: false }`. Never use the complement of `MEMENTO_FALLBACK_ALLOWLIST` as a migration or removal list. Settings, bootstrap properties and unrecognized properties remain intact; unknown contents are not copied to telemetry. Hash receipts by `(database identity, exact extension row key, property, value digest)`; counts or a scope-only receipt are insufficient.
  2. **Live Hosts ALWAYS Stay in `'deferred_coexistence'` vs Offline Zero-Host Exclusive `state.vscdb` Sweep (`src/durable-state.ts:3688` & VS Code `Memento.update`):** Separate import from deletion! Because an already-running pre-upgrade `v1.18.4` Extension Host loaded into RAM before an on-disk VSIX upgrade emits **zero `v2` heartbeats** yet calls `await fallback.update(key, value)` *before* acquiring `state-v1.json.lock` (`src/durable-state.ts:3688`), AND VS Code's `Memento.update(key, undefined)` API provides **no expected-value atomic CAS argument**, **no live in-process IDE Extension Host can ever race-freely delete legacy Memento keys**:
     - **Mandatory Live Host Mode (`'deferred_coexistence'`, Zero Live `Memento.update(key, undefined)` Calls):** Every live `v2.1` IDE Extension Host runs `reconcileMementoBeforeSweep()`, immediately engages `_createBucket()`'s `< 1 KB` `MEMENTO_FALLBACK_ALLOWLIST` bidirectional read/write block (`0` new bloated Memento writes and `0` 2nd-window re-seeding), **NEVER calls live `Memento.update(key, undefined)` deletion on legacy keys**, and **always** remains in **`'deferred_coexistence'`** (`sweptMementoScopes[scopeId] = { ..., importCommitted: true, cleanupCompleted: false, cleanupStatus: 'deferred_coexistence', sizeGateStatus: 'deferred_coexistence' }`), deferring the `<= 65,536 B` (`64 KiB`) `ItemTable` gate while any IDE host is running so pre-upgrade in-RAM or concurrent `v1` Memento writes are never clobbered!
     - **Offline zero-host `BEGIN IMMEDIATE` maintenance (property-only, never delete a row):** Require `0` installed `< 2.0.0` extensions across profiles and verifiable exclusion of IDE/Extension Host/DB writers through verification and commit; if unavailable, defer. Enumerate the owned global/workspace `state.vscdb` files once by physical identity, acquire their SQLite write transactions in stable path order **before** the §2.1 ranked storage locks (including `state-v1.json.lock`); recheck identity, census and lock ownership before mutation. In each database `SELECT value FROM ItemTable WHERE key = ? COLLATE BINARY` using the exact registered extension key (`src/legacy-migration.ts:352,387`): the value is **one extension-wide JSON object**, not one row per property. Validate the containing object, source encoding/type and unique property names losslessly; preserve all other values, including settings, bootstrap keys, unknown nested objects and integers beyond JS safe range. Stage removal only for registered telemetry properties for which the current, scope-qualified digest has been imported and the sanitized durable destination re-read and verified. Use a lossless JSON edit and `UPDATE ItemTable SET value = ? WHERE key = ? COLLATE BINARY AND typeof(value) = ? AND CAST(value AS BLOB) = ?` with same storage class and original bytes; require one changed row for each planned update (missing row or nothing to remove is a no-op). No whole-row delete, wildcard discovery, or unknown-field pruning to meet a budget. Invalid/ambiguous input, unexpected row count, CAS mismatch, changed census, insufficient space or unverified import => rollback outstanding transactions and leave cleanup incomplete.
  3. **Gate and crash ordering:** After import, `_createBucket()` blocks `fallback.get`/`fallback.update` outside `MEMENTO_FALLBACK_ALLOWLIST` and limits mirrored values to `4,096` encoded bytes. Before any SQLite commit, verify the whole projected survivor set and aggregate the retained exact owned-row bytes across distinct global and workspace DBs (`SELECT COALESCE(SUM(length(CAST(value AS BLOB))), 0) FROM ItemTable WHERE key = ? COLLATE BINARY` per DB; no substring match; global **sum** `<= 65,536 B`). If retained preferences/unknown data alone exceed the limit, fail the gate without discarding them. Read back updated objects and verify all untargeted properties unchanged, then commit SQLite, re-read across all distinct DBs under the offline guard, and **only then** durably record `cleanupCompleted: true, cleanupStatus: 'completed_offline', sizeGateStatus: 'enforced'`. Never claim atomicity across independent DB commits and the filesystem: after interruption, verified imports survive, partial DB completion stays unacknowledged, and an idempotent retry rechecks receipts, row data and the aggregate before reporting completion.

### 2.3 Phase-0 Correctness, Sidecar Identity & Cooperative Installer Checklist

| ID | Verified Source Location | Root Cause | Phase-0 Engineering Fix (`Planned Gate / 待执行门禁`) |
| --- | --- | --- | --- |
| **P0-1** | `src/monitor-store.ts:10-15,184-230`, `src/durable-state.ts:484,2667,2810,3091,3674,4071`, `src/app/sidecar-runtime.ts:1397,4763,6424` | `27.33 MB` `state-v1.json`, non-atomic multi-file overwrite, lock format/order mismatch, window bleed on workspace switch | Keep `version: 1`, immutable `.g<gen>.json` shards + independent complete same-generation recovery image + dual durable commit receipts before ACK/first slimming (§2.1); all-platform previous-root retention `manifest.prev.json` `>= 2`-checkpoint (`>= 60s`) pinning (`G0 -> G1`-only unslimmed fallback; POSIX file + per-subdir `fsync` vs `win32` `FlushFileBuffers`) + `manifest.json` 2PC + sanitized `v1-rollback.json.gz`, v1 colon lock header + strict `(rank, key)` order, window-scoped `MonitorStore` + `allTrajectoryUsages` generation rebind |
| **P0-2** | `src/durable-state.ts:3677-3690`, `src/extension.ts:4509`, `src/core/pricing-validation.ts:66,108` | Large Memento IPC, re-seeding and pre-upgrade host write races; large custom pricing settings must survive | §2.2: gate live reads/writes; online hosts stay `'deferred_coexistence'`. Only the offline zero-host pass may update a verified owned JSON row under both locks, removing registered, durably imported telemetry **properties only**; measure the sum of exact owned rows across DBs (`<= 65,536 B`) and preserve preferences even when the gate fails. |
| **P0-3** | `src/cli/install-app-plugin-entry.ts:2262,2475-2583` (`scripts/install-app-plugin.mjs`) | Wedged Sidecar (`TCP` open, `/api/health` timeout) vs live Sidecar after port handoff to an unrelated stalled listener | Sidecar writes `<sidecarDataDir>/runtime-instance.json` (`{ instanceId, pid, processStartTime, version, buildId, listeningPort, heartbeatAtMs }`); `--status` checks `/api/health` (`3s`, verifying matching `instanceId` & `pid`), and on timeout checks `(checkPidAlive && startTimeMatch)` **PLUS current socket ownership** (`lsof -Pan -p <pid> -iTCP:<port> -sTCP:LISTEN` / Windows `Get-NetTCPConnection -OwningProcess <pid>`) -> reports **`wedged: true`** ONLY when `pid` still owns `listeningPort`, else **`healthStatus: 'unknown', wedged: false`** (user toggle reload only!) |
| **P0-4** | `src/activity/tracker.ts:542`, `helpers.ts:316`, `src/gm/tracker.ts:1113,1511,1560,2554`, `src/tracker.ts:386` | Legacy serializers persist 40–80 char prompts/responses, `checkpointSummaries`/`systemContextItems` `fullText`, `gitOriginUrl` credentials, and `__shared__` errors | Allowlist metadata serializers, `sanitizeGitRemoteUrl()`, per-`accountHash` error codes, pre-render `effectiveIncludeTabs` + `privacyMasked` snapshot cache/ETag separation (`sidecar-runtime.ts:5656`), and gunzip-verified sanitized `v1-rollback.json.gz` |
| **P1-1** | `src/gm/parser.ts:657-755`, `src/gm/tracker.ts:89-129` | `82–85%` GM calls omit `createdAt`; `0%` populate `tokenBreakdownGroups` / `toolNames` on App `2.38` / Gemini 4 | Fuse passively with resumable O(1) streaming `transcript_full.jsonl` scanner (`>= 99%` timestamp recovery on unambiguously matched transcript-backed calls) + `static-context-sizer.ts [NEW v2.1]` (§3) |
| **P1-2** | `src/core/swarm-registry.ts:34,724,1739`, `src/cli-usage-scanner.ts:1217-1294` | Fallback parent schema, raw DB copies and checkpoints across streamed DB/WAL pairs invalidate naive lineage reads | §3.5: Tier 1 requires kernel-enforced read-only conditions, Tier 2 only a sealed standalone DB, Tier 3 only demonstrably point-in-time input outside `telemetry-v2/**`; absent proof, use permitted RPC/JSON with SQLite unavailable. Fixed metadata-only edges deduplicate by `JSON.stringify([childId, parentId])`; preserve 4-slash UNC and proven-prefix fork accounting. |
| **P1-3** | `src/core/transcript-scanner.ts [NEW v2.1]` | Interleaved Swarm streams (`0323401e`, `599` regressions), ambiguous unlabeled heads, intent-only/no-pre-baseline `CHECKPOINT` | Demultiplexed `O(n)` `partitionTranscriptBranches` with ambiguity abstention, `O(n)` `intentOnly`-vetoed & `isCompactionCompleted`/`completed`-normalized index-aware pre+post `CHECKPOINT` completion check, in-place `PLANNER(k)` retry preservation & `isRewound` propagation (§3.2) |
| **P1-4** | `src/rpc-client.ts:314,352`, `src/tracker.ts:1093`, `src/core/agy-usage-cli.ts:856`, `src/app/sidecar-runtime.ts:4971` | Byte-budget/timeout loops, thundering-herd status/CLI spawns, passive-poll keepawake | Pre-I/O fenced `shared-rpc-lease.json` keyed by `(method, sharedBackendFingerprint)`, `X-Monitor-Client-Active` `30s` Sidecar UI lease, minimized IDE trajectory backoff (`60s`), typed circuit breakers incl. active oversized cascades (§1.1) |
| **P1-5** | `src/cli/install-app-plugin-entry.ts:1431,1667-1674,1887` | First-install post-rename failure leaves dir; uncooperative host can race private `config.json` write | Pre-rename staging validation + `createdTargetGeneration` rollback; **prefer official `agy plugin enable` and skip direct `config.json` write (requesting manual UI toggle enablement) whenever official writer or proven exclusive offline ownership is unavailable**; mandatory `SHA256SUMS.txt` |
| **B-1..B-8** | `src/activity-panel.ts:4856,5409`, `src/statusbar.ts:152,476,1218`, `src/tooltip-budget.ts:243,285,875,1095,1106`, `src/extension.ts:3894,3917,5304,5313,6524`, `src/cli/agy-statusline-entry.ts:270,980` | `50%` statusbar warn bug, USD leak, log spam, CJK/flag/keycap terminal clipping, `tooltip-budget` `L1095/L1106` Base64/link slicing | `ProjectedSessionObservation` (`65%/85%`), `resolvePricingDetail` + `currency.ts`, diff-only local-ISO logs, full emoji/East-Asian 2-col grapheme width at both CLI stages, **3 hard tooltip ceilings (`rawB64 <= 2,400` chars, full `data:image/` `URI <= 3,200` chars, SVG-mode `TOOLTIP_MAX_CHARS_SVG = 5200 <= 5,200` chars vs compact text-only `TOOLTIP_MAX_CHARS = 3500 <= 3,500` chars)** + post-`L1095` & post-`L1106` intact `command:` link assertion (§7.4, §7.6) |

---

## 3. Dual-Source Telemetry Fusion, Resumable JSONL, Honest SQLite 3-Tier WAL & 7+1 Context Math

### 3.1 Core TypeScript Data Schemas (`src/core/v2-schemas.ts [NEW v2.1]`)

```ts
export type CanonicalTabId = 'overview' | 'requests' | 'sessions' | 'context' | 'usage' | 'quotas' | 'settings';
export type UtilityDestinationId = 'about';
export type ThemeMode = 'auto' | 'light' | 'dark' | 'paper' | 'ink';
export type EffectiveThemeId = 'light' | 'dark' | 'paper' | 'ink' | 'hc-dark' | 'hc-light';
export type AutoThemePair = 'light-dark' | 'paper-ink';
export type CopyRegister = 'plain' | 'technical';
export type LanguagePreference = 'auto' | 'zh' | 'en' | 'both'; // Matches src/i18n-core.ts:13
export type ToolPruningThreshold = 'off' | 32000 | 16000 | 8000 | 4000; // Matches PRD.md §5.6 (Off / >32K / >16K / >8K / >4K)
export type CacheProviderModel = 'gemini_implicit_lru' | 'anthropic_ephemeral_1h' | 'anthropic_ephemeral_5m' | 'unreported';
export type EmpiricalCacheBand = 'high' | 'moderate' | 'aging' | 'low_residual' | 'likely_cold' | 'unknown';
export type QuotaHorizonWindowKind = '5h' | '7d' | 'custom'; // Extends QuotaHorizonWindow at src/quota-runway.ts:65, 392-394 [EXTENDED IN v2.1] to preserve 'custom'
export type QuotaForecastState =
    | 'reset_pending'
    | 'exhausted'
    | 'insufficient_samples'
    | 'reset_time_unknown'
    | 'depletes_before_reset'
    | 'stale_projection_reanchoring'
    | 'safe_until_reset';

/**
 * Honest Provenance Taxonomy (preserving src/core/context-display.ts:15,82 & src/gm/parser.ts:1166 distinctions):
 * - 'exact': Measured host RPC contextTokensUsed (NOT checkpointer fallback) OR complete non-negative non-overlapping server tokenBreakdownGroups ONLY.
 * - 'step_estimated': Checkpointer estimatedTokensUsed (including gm/parser.ts:1166 fallback into contextTokensUsed) or trajectory step-level estimate.
 * - 'reconciled_estimate': Byte/BPT-weighted slices or Turn-1 fixed residual reconciled to sum === usedTokens.
 * - 'unavailable': Telemetry not reported by current model/transport (usedTokens === null; never coerced to exact 0).
 */
export type DataProvenance = 'exact' | 'step_estimated' | 'reconciled_estimate' | 'unavailable';

export type ContextPartitionKey =
    | 'chat'         // --c1 Fog Steel        | acm-pat-solid   | USER_INPUT + assistant reply + CHECKPOINT + SYSTEM_MESSAGE + media
    | 'skills'       // --c2 Pine Sage        | acm-pat-sage    | Injected SKILL.md YAML frontmatter catalog (deduped slug + realpath)
    | 'rules'        // --c3 Warm Sand        | acm-pat-hatch45 | Single active global rules file + active workspace GEMINI/AGENTS.md
    | 'tool_results' // --c4 Dusty Terracotta | acm-pat-bayer   | Transcript GENERIC step tool return payloads (incl. read_file bodies)
    | 'tool_calls'   // --c5 Slate Teal       | acm-pat-cross   | Transcript PLANNER_RESPONSE.tool_calls[].args (invoked calls only)
    | 'system'       // --c6 Stone Gray       | acm-pat-wash    | Clamped Turn-1 fixed residual (System prompt + declared tool/MCP schemas)
    | 'thinking'     // --c7 Cool Ash         | acm-pat-dots    | Retained unstripped thinking tokens in active context window
    | 'free';        // --ed-control-border   | acm-pat-free    | Exact max(0, activeLimitTokens - usedTokens) ONLY when BOTH usedTokensProvenance==='exact' && limitTokensProvenance==='exact'

/**
 * Server-Issued, Principal/Window/File-Generation Bound Inspection Reference (ZERO raw text stored!).
 * Client receives only the opaque `inspectRef` string minted by the backend for the authorized window/session;
 * the backend resolves `ServerBoundInspectTarget` in memory and verifies `fstat(fd)` `(dev, ino, mtimeMs, size)` before reading!
 */
export interface ServerBoundInspectTarget {
    readonly inspectRef: string;          // Short-TTL (15m) opaque random capability token bound to verified (principalScope, verifiedPrincipalId, sessionId, boundWindowId, accountHash)
    readonly principalScope: 'ide_webview_ipc' | 'sidecar_session' | 'sidecar_sdk';
    readonly verifiedPrincipalId: string; // Authenticated user/subject principal ID (shared across two paired windows of the SAME user, distinct across different principals — NEVER sessionTokenHash or transport literal!)
    readonly sessionId: string;           // Per-tab/panel session capability ID (rec.id in activeSessions at src/app/sidecar-server.ts:1070,1507 | webviewInstanceUuid | sdkPanelSessionId)
    readonly boundWindowId: string;       // Server-issued window identity bound 1:1 on the session record (winA !== winB across two paired windows of the same principal!)
    readonly accountHash: string;
    readonly kind: 'static_file' | 'transcript_step' | 'skill_frontmatter' | 'mcp_config_summary';
    readonly expectedDev?: number;        // Verified via fs.fstatSync(fd) on open to defeat TOCTOU rotation!
    readonly expectedIno?: number;
    readonly expectedMtimeMs?: number;
    readonly expectedSize?: number;
    readonly cascadeId?: string;
    readonly branchId?: string;
    readonly recordByteOffset?: number;
    readonly recordByteLength?: number;
    readonly stepIndex?: number;
    readonly toolCallIndex?: number;
    readonly field?: 'content' | 'thinking' | 'tool_args' | 'tool_result' | 'checkpoint';
    readonly fileSlot?: 'active_global_rules' | 'workspace_gemini' | 'workspace_agents' | 'mcp_config' | 'skill';
    readonly skillId?: string;
}

/** Unified sanitized MCP config summary DTO (identical across IDE Webview, Sidecar HTTP/SDK & Tests). */
export interface SanitizedMcpServerSummary {
    readonly serverName: string;
    readonly transport: 'stdio' | 'sse' | 'http' | 'unknown';
    readonly enabled: boolean;
    readonly commandBasename: string | null; // Basename only (e.g. "npx"), never full args or URLs with tokens
    readonly argCount: number;
    readonly envKeyNames: readonly string[]; // Key names ONLY; all values unconditionally omitted/[REDACTED]
}

export interface ContextPartitionItem {
    readonly id: string;
    readonly partition: Exclude<ContextPartitionKey, 'free'>;
    readonly label: string;                  // Pre-redacted before serialization when privacyMasked === true
    readonly subLabel?: string;
    readonly tag?: 'global' | 'project' | 'skill' | 'mcp' | 'shell' | 'read' | 'checkpoint' | 'media' | 'estimated';
    readonly tokens: number;
    readonly asciiBytes: number | null;      // Preserved separately from nonAsciiUtf8Bytes so estimateTokens() is deterministic!
    readonly nonAsciiUtf8Bytes: number | null;
    readonly rawBytes: number | null;        // asciiBytes + nonAsciiUtf8Bytes (null for residual 'system' or media-only)
    readonly rawBytesExact: boolean;
    readonly repeatCount: number;
    readonly provenance: DataProvenance;
    readonly slimmingAction?: {
        readonly kind: 'openGlobalRulesEditor' | 'copyTrimAdvice' | 'copyHandoffBrief' | 'jumpToTurn';
        readonly targetId?: string;
        readonly turnIndex?: number;
    };
    readonly inspectRef?: string;            // Server-minted capability token (never a client-forged file path or raw offset!)
}

export interface ContextHealthScorecard {
    readonly status: 'ready' | 'fresh_empty';
    readonly overallScore: number | null;    // null when 'fresh_empty'; else Math.round(0.30*cache + 0.20*leanStart + 0.25*pace + 0.25*reliability)
    readonly grade: 'excellent' | 'good' | 'fair' | 'needs_care' | 'no_data';
    readonly subScores: {
        readonly cache: number | null;       // Weight 0.30 (neutral 75 fallback if all calls are 'unreported')
        readonly leanStart: number | null;   // Weight 0.20 (100 when B_fixed_eff <= 5% of activeLimitTokens)
        readonly pace: number | null;        // Weight 0.25 (100 when medianPositiveDelta <= 1% of activeLimitTokens)
        readonly reliability: number | null; // Weight 0.25 (100 at 0% error/retry, 0 at >=20% failed/retried calls)
    };
    readonly headroomTurns: number | null;   // Math.floor(max(0, activeLimitTokens - usedTokens) / medianPositiveDelta) — strictly floor, never round!
    readonly medianTurnDeltaTokens: number | null;
}

/** Antigravity 5-Stage Non-Overlapping Native Turn Waterfall (exact integer-ms conservation). */
export interface NativeTurnWaterfall {
    readonly callKey: string;
    readonly cascadeId: string;
    readonly branchId: string;
    readonly stepIndex: number;
    readonly turnIndex: number;
    readonly timestampMs: number | null;
    readonly timestampSource: 'gm_exact' | 'transcript_fused' | 'unavailable';
    readonly modelDisplay: string;
    readonly apiProvider: string;
    readonly isRewound: boolean;
    readonly isCompactionTurn: boolean;
    readonly stages: {
        /** Exclusive gap attribution: each inter-call pause [call_i.endMs, call_{i+1}.startMs] is assigned ONCE:
         *  - if either timestamp is missing -> null (gapUnavailableReason: 'missing_timestamps');
         *  - else if call_{i+1}.startMs < call_i.endMs (concurrent/skew overlap) -> null (gapUnavailableReason: 'concurrent_overlap', 0% width, never negative!);
         *  - else if call_i.toolCalls.length > 0 -> call_i.toolExecutionGapMs = pauseMs (and call_{i+1}.idleGapMs = 0);
         *  - else -> call_i.toolExecutionGapMs = null and call_{i+1}.idleGapMs = pauseMs! */
        readonly idleGapMs: number | null;
        readonly gapUnavailableReason?: 'missing_timestamps' | 'concurrent_overlap' | null;
        readonly cacheCheckState: EmpiricalCacheReadout;
        /** Raw-missingness-preserving duration parser (`parseOptionalDurationSeconds(raw): number | null` added alongside
         *  `src/gm/parser.ts:62`, NEVER feeding `parseDuration()`'s zero-coerced `0` fallback for missing/empty/malformed fields!):
         *  sanitizeDurationMs(rawSeconds: number | null | undefined):
         *  if (typeof rawSeconds !== 'number' || !Number.isFinite(rawSeconds) || rawSeconds < 0) return null;
         *  const ms = Math.round(rawSeconds * 1000); return Number.isSafeInteger(ms) && ms >= 0 ? ms : null; */
        readonly ttftMs: number | null;              // sanitizeDurationMs(ttftSecondsRaw) (null when missing/malformed, < 0, non-finite, or > MAX_SAFE_INTEGER ms; 0 ONLY when upstream explicitly reported 0s)
        readonly thinkingMsEst: number | null;       // (outputTotal === 0 && thinkingTokens === 0) ? 0 : (totalStreamingMs === null ? null : min(totalStreamingMs, max(0, round(totalStreamingMs * clamp01(thinkingTokens / max(1, outputTotal)))))) (0 when outputTokens===0 && thinkingTokens===0 per PRD:266; null 'unavailable' when streamingDuration is missing with positive output/thinking tokens!)
        readonly decodeMsEst: number | null;         // totalStreamingMs === null ? null : (totalStreamingMs - (thinkingMsEst ?? 0)) (exact conservation when totalStreamingMs !== null: thinkingMsEst + decodeMsEst === totalStreamingMs!)
        readonly totalStreamingMs: number | null;    // sanitizeDurationMs(streamingSecondsRaw) (null when missing/malformed — never coerced to 0!)
        readonly activeCallDurationMs: number | null;// (ttftMs === null && totalStreamingMs === null) ? null : (Number.isSafeInteger((ttftMs ?? 0) + (totalStreamingMs ?? 0)) ? (ttftMs ?? 0) + (totalStreamingMs ?? 0) : null)
        readonly durationProvenance: 'measured' | 'lower_bound' | 'unavailable'; // 'measured' when BOTH ttftMs!==null && totalStreamingMs!==null; 'lower_bound' when exactly ONE phase is known (>= lower bound badge, missing phase kept null); 'unavailable' when both are null!
        readonly toolExecutionGapMs: number | null;  // Shown ONLY when toolCalls.length > 0 and non-overlapping (~估算)
    };
    readonly decodeTokPerSec: number | null;         // Requires totalStreamingMs >= 300 && outputTotal >= 20; 1-dec round
    readonly speedUnavailableReason: 'short_sample' | 'waiting_ttft' | 'zero_output' | 'missing_timing' | null;
    readonly costUsdWithCache: number | null;        // Computed independently of cache eligibility (includes thinking rate!)
    readonly costUsdWithoutCache: number | null;
    readonly netCacheCostDeltaPct: number | null;
    readonly toolCalls: readonly { readonly name: string; readonly argBytes: number; readonly resultBytes: number }[];
    readonly retryCount: number;
    readonly hasError: boolean;
    readonly stopReason: string | null;
}
```

### 3.2 Resumable O(1)-Memory Streaming `transcript` Scanner & Demultiplexed Rewind Machine (`src/core/transcript-scanner.ts [NEW v2.1]`)

#### A. Resumable Lexer Progress, Bounded Metadata Depth & Coverage Honesty
1. **Discovery & Containment:** Scan `~/.gemini/antigravity/brain/<cascadeId>/.system_generated/logs/transcript_full.jsonl` (fallback `transcript.jsonl` in `.system_generated/logs/`). Verify `fs.realpathSync(filePath)` is a regular file strictly inside `fs.realpathSync(brainRoot)`.
2. **`StringDecoder('utf8')`, BOM Strip & Non-Advancing Partial-EOF Cursor:** Stream `64 KB` chunks through `new StringDecoder('utf8')`, strip leading UTF-8 BOM (`0xEF 0xBB 0xBF`) at offset `0`, track exact `\n` (`1 B`) vs `\r\n` (`2 B`) byte offsets, and hold `committedRecordByteOffset` at the last `0x0A` (`\n`) when EOF ends mid-line (zero `SyntaxError` on concurrent host writes, replacing the unbounded `carry` / EOF-parse behavior in `src/cli-usage-scanner.ts:949-1022`).
3. **Append-Safe File Identity, Full Pending Decoder/Lexer State & Unified `16 MiB` Tick Budget (`MAX_DISTINCT_TOOLS_PER_CONVERSATION = 256`):**
   - Separate **immutable file identity `{ cascadeId, dev, ino, headHash16 }`** from **mutable append progress `{ lastSeenSize, lastSeenMtimeMs, committedRecordByteOffset, pendingUtf8LeadBytesHex, resumableLexerState, transcriptCoverage, unscannedRecordCount, ambiguousRecordCount, skippedOversizeRecordCount }`** in `transcript-meta-cache.json`: when `size >= lastSeenSize` and `(dev, ino, headHash16)` match, resume directly from `resumableLexerState?.scanByteOffset ?? committedRecordByteOffset` without losing progress on live host appends! (Truncations `size < lastSeenSize` or `(dev, ino, headHash16)` rotation reset cleanly to offset `0`.)
   - `resumableLexerState` preserves `{ scanByteOffset, pendingUtf8LeadBytesHex, inString, escapeNext, unicodeEscapeRemaining, braceDepth, pendingKeyPrefix, activeFieldKey, asciiByteAcc, nonAsciiByteAcc }` so arbitrary chunk cuts mid-UTF-8 sequence or mid-JSON key inside a `20 MiB+` single-line tool output advance smoothly across ticks without re-reading byte `0`!
   - Bound JSON nesting depth (`<= 64`; deeper structures count bytes without pushing stack frames) and distinct per-conversation tool names (**`MAX_DISTINCT_TOOLS_PER_CONVERSATION = 256`** unique allowlisted names + `'__other__'`, unified across all docs), keeping heap `O(1)`. Never log `SyntaxError.message`.
   - **Single Unified `16 MiB` Per-Tick Global Byte Budget & Unified `transcriptCoverage` Enum:** Every initial, append, and backfill read charges **one hard `16 MiB` (`16_777_216 B`) per-tick budget** and reports **`transcriptCoverage: 'complete' | 'head_tail_windowed' | 'unavailable'`** (unified across `README`, `ARCH`, and `TEST_PLAN`, alongside separate `unscannedRecordCount` & `ambiguousRecordCount`): on a `> 16 MiB` file (e.g. `90 MiB`), Tick 1 reads `256 KiB` Head + `15.75 MiB` Tail (`= 16.00 MiB`, `transcriptCoverage: 'head_tail_windowed'`); Tick 2 scans any newly appended EOF bytes first (`appendBytes`) and extends the Tail window backward by **at most `max(0, 16 MiB - appendBytes)`** (reaching **at most `31.75 MiB` Tail on Tick 2** when `appendBytes === 0`, and reaching `>= 32 MiB` Tail + middle-gap backfill across subsequent `<= 16 MiB` / `4 MiB` idle ticks until `transcriptCoverage === 'complete'` — never reading `16.25 MiB` in a `16 MiB` tick!).
4. **Multimodal `USER_INPUT.media` Metadata & Ephemeral Local Image Preview (`Q3`):** Passive `transcript-scanner.ts` extracts `{ mediaCount, mimeTypes }` (`0` URIs/base64 persisted to disk/state), adding `mediaCount * 512` pre-reconciliation tokens to `W_chat`; on user-opened `ctxtext-inspector.ts` (`§3.6`, `Cache-Control: no-store`), `brainRoot`-contained local image attachments return an ephemeral in-memory `data:image/<png|jpeg|webp|gif>;base64,...` thumbnail preview (`<= 256 KiB` capped, `0` disk/`state-v1.json`/`telemetry-v2`/Memento/`setState` persistence, replaced with a `[已打码图片 / Masked Image]` placeholder card when `privacyMasked === true`, and purged from `#acmPersistentDrawerRoot` DOM on close or mask toggle).

#### B. Ambiguity-Safe Stream Demultiplexing & Positive-Evidence `CHECKPOINT` Rewind Machine
1. **Stage 1 — Stream Demultiplexing with Ambiguity Abstention (`demultiplexConversationStream`):**
   - Partition by explicit `conversation_id` / `trajectory_id` when present.
   - For unlabeled interleaved Swarm records (`0323401e`), match `PLANNER_RESPONSE` records to `targetCascadeId`'s GM calls via `(stepIndex, uncachedInput, outputTotal, cacheRead)` and thread adjacent events by prefix-cache continuity (`|ev.cacheRead - head.lastTotalPrompt| <= tol`). **Ambiguity Abstention Rule (mirroring `src/gm/parser.ts:679`):** If `>= 2` open unlabeled stream heads match an event within tolerance, do **not** guess — place the event in `unassignedStreamEvents` and mark `fusionConfidence: 'partial_ambiguous_stream'` rather than risking false rewinds or cross-worker misattribution!
2. **Stage 2 — `O(n)` Rewind & Positive-Completion `CHECKPOINT` State Machine:**

```ts
export interface ParsedTranscriptBranchResult {
    readonly allEvents: readonly TranscriptStepMeta[];          // Chronological clones with isRewound: boolean
    readonly activeBranch: readonly TranscriptStepMeta[];       // Live context window branch (isRewound: false)
    readonly rewoundSteps: readonly TranscriptStepMeta[];       // Superseded branches/retries (isRewound: true)
    readonly unindexedDiagnostics: readonly TranscriptStepMeta[];
    readonly rewindBoundaries: readonly { readonly lineNo: number; readonly fromStep: number; readonly toStep: number; readonly atMs: number | null }[];
    readonly completedCheckpointIdx: number | null;             // Positive completion evidence ONLY!
    readonly pendingCheckpointIdx: number | null;               // Trailing/intent-only checkpoint without post-compaction planner drop
}

export function partitionTranscriptBranches(
    events: readonly TranscriptStepMeta[],
    forkStepOrOpts?: number | { readonly forkStepIndex?: number | null } | null,
): ParsedTranscriptBranchResult {
    const rawFork = typeof forkStepOrOpts === 'number' ? forkStepOrOpts : forkStepOrOpts?.forkStepIndex;
    const forkFloor = typeof rawFork === 'number' && Number.isSafeInteger(rawFork) && rawFork > 0 ? rawFork : 0;
    const annotated: TranscriptStepMeta[] = events.map(ev => ({ ...ev, isRewound: false }));
    const activeIdxStack: number[] = [];
    const rewoundIndices: number[] = [];
    const unindexedDiagnostics: TranscriptStepMeta[] = [];
    const rewindBoundaries: { lineNo: number; fromStep: number; toStep: number; atMs: number | null }[] = [];
    const stepTypeCounts = new Map<number, Map<TranscriptEventType, number>>();

    const addCount = (step: number, type: TranscriptEventType, delta: 1 | -1) => {
        let m = stepTypeCounts.get(step);
        if (!m) { m = new Map(); stepTypeCounts.set(step, m); }
        const next = (m.get(type) ?? 0) + delta;
        if (next <= 0) { m.delete(type); if (m.size === 0) { stepTypeCounts.delete(step); } }
        else { m.set(type, next); }
    };
    const popTop = () => {
        const idx = activeIdxStack.pop()!;
        annotated[idx] = { ...annotated[idx], isRewound: true };
        addCount(annotated[idx].stepIndex, annotated[idx].type, -1);
        rewoundIndices.push(idx);
    };

    for (let i = 0; i < annotated.length; i++) {
        const ev = annotated[i];
        if (!Number.isSafeInteger(ev.stepIndex) || ev.stepIndex < 0) {
            unindexedDiagnostics.push(ev);
            continue;
        }
        const prev = activeIdxStack.length > 0 ? annotated[activeIdxStack[activeIdxStack.length - 1]] : null;
        const typesAtStep = stepTypeCounts.get(ev.stepIndex);

        if (prev !== null && ev.stepIndex < prev.stepIndex) {
            const rewindFloor = Math.max(ev.stepIndex, forkFloor); // Protects inherited pre-fork prefix < forkStepIndex (PRD:116)!
            rewindBoundaries.push({ lineNo: i, fromStep: prev.stepIndex, toStep: rewindFloor, atMs: ev.createdAtMs });
            while (activeIdxStack.length > 0 && annotated[activeIdxStack[activeIdxStack.length - 1]].stepIndex >= rewindFloor) {
                popTop();
            }
        } else if (prev !== null && ev.stepIndex === prev.stepIndex && ev.stepIndex >= forkFloor) {
            if (ev.type === 'USER_INPUT' && (typesAtStep?.get('USER_INPUT') ?? 0) > 0) {
                rewindBoundaries.push({ lineNo: i, fromStep: prev.stepIndex, toStep: ev.stepIndex, atMs: ev.createdAtMs });
                while (activeIdxStack.length > 0 && annotated[activeIdxStack[activeIdxStack.length - 1]].stepIndex === ev.stepIndex) {
                    popTop();
                }
            } else if (ev.type === 'PLANNER_RESPONSE' && prev.type === 'PLANNER_RESPONSE') {
                popTop(); // In-place retry: pop ONLY trailing PLANNER_RESPONSE(k), preserving USER_INPUT(k) & SYSTEM_MESSAGE(k)
            }
        }
        activeIdxStack.push(i);
        addCount(ev.stepIndex, ev.type, 1);
    }

    const activeBranch = activeIdxStack.map(idx => annotated[idx]);
    // Linear O(n) pre/post planner lookup + intent-only veto (matching src/context-breakdown.ts:1129-1135, 1407)!
    // 1. checkpointIntentOnly === true (payload.intentOnly === true) NEVER counts as full compaction completion.
    // 2. Unmarked checkpoints require BOTH a positive pre-checkpoint planner baseline AND a post-checkpoint planner drop >= 30%!
    const prevPlannerPrompt: (number | null)[] = new Array(activeBranch.length).fill(null);
    const nextPlannerPrompt: (number | null)[] = new Array(activeBranch.length).fill(null);
    let runningPre: number | null = null;
    for (let i = 0; i < activeBranch.length; i++) {
        prevPlannerPrompt[i] = runningPre;
        const p = activeBranch[i].totalPromptTokens;
        if (activeBranch[i].type === 'PLANNER_RESPONSE' && typeof p === 'number' && Number.isFinite(p) && p > 0) {
            runningPre = p;
        }
    }
    let runningPost: number | null = null;
    for (let i = activeBranch.length - 1; i >= 0; i--) {
        nextPlannerPrompt[i] = runningPost;
        const p = activeBranch[i].totalPromptTokens;
        if (activeBranch[i].type === 'PLANNER_RESPONSE' && typeof p === 'number' && Number.isFinite(p) && p > 0) {
            runningPost = p;
        }
    }

    let completedCheckpointIdx: number | null = null;
    let pendingCheckpointIdx: number | null = null;
    for (let i = activeBranch.length - 1; i >= 0; i--) {
        if (activeBranch[i].type !== 'CHECKPOINT') { continue; }
        const cp = activeBranch[i];
        if (cp.checkpointIntentOnly === true) {
            if (pendingCheckpointIdx === null) { pendingCheckpointIdx = i; }
            continue;
        }
        const prePrompt = prevPlannerPrompt[i];
        const postPrompt = nextPlannerPrompt[i];
        const preTok = prePrompt !== null ? Math.min(1_000_000_000_000, Math.floor(prePrompt)) : null;
        const postTok = postPrompt !== null ? Math.min(1_000_000_000_000, Math.floor(postPrompt)) : null;
        // Exact integer cross-product: 10 * postTok <= 7 * preTok (accepts BOTH 100 -> 70 AND 90 -> 63 with 0 IEEE-754 90*0.70=62.99999999999999 drift!)
        const hasDropProof = preTok !== null && preTok > 0 && postTok !== null && (10 * postTok <= 7 * preTok);
        // Index-aware precedence & single completion normalization boundary (unified across PRD:307, ARCH & TEST_PLAN CC-17):
        // - Normalize BOTH normalized `isCompactionCompleted` AND raw transcript `completed` identically (`isMarkedComplete` / `isExplicitlyIncomplete`);
        // - Index 0 (i === 0) with isMarkedComplete === true and no preceding PLANNER_RESPONSE (preTok === null) establishes initial post-compaction baseline directly;
        // - Mid-stream (i > 0) requires !isExplicitlyIncomplete (an explicitly incomplete checkpoint NEVER qualifies even with drop proof!) PLUS either hasDropProof (10 * postTok <= 7 * preTok) or (isMarkedComplete && postTok !== null && postTok > 0 && preTok === null).
        const rawCompleted = (cp as { readonly completed?: boolean }).completed;
        const isExplicitlyIncomplete = cp.isCompactionCompleted === false || rawCompleted === false;
        const isMarkedComplete = !isExplicitlyIncomplete && (cp.isCompactionCompleted === true || rawCompleted === true);
        const isIndex0Baseline = i === 0 && preTok === null && isMarkedComplete;
        const isConfirmedMidStream = i > 0 && !isExplicitlyIncomplete && (
            hasDropProof || (isMarkedComplete && postTok !== null && postTok > 0 && preTok === null)
        );
        if (isIndex0Baseline || isConfirmedMidStream) {
            completedCheckpointIdx = i;
            break;
        }
        if (pendingCheckpointIdx === null) { pendingCheckpointIdx = i; }
    }

    return {
        allEvents: annotated,
        activeBranch,
        rewoundSteps: rewoundIndices.map(idx => annotated[idx]),
        unindexedDiagnostics,
        rewindBoundaries,
        completedCheckpointIdx,
        pendingCheckpointIdx,
    };
}
```

### 3.3 Total Zero-`NaN` 7+1 Context Fusion Math (`src/core/context-anatomy.ts [NEW v2.1]` & `src/core/static-context-sizer.ts [NEW v2.1]`)

1. **Independent Numerator & Limit Provenance (`src/core/context-display.ts:15, 82`, `src/gm/parser.ts:1166`, `src/extension.ts:5276`):**
   - Preserve `limitTokensProvenance` (`'exact'` from measured RPC model config vs `'catalog_fallback'` vs `'unavailable'`) independently of `usedTokensProvenance`. When upstream token usage or limit is absent, keep `usedTokens = null` (`usedTokensProvenance = 'unavailable'`) and/or `activeLimitTokens = null, rawDisplayPct = null` (`limitTokensProvenance = 'unavailable'`), rendering `'—'` and never coercing unavailable to `0`! Label `'free'` space `'exact'` **only when BOTH `usedTokensProvenance === 'exact'` AND `limitTokensProvenance === 'exact'`** (otherwise `'reconciled_estimate'`, or `'unavailable'` when either operand is `null`). When `contextTokensUsed` originates from checkpointer `estimatedTokensUsed` (`src/gm/parser.ts:1166`, `src/extension.ts:5276`), tag `usedTokensProvenance = 'step_estimated'`.
   - Priority-1 server `tokenBreakdownGroups` (`src/gm/parser.ts:1113`) mark partitions `'exact'` **only** when groups provide complete, finite, non-negative (`>= 0`), non-overlapping coverage of all occupied partitions with `sum(groups) === T_used`; otherwise any residual delta is reconciled with `'reconciled_estimate'`.
2. **Priority-2 Hybrid Fusion (`estimateTokens({ asciiBytes, nonAsciiUtf8Bytes }) = Math.ceil(asciiBytes / 3.8 + nonAsciiUtf8Bytes / 1.9)`):**
   - **Step A (`static-context-sizer.ts [NEW v2.1]`):** Retain both `{ asciiBytes, nonAsciiUtf8Bytes }` counts separately on every static and transcript item (`ContextPartitionItem`), measuring the **single active global rules file** (`src/global-rules.ts:30` priority) + active workspace `AGENTS.md`/`GEMINI.md` (`E_rules`), and injected YAML frontmatter of installed `SKILL.md` files deduplicated by **canonical skill slug FIRST + `fs.realpathSync` `(dev, ino)` SECOND** (`E_skills`; `35` symlinked skills on historical host deduplicated `95 -> 69`, `0` loaded-body double-count).
   - **Step B (Total Zero-`NaN` Clamped Fixed Baseline `B_fixed_eff`, Unified `effectiveBaselineStatus` & Independent `rawTurn1Measured`):**
     - **First**, locate `firstPlanner` (`type === 'PLANNER_RESPONSE' && totalPromptTokens > 0`) in the transcript Head Window and compute **`rawTurn1Measured = (firstPlanner !== null)`** **from transcript evidence independently of whether current `observation.usedTokens` is `null`** (so a historical Turn-1 planner while current RPC usage is incomplete/null per `src/core/context-display.ts:452` yields **`rawTurn1Measured: true, effectiveBaselineStatus: 'unavailable'`** — unified across `README.md`, `ARCHITECTURE.md`, and `TEST_TOS_CROSSPLATFORM_PLAN.md`!).
     - **Second**, if `observation.usedTokens === null` (`usedTokensProvenance === 'unavailable'`), set **`effectiveBaselineStatus = 'unavailable'`** (keeping `rawTurn1Measured` unmodified!) and keep all partition totals `null` (`'unavailable'`).
     - **Third**, when `observation.usedTokens !== null`, let `T_used = Math.max(0, Math.floor(observation.usedTokens))`: if `!rawTurn1Measured` (`firstPlanner === null`, e.g. `0`-turn / transcript-missing / pre-planner state with known usage), set **`effectiveBaselineStatus = 'static_fallback_estimated'`** and use the **static-only rules/skills estimate** `B_fixed_turn1 = E_rules + E_skills` (`'system' = 0`, tagged `'reconciled_estimate'`, `0` `NaN`!); when `rawTurn1Measured` is `true` (`firstPlanner !== null`), set **`effectiveBaselineStatus = 'measured_turn1'`** and `B_fixed_turn1 = Math.max(0, firstPlanner.totalPromptTokens - estimateTokens(turn1DynamicBytes))`.
     - **Ordinary No-Checkpoint Path (`completedCheckpointIdx === null`):** Set **`B_fixed_raw = B_fixed_turn1`**.
     - **Completed-Checkpoint Path (`completedCheckpointIdx !== null`, `cpIdx`):** Slice post-checkpoint active events strictly by `idx > cpIdx`. Let `cpSummaryEst = estimateTokens(activeBranch[cpIdx])`. If a post-checkpoint `post1Planner` exists (even with `0` subsequent `USER_INPUT` records!), `B_fixed_post = Math.max(0, post1Planner.totalPromptTokens - cpSummaryEst - estimateTokens(post1DynamicBytes))`; else `B_fixed_post = Math.max(0, T_used - cpSummaryEst)`. Set **`B_fixed_raw = Math.min(B_fixed_turn1, B_fixed_post)`**.
     - **Mandatory Clamp:** `B_fixed_eff = Math.min(T_used, Math.max(0, B_fixed_raw))`, apportioned across `('rules', 'skills', 'system')` with `'reconciled_estimate'`.
   - **Step C (Dynamic Reconciliation `T_dynamic = T_used - B_fixed_eff`):**
     - Compute `W_tool_calls`, `W_tool_results`, stripped-history-aware `W_thinking` (retained current-loop thinking only on Gemini 4), and `W_chat` (including `cpSummaryEst` when compacted + `mediaCount * 512`). If `T_dynamic > 0 && W_sum <= 0`, assign `tokens.chat = T_dynamic`; else apportion via Hamilton Largest Remainder so **`sum(7 used partitions) === T_used` for every finite/empty input!**

### 3.4 Input-Normalized Exact-`400` Waffle, Guarded `share^0.35` Treemap & Compaction-Cap Simulator

1. **Overflow-Safe, Invalid/No-Evidence-Suppressing & `'system'`-Residual Exact-`400` Waffle (`allocateWaffle400`, `50×8` wide / `25×16` narrow):**
   Rejects **invalid/negative explicit `usedTokens` (`!Number.isFinite(usedTokens) || usedTokens < 0 -> null`, matching `src/core/context-display.ts:259` `normalizeNonNegCount` — e.g. `allocateWaffle400([], -1, 100) === null`, never `400` `free`!)** *before* testing **literal `usedTokens === 0`** (`400` free cells immediately — while positive fractional usage `usedTokens > 0` such as `0.75` normalizes via `Math.max(1, Math.round(v))`, extending `Math.round(value)` (`src/core/context-display.ts:263`) with a `1`-token positive floor for `(0, 0.5)` so `([], 0.75, 1)` yields `{ system: 400, free: 0 }` and `(0, 0.5)` never rounds back into `0 -> 400 free`!), suppresses zero-evidence inputs (`usedTokens == null` AND `partSum === 0` → `null`), clamps each merged partition key (`merged[k] <= 1e12`) and `usedTokens`/`limitTokens` input at `CAP = 1_000_000_000_000` (`1e12`, `SAFE_TOK_CAP`, so across the 7 used keys `partSum <= 7e12 << Number.MAX_SAFE_INTEGER`), **reconciles ALL positive unclassified mass (`safeUsed - partSum > 0`, whether wholly unclassified `partSum === 0` OR partially classified `0 < partSum < safeUsed`!) uniformly to `'system'` BEFORE computing `freeTokens`** (locked identically across `README.md`, `ARCH`, and `TEST_PLAN`: `([], 80, 100)` → **`{ system: 320, free: 80, ... }`** and `([{ key: 'chat', tokens: 50 }], 80, 100)` → **`{ chat: 200, system: 120, free: 80, ... }`**), and divides `(p.tokens / denom) * 400` before multiplying (zero `1e308` `NaN`!):
   ```ts
   export function allocateWaffle400(
       usedPartitions: readonly { readonly key: Exclude<ContextPartitionKey, 'free'>; readonly tokens: number }[],
       usedTokens: number | null | undefined,
       limitTokens: number | null | undefined,
   ): Record<ContextPartitionKey, number> | null {
       const CAP = 1_000_000_000_000; // 1e12 (SAFE_TOK_CAP) per-merged-partition-key & input clamp (partSum <= 7e12 << MAX_SAFE_INTEGER); dividing (p.tokens / denom) * 400 prevents 1e308 overflow!
       const clampTok = (v: unknown): number =>
           typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(CAP, Math.max(1, Math.round(v))) : 0;

       // 1. Reject invalid or negative explicit usedTokens FIRST (src/core/context-display.ts:259: usedTokens < 0 -> null)!
       if (usedTokens !== null && usedTokens !== undefined) {
           if (typeof usedTokens !== 'number' || !Number.isFinite(usedTokens) || usedTokens < 0) {
               return null;
           }
       }

       const out: Record<ContextPartitionKey, number> = {
           chat: 0, skills: 0, rules: 0, tool_results: 0, tool_calls: 0, system: 0, thinking: 0, free: 0,
       };
       // 2. Literal explicit zero (usedTokens === 0 tested BEFORE rounding/flooring!) -> 400 free cells immediately!
       const hasAuthoritativeUsed = typeof usedTokens === 'number'; // guaranteed finite && >= 0 here!
       if (hasAuthoritativeUsed && usedTokens === 0) {
           out.free = 400;
           return out;
       }

       const canonicalKeys: readonly Exclude<ContextPartitionKey, 'free'>[] = [
           'chat', 'skills', 'rules', 'tool_results', 'tool_calls', 'system', 'thinking',
       ];
       const merged: Record<Exclude<ContextPartitionKey, 'free'>, number> = {
           chat: 0, skills: 0, rules: 0, tool_results: 0, tool_calls: 0, system: 0, thinking: 0,
       };
       for (const p of usedPartitions || []) {
           if (p && Object.prototype.hasOwnProperty.call(merged, p.key)) {
               merged[p.key] = Math.min(CAP, merged[p.key] + clampTok(p.tokens));
           }
       }
       const partSum = canonicalKeys.reduce((s, k) => s + merged[k], 0);
       // 3. Suppress allocation when BOTH usedTokens is absent/null AND partition evidence is empty/zero!
       if (!hasAuthoritativeUsed && partSum === 0) {
           return null;
       }
       const safeUsed = hasAuthoritativeUsed ? clampTok(usedTokens) : partSum;
       const safeLimit = clampTok(limitTokens);
       if (safeUsed === 0) { out.free = 400; return out; }

       // 4. Unified residual policy (README, ARCH & TEST_PLAN): ANY positive unclassified mass (incl. partSum === 0) -> 'system'!
       if (partSum < safeUsed) {
           merged.system = Math.min(CAP, merged.system + (safeUsed - partSum));
       } else if (partSum > safeUsed) {
           const scaled = canonicalKeys.map(k => {
               const exact = (merged[k] / partSum) * safeUsed;
               const base = Math.floor(exact);
               return { k, base, rem: exact - base };
           });
           let remUsed = safeUsed - scaled.reduce((s, x) => s + x.base, 0);
           scaled.sort((a, b) => b.rem - a.rem);
           for (let i = 0; i < remUsed; i++) { scaled[i % scaled.length].base += 1; }
           for (const x of scaled) { merged[x.k] = x.base; }
       }

       const denom = Math.max(safeUsed, safeLimit, 1);
       const freeTokens = Math.max(0, safeLimit - safeUsed);
       const all: { key: ContextPartitionKey; tokens: number }[] = [
           ...canonicalKeys.map(k => ({ key: k, tokens: merged[k] })),
           { key: 'free', tokens: freeTokens },
       ];
       const positive = all.filter(p => p.tokens > 0);
       const quotas = positive.map(p => {
           const exact = (p.tokens / denom) * 400; // Divide BEFORE multiplying by 400!
           const floorMin1 = Math.max(1, Math.floor(exact));
           return { key: p.key, base: floorMin1, rem: exact - Math.floor(exact), wasBoosted: exact < 1 };
       });
       const remaining = 400 - quotas.reduce((s, q) => s + q.base, 0);
       if (remaining > 0) {
           const eligible = quotas.filter(q => !q.wasBoosted);
           const pool = eligible.length > 0 ? eligible : quotas;
           pool.sort((a, b) => (b.rem - a.rem) || (b.base - a.base));
           for (let i = 0; i < remaining; i++) { pool[i % pool.length].base += 1; }
       } else if (remaining < 0) {
           quotas.sort((a, b) => (a.rem - b.rem) || (b.base - a.base));
           let debt = -remaining;
           while (debt > 0) {
               const donor = quotas.reduce((best, q) => (q.base > best.base ? q : best), quotas[0]);
               if (donor.base <= 1) { break; }
               donor.base -= 1;
               debt -= 1;
           }
       }
       for (const q of quotas) { out[q.key] = q.base; }
       return out;
   }
   ```
2. **Guarded 2-Level Squarified Treemap (`src/client/browser/context-treemap.ts [NEW v2.1]`):**
   - `rawShare = limitTokens > 0 ? usedTokens / limitTokens : (usedTokens > 0 ? 1 : 0)`; `usedFrac = rawShare <= 0 ? 0 : (rawShare >= 1 ? 1 : Math.pow(rawShare, 0.35))`. Every level-1 and level-2 tile is a keyboard-focusable `<button>` (`hostWidth < 480px` switches to 2-col compact cards with full SVG `+CB` `<pattern>` overlays and accessible labels).
3. **Compaction-Cap Counterfactual Simulator (`src/core/context-tuning.ts [NEW v2.1]`):**
   - Unified denominator across all docs: candidate auto-compaction thresholds scale strictly against **`compactionCap = subject.compactionLimit`** (`[0.45, 0.65, 0.80, 0.92] × compactionCap`, i.e., `230K / 333K / 410K / 471K` on `512K`-compaction Gemini 4 and `90K / 130K / 160K / 184K` on `200K` Claude — invariant when toggling display basis `512K ↔ 1M`), paired with the **5-step Tool-Output Pruning knob (`ToolPruningThreshold = 'off' | 32000 | 16000 | 8000 | 4000`, displayed `Off / >32K / >16K / >8K / >4K` matching `PRD.md` §5.6)** and real dated tariffs from `src/pricing-store.ts`.

### 3.5 Swarm Topology Fusion, Native-Safe 3-Tier SQLite Reader & Prefix-Fingerprint Fork Billing (`src/core/topology-fusion.ts [NEW v2.1]` & `src/core/sqlite-readonly.ts [NEW v2.1]`)

1. **Fixed Metadata-Only SQLite Projection, Collision-Free Tuple Keys & Removal of Unguarded Shared `/tmp` DB Copies:**
   - Retire both live DB/WAL streaming-copy paths (`src/cli-usage-scanner.ts:1222-1238, 1279-1294`). A private directory protects confidentiality, not snapshot coherence. Tier 3 requires independently verifiable point-in-time provenance before reading rows; without it, return no SQLite observations and use permitted RPC/JSON. Never move raw inputs into shared `/tmp` or `telemetry-v2/**`.
   - Because live `conversation_parents` has `0` rows (or may not exist in older schemas) while `conversation_summaries.parent_conversation_id` holds `356` historical host edges, **never execute a static `UNION` blindly**:
     1. Query `sqlite_master` for present tables, then inspect `PRAGMA table_info(...)` on each present table to select a **fixed metadata-only column projection** (`conversation_id`, `parent_conversation_id`, `status`, `agent_name`, `nesting_depth`, `killed`, `group_id`, `workspace_uris` — **unconditionally omitting free-text `title`** from SQLite lineage queries!).
     2. Query each valid table independently and merge in TypeScript into `Map<string, ParentEdge>` keyed by unambiguous **`JSON.stringify([childId, parentId])`** (never a delimiter string like `${childId}->${parentId}` where `('a->b','c')` and `('a','b->c')` collide!), with `conversation_summaries` taking precedence over `conversation_parents`.
2. **Side-Effect-Guaranteed 3-Tier Read-Only Opener & `\\` + `//` 4-Slash UNC URI Builder:**
   - *(Native SQLite WAL physical constraint: opening a WAL database without `immutable=1` maps `${dbPath}-shm`, creating `-shm` if absent; conversely, `immutable=1` disables SQLite locking/journal awareness and MUST NEVER be used on a live mutable database!)*
   ```ts
   import path from 'node:path';
   import { pathToFileURL } from 'node:url';

   /** Preserves BOTH backslash (\\server\share\...) AND forward-slash (//server/share/...) UNC authorities
    *  — including \\localhost\..., //localhost/..., and \\?\UNC\... — as 4-slash file:////server/share/... */
   export function toSqliteReadOnlyFileUri(dbPath: string, opts?: { immutable?: boolean }): string {
       let raw = String(dbPath || '');
       if (/^(?:\\\\\?\\UNC\\|\/\/\?\/UNC\/)/i.test(raw)) {
           raw = '\\\\' + raw.slice(8);
       } else if (/^(?:\\\\\?\\|\/\/\?\/)[A-Za-z]:[\\/]/.test(raw)) {
           raw = raw.slice(4);
       }
       const uncMatch = /^(?:\\\\|\/\/)([^\\/?*]+)([\\/].*)$/.exec(raw);
       const driveMatch = /^([A-Za-z]):[\\/](.*)$/.exec(raw);
       let base: string;
       if (uncMatch) {
           const host = encodeURIComponent(uncMatch[1]);
           const segments = uncMatch[2].split(/[\\/]/).filter(Boolean).map(s => encodeURIComponent(s));
           base = `file:////${host}/${segments.join('/')}`;
       } else if (driveMatch) {
           const drive = driveMatch[1].toUpperCase();
           const segments = driveMatch[2].split(/[\\/]/).filter(Boolean).map(s => encodeURIComponent(s));
           base = `file:///${drive}:/${segments.join('/')}`;
       } else {
           const u = pathToFileURL(path.resolve(raw));
           base = u.hostname && u.hostname.toLowerCase() !== 'localhost'
               ? `file:////${u.hostname}${u.pathname}`
               : u.href;
       }
       // Default immutable OFF! Enable immutable=1 ONLY on an extension-owned sealed static snapshot copy (NEVER on a live host path, even on EROFS)!
       const immutable = Boolean(opts?.immutable);
       return `${base}?mode=ro${immutable ? '&immutable=1' : ''}`;
   }
   ```
   - **Pre-Open Tier Selection & Strict Enforceable Zero-Write Native SQLite Rules (Unified Across `README`, `PRD`, `ARCH` & `TEST_PLAN`):**
     - **Tier 1 (Live Native `{ readOnly: true }`, `immutable = false` — Zero Live Opens on `EROFS` or Writable SHM!):** Permitted **ONLY on Node `>= 22.5` (project dist engine `>= 22.23.4`) when pre-open `stat`/`access`/`statfs` confirms ALL of the following**: **(1)** `${dbPath}`, `${dbPath}-wal`, and `${dbPath}-shm` all already exist and are readable without creating sidecars, **(2)** kernel/FS permissions enforce write denial across `${dbPath}`, `${dbPath}-shm`, and `path.dirname(dbPath)` so `libsqlite3` `unixShmMap` cannot open a user-writable `-shm` `O_RDWR`, **AND (3) the filesystem is NOT `EROFS`** (`new DatabaseSync(dbPath, { readOnly: true })` + `PRAGMA query_only = ON; PRAGMA busy_timeout = 250;` inside `BEGIN DEFERRED` … `COMMIT`). **On ANY `EROFS` live path, missing `-shm` / sidecar-creation hazard, or writable `.db`/`.db-shm`/parent dir (including ordinary user-writable `~/.gemini`), perform ZERO live native `DatabaseSync` opens (`0` live `DatabaseSync` calls, `0` live `immutable=1` opens!) and fall straight to Tier 3!** *(Kept explicitly distinct from the removed unguarded `/tmp`-copy path at `src/cli-usage-scanner.ts:1222, 1279` and historical fixture `tests/integration/sqlite-wal-and-migration.integration.test.ts:278`.)*
     - **Tier 2 (`toSqliteReadOnlyFileUri(snapshotPath, { immutable: true })` — verified sealed standalone only):** Default `immutable` is `false`. Never use `?mode=ro&immutable=1` on a live host DB (including `EROFS`), or a main file still dependent on a WAL/journal. A read-only mount or `chmod` does not prove provenance or exclude other mutable aliases. Require a verified point-in-time standalone artifact as described in Tier 3, privately owned, with no external hardlinks, mutable aliases or open writers; seal its directory/file (`0o555` / `0o444` on POSIX or effective equivalent ACLs). Refuse the immutable open on indeterminate ownership, required WAL or missing seal.
     - **Tier 3 (verified point-in-time input or unavailable):** When Tier 1 is forbidden, **never** open the live source natively, request host locks, create host snapshots or checkpoint the host. Accept only an already-authorized trusted producer's verifiable output: either (i) one atomic read-only filesystem snapshot ID covering the entire DB and its matching WAL/journal set at one instant, or (ii) a finished, standalone SQLite-consistent backup generated under the producer's SQLite transaction/backup protocol, sealed and independent of any remaining WAL/writer. Verify source identity and generation/provenance; a bare `trusted` flag is not evidence. For (i), recover under normal WAL/journal semantics **only** in a private `0o700` `<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/` clone outside `telemetry-v2/**`; never apply Tier 2's `immutable=1` to a DB whose WAL is required. For (ii), permit Tier 2 only after verifying the standalone seal. Matching pre/post `(size, Math.floor(mtimeMs))`, matching per-file hashes, retries and `quick_check`/`integrity_check` do **not** establish a shared commit generation: mixed main/WAL can pass integrity checks while producing an observation never committed by the source. On missing proof, unsupported runtime, inconsistent cohort, access/space or SQLite error, return zero SQLite-derived rows, import/cache nothing from it and set `sqliteLineageStatus: 'degraded_fallback'`; separately label permitted ConnectRPC + allowlisted `swarm/{swarm,members}.json`, `subagents/*.json`, Sidecar `events/*.json` or verified historical `telemetry-v2/topology-edges.json` as their own sources (no `plan.json`, `board.jsonl`, `steps/` or raw titles). Clean private copies synchronously in `finally` and recover verified stale orphans `> 60s`; never use shared `/tmp` or retain raw data under `telemetry-v2/**`.
   - **`node20` Build & `Node >= 22.23.4` Runtime:** Zero static `import from 'node:sqlite'`; reuse single-shot lazy `createRequire(__filename)('node:sqlite')` (`src/cli-usage-scanner.ts:1138`) + `src/types/node-sqlite.d.ts [NEW v2.1]`.
3. **Proven Child-Inherited Prefix Multiset Fork Deduplication (Preserving Mid-Turn Forks & Post-Fork Rewinds!):**
   - Evaluate `m.killed === true || phase?.toUpperCase() === 'KILLED'` before `wake_mode` (`src/core/swarm-registry.ts:724`); extend `swarm-registry.ts:728` to retain `m.added_by` (`coordinator -> worker -> helper`, cycle-guarded `Set`, max depth `16`).
   - **Exact Proven Inherited Prefix Multiset (`inheritedCallFingerprintCounts`):** Because a child worker can fork from an *earlier* turn of a still-running parent (inheriting only calls `1..18` of a `30`-call parent!) while `src/core/swarm-registry.ts:214` records only the parent ID, never subtract all parent keys present at fork creation! Instead, compute **`inheritedCallFingerprintCounts: Readonly<Record<string, number>>`** as the **verified shared call-sequence prefix multiset** (accounting for occurrence multiplicity!) between the child's initial trajectory/transcript history and the parent's call sequence; if child/parent call history cannot prove the exact inherited prefix, set `lineageCompleteness: 'partial'` (surfacing the partial badge rather than guessing). Recursive `Roll-up` sums `root + all descendants` (`visited: Set<string>`), subtracting at most `inheritedCallFingerprintCounts[fp]` occurrences on the child!

### 3.6 Verified-Principal & Server-Owned Window `ctxtext` Inspector + Stateful Pre-Pagination Scrubber (`src/core/ctxtext-inspector.ts [NEW v2.1]`)
1. **Orthogonal Authenticated Principal Identity (`verifiedPrincipalId`) vs Per-Window Session Capability (`sessionId` + `boundWindowId`):**
   - **IDE Webview:** Runs **exclusively over host-owned `vscode.Webview.onDidReceiveMessage` IPC** (`verifiedPrincipalId = sha256Hex('ide-user:' + extHostInstanceUserSeed + ':' + activeAccountHash)`, `sessionId = webviewInstanceUuid`, `boundWindowId = ideWindowUuid` held inside the Extension Host closure — never over HTTP and never treating renderer `ideHostNonce` at `src/webview-panel.ts:1702` as an HTTP user credential!).
   - **App Sidecar Standalone HTTP — Per-Window Single-Use Host-Minted Launch Nonce Enrollment (`POST /api/session/exchange` & `POST /api/action`, `src/app/sidecar-server.ts:804, 820, 1067-1071, 1474-1522`):** Because `v1.18.4` (`src/app/sidecar-server.ts:1495`) burns a single process-startup `bootstrapPairing` code on first exchange, `v2.1` replaces the sole startup bootstrap code with a bounded **`pendingLaunchNonces` table (`MAX_PENDING_LAUNCH_NONCES = 32`)**: on **each** host-initiated standalone tab/window open, the trusted host mints a **fresh single-use per-window launch nonce** (`nonceId -> { nonceSha256, verifiedPrincipalId, accountHash, expiresAtMs: nowMs + 60_000, failedAttempts: 0 }`, `CSPRNG >= 128-bit` via `crypto.randomBytes(32).toString('hex')`, where `verifiedPrincipalId = sha256Hex('standalone-subject:' + localHostSubjectSeed + ':' + activeAccountHash)` is identical when the **same** authenticated local principal opens a second host-launched window and distinct when a second authenticated principal/account enrolls!). Calling **`POST /api/session/exchange`** (with loopback `Host`/`Origin` verification) constant-time matches and **atomically deletes (`burns`) that `nonceId` before issuing credentials**, instructs the client bootstrap to strip the URL nonce immediately via `history.replaceState(null, '', cleanUrl)`, and records a window-bound `StandaloneSessionRecord` (`L804, 1507`: `{ id: sessionId, tokenHash, verifiedPrincipalId, boundWindowId: 'win-' + randomHex, accountHash, createdAtMs, scope: 'standalone' }`) backed by `HttpOnly; SameSite=Strict` cookie + in-memory `X-Monitor-Session` (`timingSafeEqual` at `L1069`). Thus a second host-launched window obtains its own fresh single-use launch nonce `nonceB -> (verifiedPrincipalId, sessB, winB)` (`winA !== winB`), whereas **any unauthenticated browser tab opened without a valid unburned host-minted launch nonce — or presenting a replayed, expired (`> 60s`), or brute-forced (`>= 5` failures) `nonceId`, overlay `X-Monitor-Token`, `auth.method === 'none'` (`L1050`), or mismatched client `record.windowId` (`L820`) — is explicitly denied fail-closed with `403 Forbidden` (`0` reusable bootstrap token!)**.
   - **App Sidecar Host SDK Bridge (`app-plugin/sidecars/context_monitor/main.mjs:402-404`):** Replaces the static literal `'sdk'` with authenticated subject `verifiedPrincipalId` + per-panel capability `sessionId = sdkPanelSessionId` + server-registered `boundWindowId` (failing closed with `403` if missing!), stamping `Cache-Control: no-store` / `no-store` metadata on **both** HTTP and SDK responses.
   - Server resolves `inspectRef` in its 15-minute table keyed by `(principalScope, verifiedPrincipalId, sessionId, boundWindowId, accountHash)`, opens the target file with `O_RDONLY`, and verifies `fs.fstatSync(fd)` `(dev, ino, mtimeMs, size)` matches `(expectedDev, expectedIno, expectedMtimeMs, expectedSize)` before reading!
2. **Unified 6-Field `SanitizedMcpServerSummary` & Full YAML / `ENV=` / Metadata Pre-Pagination Scrubber:**
   - For `kind: 'mcp_config_summary'`, all surfaces and docs (`README`, `PRD`, `ARCH`, `TEST_PLAN`, `F`, `W`) return the exact **6-field** `SanitizedMcpServerSummary[]` (`{ serverName, transport, enabled, commandBasename, argCount, envKeyNames }`).
   - Across **both** body chunks AND inspector header/metadata fields, `streamAndRedactSecretsBeforeSlice()` maintains **cross-chunk lexer redaction state** (never bypassing a string merely because it already contains an existing `[REDACTED]` marker!) **before** slicing or paginating: (a) `Bearer`, `sk-*`, `AIza*`, `ya29.*`, OAuth refresh tokens `1//*` & `rt_*`, `ghp_*`, `github_pat_*`, `xox[baprs]-*`, `AKIA*`, and arbitrarily long multi-chunk `-----BEGIN ... PRIVATE KEY-----` PEM blocks; (b) RFC-3986 URL `user:pass@host` & query secrets; (c) JSON string values, `KEY=VALUE` / **literal `ENV=...`** / dotenv / CLI `--flag=secret` assignments, **single-line YAML scalars (`token: secret`), multi-line YAML block scalars (`secret: |` / `secret: >` indented lines)**, and **unterminated quoted strings** whose key name matches **`/(?:^|[_.-])(?:env|key|api[_-]?key|token|secret|password|passwd|pwd|cookie|session|credential|private(?:[_-]?key)?|authorization|auth|client[_-]?secret|refresh[_-]?token|access[_-]?token|id[_-]?token|dsn|connection[_-]?string)$/i` (explicitly matching literal `ENV` and standalone `"key"` / `"token"` / `"dsn"`!)** — withholding/replacing any unclosed sensitive span at chunk/EOF boundaries and paginating (`20,000` UTF-16 code units/page, `<= 512 KB` redacted stream cap) strictly along **post-redaction continuation cursors**!

---

## 4. Hardened Provider-Aware Empirical Cache & Independent Spend Engine (`src/core/empirical-cache.ts [NEW v2.1]`)

Calibrated against the historical `2026-12-07` macOS recon dataset (**`18,148` consecutive call pairs across all providers**: `17,317` Gemini idle-bin pairs [`17,273` per-model subtotal] + `177` Claude pairs [`0` local samples in the `5–30m` idle band] + `654` other = `18,148`, printed summary header `18,145`). *(Provenance note: `"gemini_implicit_lru"` denotes our empirical client-side survival curve — `>80%` reuse `<15m`, `~74%` at `15–60m`, `~62%` at `1–2h` — not a claim about Google's undisclosed internal backend cache eviction algorithm.)*

### 4.1 Overflow-Safe `safeTok`, Affirmative Eligibility, Independent Spend & Unsplit `cacheCreation` Handling

```ts
const MAX_SAFE_TOKENS_PER_FIELD = 1_000_000_000_000; // Unified 1e12 cap across all docs prevents 1e308 + 1e308 = Infinity -> NaN!
const safeTok = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0
        ? Math.min(MAX_SAFE_TOKENS_PER_FIELD, Math.floor(v))
        : 0;

export interface PromptCacheCallMetrics {
    readonly totalPrompt: number;
    readonly hitPct: number | null;              // 2-dec clamped [0.01, 99.99] on (0, 1); null when unreported/0
    readonly hitPctDisplay1Dec: string | null;   // 1-dec clamped [0.1, 99.9] on (0, 1) so 99.99% never displays "100.0%"
    readonly prefixRetentionPct: number | null;
    readonly classification: 'warm' | 'partial' | 'cold' | 'unreported';
    readonly writeTierProvenance: 'none' | 'explicit_split' | 'inferred_5m' | 'inferred_1h' | 'unknown_assumed_5m';
    readonly isWriteCostEstimated: boolean;      // true whenever residual unsplit cacheCreation > 0 is assigned an inferred/assumed TTL!
    readonly costUsdWithCache: number | null;    // Populated for ALL priced calls (even when classification === 'unreported'!)
    readonly costUsdWithoutCache: number | null;
    readonly netCostSavingsPct: number | null;   // >0 = net savings %; <0 = net cache-write surcharge investment!
}

export function computePromptCacheMetrics(call: {
    uncachedInput: unknown;
    cacheRead: unknown;
    cacheCreation?: unknown;                     // Host GM DTO aggregate field (src/gm/types.ts:104)
    cacheCreation5m?: unknown;                   // Optional explicit split when available
    cacheCreation1h?: unknown;
    cacheTelemetryAvailable?: boolean | null;    // Optional/nullable in persisted records (src/gm/types.ts:457)
    inferredWriteTtl?: '5m' | '1h';
    prevEligibleTotalPrompt?: number | null;
    outputTotal?: unknown;
    thinkingTokens?: unknown;
    ratesPer1M?: {
        inUsd: number; readUsd: number; write5mUsd: number; write1hUsd: number; outUsd: number; thinkingUsd?: number;
    } | null;
}): PromptCacheCallMetrics {
    const uncached = safeTok(call.uncachedInput);
    const read = safeTok(call.cacheRead);
    const aggCreate = safeTok(call.cacheCreation);
    const split5m = safeTok(call.cacheCreation5m);
    const split1h = safeTok(call.cacheCreation1h);
    // Preserve residual aggregate cacheCreation even when one split field is 0 (e.g. { cacheCreation: 80_000, cacheCreation5m: 0 })!
    const residualCreate = Math.max(0, aggCreate - split5m - split1h);
    const w5m = split5m + (call.inferredWriteTtl === '1h' ? 0 : residualCreate);
    const w1h = split1h + (call.inferredWriteTtl === '1h' ? residualCreate : 0);
    const totalWrite = w5m + w1h;
    const isWriteCostEstimated = residualCreate > 0;
    const writeTierProvenance: PromptCacheCallMetrics['writeTierProvenance'] = totalWrite === 0 ? 'none'
        : residualCreate === 0 ? 'explicit_split'
        : call.inferredWriteTtl === '1h' ? 'inferred_1h'
        : call.inferredWriteTtl === '5m' ? 'inferred_5m'
        : 'unknown_assumed_5m';

    const outTotal = safeTok(call.outputTotal);
    const thinking = safeTok(call.thinkingTokens);
    const responseOut = Math.max(0, outTotal - thinking); // Exact parity with src/pricing-store.ts:647 costFromTokens()!
    const totalPrompt = uncached + read + totalWrite;

    // 1. Compute known API-equivalent spend INDEPENDENTLY of cache-hit eligibility (including thinking-only calls per src/pricing-store.ts:647)!
    let costUsdWithCache: number | null = null;
    let costUsdWithoutCache: number | null = null;
    let netCostSavingsPct: number | null = null;
    if (call.ratesPer1M && (totalPrompt > 0 || outTotal > 0 || thinking > 0)) {
        const r = call.ratesPer1M;
        const thinkRate = typeof r.thinkingUsd === 'number' ? r.thinkingUsd : r.outUsd;
        const outCost = responseOut * r.outUsd + thinking * thinkRate;
        costUsdWithCache = (uncached * r.inUsd + read * r.readUsd + w5m * r.write5mUsd + w1h * r.write1hUsd + outCost) / 1_000_000;
        costUsdWithoutCache = (totalPrompt * r.inUsd + outCost) / 1_000_000;
        if (costUsdWithoutCache > 1e-12 && (read > 0 || totalWrite > 0)) {
            const rawDeltaPct = ((costUsdWithoutCache - costUsdWithCache) / costUsdWithoutCache) * 100;
            const roundedPct = Math.round(rawDeltaPct * 10) / 10;
            netCostSavingsPct = Number.isFinite(rawDeltaPct) && Number.isFinite(roundedPct) ? roundedPct : null;
        }
    }

    // 2. Unified Cache Eligibility Truth Table (unified across PRD:137, ARCH, TEST:105 & prototypes):
    //    - (read > 0 || totalWrite > 0): positive observed cache counters ALWAYS report numeric reuse % (> 0% when read > 0; 0% / 'cold' when read === 0 && totalWrite > 0 — even if cacheTelemetryAvailable === false/null/undefined!)
    //    - (read === 0 && totalWrite === 0) && cacheTelemetryAvailable === true: eligible 0% cold miss (when totalPrompt > 0)
    //    - (read === 0 && totalWrite === 0) && (cacheTelemetryAvailable === false || cacheTelemetryAvailable == null): 'unreported' (hitPct: null)
    const hasPositiveCacheCounters = read > 0 || totalWrite > 0;
    const hasAffirmativeCacheTelemetry = hasPositiveCacheCounters || call.cacheTelemetryAvailable === true;
    if (!hasAffirmativeCacheTelemetry || totalPrompt <= 0) {
        return {
            totalPrompt, hitPct: null, hitPctDisplay1Dec: null, prefixRetentionPct: null,
            classification: 'unreported', writeTierProvenance, isWriteCostEstimated,
            costUsdWithCache, costUsdWithoutCache, netCostSavingsPct: null,
        };
    }

    const rawRatio = read / totalPrompt;
    const rawPct = rawRatio * 100;
    const classification = rawPct >= 70 ? 'warm' : rawPct >= 10 ? 'partial' : 'cold';
    const hitPct = rawRatio === 0 ? 0 : rawRatio === 1 ? 100 : Math.min(99.99, Math.max(0.01, Math.round(rawPct * 100) / 100));
    const hit1 = rawRatio === 0 ? '0.0' : rawRatio === 1 ? '100.0' : Math.min(99.9, Math.max(0.1, Math.round(rawPct * 10) / 10)).toFixed(1);
    const prev = typeof call.prevEligibleTotalPrompt === 'number' && Number.isFinite(call.prevEligibleTotalPrompt) && call.prevEligibleTotalPrompt > 0
        ? call.prevEligibleTotalPrompt : null;
    const prefixRetentionPct = prev ? Math.min(100, Math.round((read / prev) * 1000) / 10) : null;

    return {
        totalPrompt, hitPct, hitPctDisplay1Dec: hit1, prefixRetentionPct, classification,
        writeTierProvenance, isWriteCostEstimated, costUsdWithCache, costUsdWithoutCache, netCostSavingsPct,
    };
}
```
*(Worked Claude Write-Only Arithmetic Proof: on Claude Sonnet 5.5 `$2.00` in / `$0.10` cacheRead (`src/pricing-store.ts:151`) / `$2.50` 5m-write (`1.25×`, `cacheWrite5m` `[NEW v2.1]`) / `$4.00` 1h-write (`2.0×`, `cacheWrite1h` `[NEW v2.1]`) / `$10.00` out, a turn with `1,000` uncached input + `50,000` `5m` cache-write + `500` output costs `($2 + $125 + $5)/1000 = $0.132` with cache-write vs `($102 + $5)/1000 = $0.107` uncached → `netCostSavingsPct = -23.4%`, rendered via `cache.netWriteCost` as **`缓存写入净投入 +23.4%` / `Net cache write +23.4%`**, never `"已省 -23.4%"`! Note that unified dated `src/pricing-store.ts` `costFromTokens()` remains the single historical list-price baseline across Tab 5 and DailyLedger unless cache-write billing is observed/enabled consistently across all consumers.)*

### 4.2 Contiguous Model-Epoch Scoped Provider State Machine
- **Contiguous `modelFamilyEpochId` Reset:** Persist a monotonic integer `modelFamilyEpochId` per `(cascadeId, activeBranchId)` that **increments on every primary model-family transition** (`Gemini -> Claude -> Gemini` transitions from epoch `1 -> 2 -> 3`!). Returning to Gemini after a Claude turn starts a fresh warmth epoch rather than inheriting pre-switch `lastEligibleCallEndMs`. `0`-token cancelled/`429` calls and Orchestrator routing hops never update `lastEligibleCallEndMs`.

| `apiProvider` / Model Family | `providerModel` | Band Boundaries (`idleSeconds` in current `modelFamilyEpochId`) | Countdown? | Canonical Glossary Key (§6.5.B) |
| --- | --- | --- | --- | --- |
| `API_PROVIDER_GOOGLE_GEMINI` / `gemini-*` | `gemini_implicit_lru` | `< 3,600s` (**`< 1h`** warm band: `< 900s` / `<15m` **`high`** `>81%` `--ed-good`; `900–3,600s` / `15–60m` **`moderate`** `~74%` `--c1`)<br>`3,600–7,200s` (**`1–2h`**): **`aging`** (`~62.5%` gradual decay, `--ed-warn`)<br>`7,200–21,600s` (**`2–6h`**): **`low_residual`** (low residual probability, neutral weak hint)<br>`>= 21,600s` (**`>= 6h`**): **`likely_cold`** (expected expired, neutral gray) | **NO** (`0` fake 5m alarms) | `cache.gemini` |
| `API_PROVIDER_ANTHROPIC*` (`1h` observed/split) | `anthropic_ephemeral_1h` | `< 2,700s` (`<45m` = **`<75%` of `3,600s` TTL**): **`high`**<br>`2,700–3,600s` (`75–100%` TTL): **`aging`**<br>`>= 3,600s`: **`likely_cold`** | **YES** (`1h` TTL) | `cache.claude1h` |
| `API_PROVIDER_ANTHROPIC*` (default `~5m`) | `anthropic_ephemeral_5m` | `< 180s` (`<3m` = `<60%` TTL): **`high`**<br>`180–300s` (`3–5m`): **`aging`**<br>`>= 300s` (`>=5m`): **`likely_cold`** | **YES** (`~5m` est.) | `cache.claude5m` |
| Unreported (`!hasAffirmativeCacheTelemetry`) | `unreported` | `'unknown'` band (neutral dot, excluded from reuse denominator; spend still priced!) | **NO** | `cache.unreported` |

---

## 5. Quota Left-First Engine, Empirical Pool-Weighted Valuation, 7-State OLS & Midnight Reconciliation

### 5.1 Verified `src/pricing-store.ts` Tariffs, Empirical Gemini Pool Weights (`w_Carbon = 3`) & Dual `QuotaValuationBasis`
Grounded in live checkout `src/pricing-store.ts:35-232` and calibrated against historical `Google AI Ultra (20x)` `1,047`-call telemetry (observed sample ratio `Δq_5h / Δq_7d = 3.99996×`):

1. **Authoritative Current Source Tariffs (`src/pricing-store.ts`) & Calibrated Shared Pool Physics:**
   - **Shared `gemini` Pool (Calibrated `7d = 4.000× 5h` Model Supported by `3.99996×` Historical Sample):** `Gemini 4 Neon`, `Hydrogen`, `Carbon`, `Argon`, and the 4 `ORCHESTRATOR_BASE_PRICE_MAP` routes (`src/pricing-store.ts:189-218`) share one 7-decimal `remainingFraction` & `resetTime`, with **flat pricing across the full `1M` context window** (`src/pricing-store.ts:128`, zero `>200K` `2×/1.5×` surcharge!) and a **`20×` cold-cache-miss penalty on affected prompt input tokens** (`cacheRead = 0.05× input` — e.g., on Carbon, `1M` uncached prompt tokens cost `$4.00` vs `$0.20` cached [`20×` on input tokens]; a turn with `1M` input + `1M` output costs `$24.00` cold vs `$20.20` warm [`1.188×` whole-turn], whereas a `200K`-prompt / `1K`-output agentic tool step costs `$0.82` cold vs `$0.06` warm [`13.7×`]):
     - `Gemini 4 Carbon` (`src/pricing-store.ts:138`): **`$4.00 / $0.20 / $20.00`** per 1M (`input / cacheRead / output & thinking`, post-`2026-12-01T00:00:00Z` cutover from `$2.00 / $0.10 / $10.00`), empirical subscription pool deduction weight **`w_Carbon = 3.0`** (`~$12 / $0.60 / $60` in Neon-equivalent pool units = **`4.0×` `Neon` per token**).
     - `Gemini 4 Neon` (`src/pricing-store.ts:130`): **`$3.00 / $0.15 / $15.00`** per 1M, **`w_Neon = 1.0`**.
     - `Gemini 4 Hydrogen` (`src/pricing-store.ts:134`): **`$1.50 / $0.075 / $7.50`** per 1M, **`w_Hydrogen = 1.0`**.
     - `Gemini 4 Argon` (`src/pricing-store.ts:142`): **`$4.00 / $0.20 / $20.00`** per 1M (dated cutover), **`w_Argon = 3.0`** *(empirical flagship prior, user-editable)*.
     - **Orchestrator Mapped vs Strict Routes (`src/pricing-store.ts:185-232`):** Always resolve `ORCHESTRATOR_BASE_PRICE_MAP` placeholder/catalog IDs (`MODEL_PLACEHOLDER_M667` / `gemini-pro-orchestrator` → Carbon `w = 3.0`; `MODEL_PLACEHOLDER_M681` / `gemini-pro-orchestrator-argon` → Argon `w = 3.0` *empirical prior*; `MODEL_PLACEHOLDER_M537` / `gemini-pro-orchestrator-neon` → Neon `w = 1.0`; `MODEL_PLACEHOLDER_M669` / `gemini-flash-worker-agy` → Hydrogen `w = 1.0`) **before** looking up `w_m` or `w_active` when `getOrchestratorPricingMode() === 'mapped'` (custom user overrides always take precedence; unknown models **never** default to Carbon `w = 3.0`!). In `'strict'` mode without a custom override, fixed-route Orchestrator placeholders stay unpriced (`pricing === null` → partial `+` unpriced spend badge, excluded from calibration, and returning `activeModelRemainingUsd = null` with `unavailableReason: 'unpriced_strict_route'` when selected as active model).
     - *(Calibrated historical reference capacities in `Neon 1×` pool units vs pure `Carbon 1×` API-$: `Ultra 20x` `~$600` 5h / `~$2,400` 7d Neon-eq = `~$200` 5h / `~$800` 7d pure Carbon API-$; `Ultra 5x` `~$158` 5h / `~$633` 7d; `Pro 1x` `~$30` 5h / `~$120` 7d Neon-eq = `~$10` 5h / `~$40` 7d pure Carbon API-$ — documented as historical empirical calibration, not official Google published policy.)*
   - **`premium` (`Claude / GPT`) Pool (`w = 1.0` — Exact `src/pricing-store.ts:39, 147, 151, 153, 407, 448, 477` Catalog Values + Dated `[NEW v2.1]` Split Write Fields):**
     - `Claude Opus 5.5` (`src/pricing-store.ts:147`): **`$4.00` input / `$0.20` cacheRead (`0.05×` in checkout!) / `$20.00` output & thinking**, current `cacheWrite: $5.00` (`5m` reference at `L39`), plus planned **`cacheWrite5m?: $5.00` (`1.25×` input) & `cacheWrite1h?: $8.00` (`2.0×` input) (`[NEW v2.1]` `ModelPricing` fields, effective from Claude 5.5 launch `2026-10-07`, re-verified `2026-11-22` per Anthropic rate card PDF & `platform.claude.com/docs/en/about-claude/pricing`, resolved at historical call timestamp `call.timestampMs` via wrapper `resolvePricingDetail(..., { at: call.timestampMs })` at `src/pricing-store.ts:448`, which delegates dated official lookups at `src/pricing-store.ts:477` to `findPricingForDate()` defined at `src/pricing-store.ts:407`)**.
     - `Claude Sonnet 5.5` (`src/pricing-store.ts:151`): **`$2.00` input / `$0.10` cacheRead (`0.05×` in checkout!) / `$10.00` output & thinking**, current `cacheWrite: $2.50` (`5m` reference at `L39`), plus planned **`cacheWrite5m?: $2.50` (`1.25×` input) & `cacheWrite1h?: $4.00` (`2.0×` input) (`[NEW v2.1]` `ModelPricing` fields, effective `2026-10-07`, re-verified `2026-11-22`, resolved at historical call time via `resolvePricingDetail(..., { at: call.timestampMs })` at `src/pricing-store.ts:448` -> `L477` -> `findPricingForDate()` at `src/pricing-store.ts:407`)**.
     - `GPT-OSS 120B` (`src/pricing-store.ts:153`): **`$0.09` input / `$0` cacheRead / `$0.36` output & thinking**.
2. **Tab 5 (`1×` Official API List Price) vs Tab 6 `QuotaValuationBasis` Toggle & Attributable-Interval / Unknown-Weight Guards:**
   - **Tab 5 (`Usage & Cost`)** always values historical spend and Plan ROI at **`1×` Official/Custom API List Prices** (`$4/$0.20/$20` Carbon, `$3/$0.15/$15` Neon) — never inflating API-equivalent spend by `3×`.
   - **Tab 6 (`Quotas`)** and `showQuotaValue` ambient chips formalize `QuotaValuationBasis = 'actual_api_1x' | 'pool_baseline_weighted'` over **fully attributable paired intervals $\mathcal{I}_{\text{attr}}$** (excluding intervals containing unpriced/unattributable calls from **BOTH the numerator AND the denominator** so an unattributable drop $\Delta q > 0$ never divides `$0` by $\Delta q$ to produce a bogus `$0` capacity; if only mixed partial intervals exist, expose them separately with `isPartialLowerBound: true` + `+` badge):
     - `'actual_api_1x'` (**`按实测接口价 (1× API-$)`**): $C_{\text{raw}} = \bigl(\sum_{k \in \mathcal{I}_{\text{attr}}} \Delta \text{costUsd}_{\text{API},k}\bigr) \big/ \bigl(\sum_{k \in \mathcal{I}_{\text{attr}}} \Delta q_k\bigr)$ when $\sum_{k \in \mathcal{I}_{\text{attr}}} \Delta q_k > 0$ (`null` otherwise).
     - `'pool_baseline_weighted'` (**`按池基准额度 (Neon 1× 等效)`**):
       $$C_{\text{pool}} = \frac{\sum_{k \in \mathcal{I}_{\text{attr}}} \sum_m \bigl(w_{\text{resolve}(m)} \cdot \Delta \text{costUsd}_{k,m}\bigr)}{\sum_{k \in \mathcal{I}_{\text{attr}}} \Delta q_k}, \qquad \text{activeModelRemainingUsd} = \frac{q_{\text{rem}} \cdot C_{\text{pool}}}{w_{\text{resolve}(m_{\text{active}})}}$$
       *(Guards: if $\sum_{k \in \mathcal{I}_{\text{attr}}} \Delta q_k \le 0$, $C_{\text{pool}} = \text{null}$ [`'insufficient_paired_burn'`]; if $\text{resolve}(m_{\text{active}})$ is unknown, unpriced in `'strict'` mode, or has no verified positive weight, return `activeModelRemainingUsd = null` with `unavailableReason: 'unpriced_strict_route' | 'unknown_model_weight'` — never substituting Carbon `w = 3` for an unknown model!)*
     - Dual-Layer `?` card & disclaimer (`PlainCopyLint`-safe): explains in plain prose that `Carbon` consumes shared pool quota `~3×` faster per API dollar (`~4×` per token) than `Neon` and one cold-cache prompt input token costs `20×` one warm-cached prompt input token (`95%` cache-read price discount), while stating explicitly that **`w_m` weights and `4.000×` weekly-to-5h ratios are client-side empirical calibrations (not official Google published guarantees) and AI-credit (`<= 0%` overage) deduction multipliers remain unverified until a `<= 0%` overage sample is observed**.
3. **Four Runtime Upgrades to `src/core/quota-cap-estimator.ts` & `src/core/quota-cap-runtime.ts` (Phase 4 PR #6):**
   - **(a) Unified Pure-L1 Mix-Shift Detection with IEEE-754 Boundary Tolerance (`src/core/quota-cap-estimator.ts:158-179, 1671-1762`):** Persist `modelCosts?: Record<string, number>` and `weightedPairedCostUsd?: number` on `QuotaCapSettledCycle`; evaluate `'shrunk'` / `'expanded'` on pool-weighted `impliedPoolBaselineCapUsd` and trigger `status: 'mix_shift_likely', mixNoteReason: 'model_shift'` whenever **unhalved L1 model-cost share distance $\text{L1} = \sum_m |s_{m,\text{cur}} - s_{m,\text{base}}| \ge 0.15 - 10^{-9}$** (`L1_MIX_SHIFT_EPS = 1e-9` so an exact mathematical `0.15` shift such as `50/50 -> 57.5/42.5` evaluating in IEEE-754 float64 to `0.14999999999999997` triggers deterministically while `0.14` stays normal!) OR $|\Delta \bar{w}| / \bar{w}_{\text{base}} \ge 0.15 - 10^{-9}$.
   - **(b) Active-Model Runway Projection:** Project both `impliedPoolBaselineCapUsd` and `activeModelRemainingUsd` (`q_rem * C_pool / w_active`, or `null` with `unavailableReason`) on `QuotaCapProjection`.
   - **(c) `7d` Weekly Lag Grace Applied to BOTH Expiry AND Late-Ingestion Paths (`src/core/quota-cap-estimator.ts:996-1005` AND `L2831`):** Replace scalar `LS_CACHE_LAG_GRACE_MS` with `resolveCacheLagGraceMs(windowKind)` (`600_000 ms` = `10m` for `'5h'`; **`3_600_000 ms` = `60m` for `'7d'`** bounded by `2h` offline gap) in **both** `expireStalePendingEntries()` (`L999`) **and** the steady-state `enforcePendingMaxAge` late-ingestion check (`L2831`) so light `Neon` turns (`< 0.3%` weekly drop) are neither discarded on arrival nor evicted before LS refreshes `weeklyQuota.remainingFraction`!
   - **(d) Single-Account Local CLI Spend Pairing (`src/core/quota-cap-runtime.ts:324, 373`):** When `knownAccountCount === 1` on the host, pair verified same-window `~/.gemini/antigravity-cli` calls (`accountKey !== 'unverified_cli'`) while quarantining multi-account/unverified CLI activity (`concurrentUnpairedCliActivity: true`, `src/core/agy-usage-cli.ts:36`).

### 5.2 Strict `usedPct` Bar Coloring, 7-State Strict-Precedence Quota OLS (Incl. `'reset_time_unknown'`) & 3-Field Timezone Buckets
1. **Bar Color & Exact-Decimal Pace Deadband:** Quota bars color **strictly by `usedPct`** (`< 65%` Graphite `--ed-chrome-fill`, `65–84%` `--ed-warn`, `>= 85%` `--ed-danger`); inclusive pace deadband `[-5%, +5%]` computes `cleanDiff = Math.round((Number(usedPct) - Number(elapsedPct)) * 1e6) / 1e6` before testing `Math.abs(cleanDiff) <= 5` (keeping IEEE-754 decimal boundaries such as `32.2 - 27.2 = 5.0` and `3.3 - 8.3 = -5.0` inside `on_pace` while `±5.1` stays outside; `> +5%` / `> +15%` over-pace tiers).
2. **7-State Strict-Precedence Account- & `windowKind`-Scoped Active-Segment / EWMA Quota OLS (`src/core/quota-curve.ts [NEW v2.1]`):**
   - **Window-Qualified 4-Part `|` Composite Series Key (`src/quota-runway.ts:65, 392-394, 403-409` `[EXTENDED IN v2.1]`):** Key series by **`${accountKey}|${poolId}|${windowKind}|${resetEpochKey}`** (exact **4 components joined by `|` delimiter** across `README`, `PRD`, `ARCH`, `TEST_PLAN`, and `buildWeeklyQuotaSeriesKey` at `src/quota-runway.ts:403-409`, where **`QuotaHorizonWindow` (`src/quota-runway.ts:65`) and `normalizeWeeklyWindow` / `normalizeWindowKind` (`src/quota-runway.ts:392-394`) are `[EXTENDED IN v2.1]` to `'5h' | '7d' | 'custom'` so `'custom'` windows are preserved verbatim rather than coerced to `'5h'`**, isolating `unverified_cli` and preventing `'5h'`, `'7d'`, and `'custom'` histories from ever colliding when their reset instants coincide!). Units: timestamps `t` in integer `ms`, `y = remainingPct` in `[0, 100]`, slopes $m_{\text{cycle}}, m_{\text{recent}}$ in `pct / ms`: `m_recent` fits the trailing `2h` window (`t_{n-1} - p.t <= 7_200_000`) when it qualifies (`>= 3` points spanning `>= 15m` with `>= 2%` drop, and on a `5h` pool spanning `>= 3_600_000 ms` whenever overall/active history spans `>= 3_600_000 ms`); otherwise **`extractActiveBurnSegment(pts)`** walks backwards `i = n - 1` down to `1` over deduplicated chronological samples `pts` (`dtMs = Math.round(pts[i].t - pts[i - 1].t) > 0`, **`stepDropE8 = Math.round((pts[i - 1].y - pts[i].y) * 1e8)`**), including `pts[i - 1]` while **`stepDropE8 > 0 && stepDropE8 >= dtMs`** (exact decimal-scaled integer comparison for `stepRate >= 1e-8 pct/ms` = `0.036% / h` = `0.144% / 4h`, avoiding IEEE-754 float division drift on `[144h: 40, 148h: 39.856]`!) and **stopping at the first non-burn / plateau step (`stepDropE8 <= 0 || stepDropE8 < dtMs`)**, always retaining at least the final pair `[pts[n - 2], pts[n - 1]]` when the trailing step itself has `stepDropE8 < dtMs` (giving `m_recent` its local shallow slope while overall forecast slope is still governed by $m = \min(m_{\text{cycle}}, m_{\text{recent}})$: e.g. `[0h:100, 44h:100, 88h:100, 132h:100, 136h:80, 140h:60, 144h:40]` → `'depletes_before_reset'` at `152h`, appending `148h: 39.856%` [`stepDropE8 = 14_400_000 === dtMs`] continues `[132h..148h]` → `'depletes_before_reset'` at `~157.95h`, appending `148h: 39.98%` [`stepDropE8 = 2_000_000 < dtMs`] stops at `[144h:40, 148h:39.98]` where both `m_recent` and `m_cycle` project `> 168h` → `'safe_until_reset'`, whereas a late low-remaining plateau such as `[148h: 6, 152h: 6]` still respects `m_cycle` when `m_cycle` depletes before `168h`); $m = \min(m_{\text{cycle}}, m_{\text{recent}})$. **Compute integer-ms `tZero = Math.round(t_last + y_last / (-m))` ONLY when `m < -1e-9` (`tZero = null` when `m >= -1e-9`)!**
   - **Strict Top-Down 7-State `if / else if` Forecast Precedence (unified across `README.md`, `PRD.md:390-397`, `ARCH`, `TEST_TOS_CROSSPLATFORM_PLAN.md` `CC-33`, and `src/quota-runway.ts:953-959` `[EXTENDED IN v2.1]`; note `'reset_time_unknown'` `[NEW v2.1]` replaces v1 `src/quota-runway.ts:958`'s unknown-reset `'at_risk'` in production TypeScript and `CC-33`, whereas companion HTML reference blueprints `F` & `W` interactively showcase the 6 finite-clock visual states):**
     1. **`'reset_pending'`** (`Number.isFinite(resetAtMs) && resetAtMs > 0 && nowMs >= resetAtMs`): `"已到重置时间，等待配额刷新"` — evaluated **first** so a flat series past `resetAtMs` never reports `'safe_until_reset'`!
     2. **`'exhausted'`** (`remainingPct <= 0`): `"当前周期配额已耗尽，等待重置"`
     3. **`'insufficient_samples'`** (`n < 3` distinct timestamps, cycle span `< 1h` [`5h`] / `< 24h` [`7d`], `S_xx <= 1e-6`, `nowMs - t_last > 1_800_000`, or stale pre-sleep `tZero !== null && tZero <= nowMs && remainingPct > 5`): `"采样积累或静置恢复中，待新样本更新"`
     4. **`'reset_time_unknown'`** (`[NEW v2.1]`, `!Number.isFinite(resetAtMs) || resetAtMs <= 0`, replacing v1 `src/quota-runway.ts:956-959`'s unknown-reset `'at_risk'` branch per `PRD.md:396` — when `tZero !== null && tZero > nowMs`, optionally surfaces unanchored depletion ETA `tZero` with unknown reset; otherwise `"重置时间未知，等待配额刷新"` / `"Reset time unknown"`, **NEVER falling through to `'safe_until_reset'`!**)
     5. **`'depletes_before_reset'`** (`Number.isFinite(resetAtMs) && resetAtMs > nowMs && tZero !== null && nowMs < tZero && tZero < resetAtMs` — **evaluated strictly before any `remainingPct <= 5` stale check so fresh `1%` remaining with future crossing `nowMs < tZero < resetAtMs` ALWAYS reports `'depletes_before_reset'`!**): `quota.eta.deplete`
     6. **`'stale_projection_reanchoring'`** (`Number.isFinite(resetAtMs) && resetAtMs > nowMs && tZero !== null && tZero <= nowMs` — **strictly past or at-`nowMs` crossing** where `0 < remainingPct <= 5` survived past projected zero): `"接近耗尽（随时可能触发限流）"` — **NEVER** reporting `"可撑至重置"`!
     7. **`'safe_until_reset'`** (`else` — guaranteed finite future `Number.isFinite(resetAtMs) && nowMs < resetAtMs`, `remainingPct > 0`, and `(tZero === null || tZero >= resetAtMs)`): `quota.eta.safe`.
3. **Non-Destructive Staged Midnight Rollover, Replay Watermark & 3-Field `(civilDateKey, utcHourStartMs, utcOffsetMin)` Buckets:**
   - **Non-Destructive Staged Rollover & Replay Boundary (`src/daily-archival.ts:218, 309, 657` & `src/app/sidecar-runtime.ts:2237`):** `dailyLedger.peekRolloverSnapshot(dateKey)` stages the day snapshot into `telemetry-v2/daily-archive/<YYYY-MM>.g<gen>.json` + `manifest.json` **before** mutating in-memory trackers; **only after** `manifest.json` returns `receipt.committed === true` does `acknowledgeCommittedRollover(dateKey, snapshotGen)` prune those exact committed call IDs and advance `lastArchivalDateKey` / `lastDurableLedgerWatermark`. *(Restart durability contract under `ENOSPC`/`EROFS`: failure-before-commit retains 100% of previously durable shards on disk and 100% of new arrivals in RAM across retries; across an abrupt process restart before any disk write succeeds, calls still present in replayable upstream sources — local `transcript_full.jsonl` or host ConnectRPC trajectory history after `lastDurableLedgerWatermark` — are deterministically replayed on next boot, whereas purely volatile unlogged calls cannot physically survive a restart onto a read-only disk; commit-before-ack idempotently recognizes the committed `G_n` archive on boot without double-counting.)*
   - **Midnight `-4s` Clock-Rollback Retry Queue (`src/daily-ledger.ts:1317`):** Calls with `0 < callTsMs - nowMs <= 15 * 60_000` return `'retryable'` in `pendingClockSkewCalls` instead of `'rejected_terminal'`.
   - **3-Field Composite `(localCivilDateKey, utcHourStartMs, utcOffsetMin)` Quota Bucket Key & `53–54`-Column Monday-Aligned `371`-Day Heatmap (`src/quota-runway.ts:462, 1076, 1412`):** Split intervals at **UTC-hour boundaries, local-civil-midnight boundaries, AND UTC-offset transition boundaries**, persisting/merging by **`${localCivilDateKey}|${utcHourStartMs}|${utcOffsetMin}`** with exact `elapsedMs` (`elapsedHours = elapsedMs / 3_600_000`, removing integer day-hour rounding at `src/quota-runway.ts:462`) so Lord Howe `2026-10-03 15:29Z` (`+630` min) and `15:31Z` (`+660` min) inside the same local date and UTC hour never merge! `Sessions` `<5m` focus sums `0 <= gapMs < 300_000`; the rolling **`371`-day Heatmap** iterates `new Date(y, m, d - offset)` across **`53–54` Monday-aligned ISO-week columns** (`7` weekday rows `0 = Mon .. 6 = Sun` × `53` columns when day 1 is Monday, or `54` columns with `0..6` leading and `0..6` trailing non-interactive decorative `<div aria-hidden="true">` partial-week padding cells when day 1 is Tue–Sun, yielding exact `371` focusable civil-date cells and `0` focusable blank padding cells!).

---

## 6. Expanded 7-Tab Panels, Keyed Polling Shell, 8-State WCAG AA Tokens & Unified Glossary

### 6.1 Complete Superset Navigation & Visible Anchor Route Table (`src/core/tab-routes.ts [NEW v2.1]`)
Unifies `ALL_TAB_ALIASES` & `resolveTabAlias` (`src/webview-document.ts:174-209`, stripping both `#` and `#tab-` via `.replace(/^#(?:tab-)?/, '')`!), `TAB_ROUTES` (`src/client/browser/webview-main.ts:700-726`), `MONITOR_COMMAND_DESTINATIONS` (`src/extension.ts:1284`), and `ALLOWED_OVERLAY_TARGET_TABS` (`src/app/cdp-injector.ts:99`, `src/app/sidecar-server.ts:122`, `src/app/sidecar-runtime.ts:769`), preserving `/` (`AUX_PANE`) and `/full` (`SIDEBAR`) entrypoints (`src/app/sidecar-server.ts:1569`, `app-plugin/sidecars/context_monitor/sidecar.json`). **All `anchor` values in `ROUTE_MAP` are bare DOM element IDs (zero leading `'#'`, passed directly to `document.getElementById(anchor)` at `src/client/browser/webview-main.ts:862`); in populated session state, every mapped anchor below resolves to a visible, focusable (`tabindex="-1"`) element and navigation executes `targetEl.scrollIntoView({ block: 'start' })` followed synchronously by `targetEl.focus({ preventScroll: true })` (with conditional `#swarm-inspection-banner` fallback to `#lockRootBtn` in the global top masthead [`tab: 'overview'`, matching `PRD.md:179` & `prototype-v2-full.html:15825, 15837`] when no child worker is actively inspected), whereas in `0`-session empty state (`prototype-v2-full.html:8053`, before populated section headings mount), tab/anchor routes switch cleanly to the target tab and focus its empty-state primary CTA / panel heading (`#ovRestoreSessionsBtn` on `Overview` or the active `.tab-pane` root heading) with zero thrown errors:**

| # | Canonical ID | Wide Label (`zh-CN` / `en`) | Compact `<=480px` (`zh-CN` / `en`) | Complete Accepted Aliases (`ALL_TAB_ALIASES` + `resolveTabAlias`, bare or `#` / `#tab-`) | Visible Populated Anchor Remapping (`{ tab, anchor }` — Bare ID) |
| --- | --- | --- | --- | --- | --- |
| **1** | `overview` | `概览` / `Overview` | `概览` / `Home` | **`overview`** *(v1)*, `home`, `summary`, `dashboard`, **`overview-context-heading`**, **`swarm-inspection-banner`** | `'overview-context-heading'` → `{ tab: 'overview', anchor: 'overview-context-heading' }`; `'swarm-inspection-banner'` → `{ tab: 'overview', anchor: 'swarm-inspection-banner' }` (focuses `#swarm-inspection-banner` when a worker is inspected; when hidden / no worker inspected, falls back to focusing `#lockRootBtn` in the global top masthead on `tab: 'overview'` per `PRD:179`, `F:15825, 15837`) |
| **2** | `requests` | `请求` / `Requests` | `请求` / `Calls` | **`gm`**, **`gmdata`**, **`gm-data`**, **`activity`** *(all 4 v1!)*, **`slot-activity`**, **`req-ledger-heading`**, `requests`, `calls`, `ledger`, `model-calls`, `timeline` | `'activity'`, `'slot-activity'`, `'req-ledger-heading'` → `{ tab: 'requests', anchor: 'req-ledger-heading' }` (visible, focusable heading; `#slot-activity` unhidden when legacy fallback renders) |
| **3** | `sessions` | `会话` / `Sessions` | `会话` / `Chats` | **`sessions`**, **`chats`**, **`chat-history`** *(all 3 v1!)*, `history`, `swarm`, `conversations` | — |
| **4** | `context` | `上下文` / `Context` | `空间` / `Ctx` | `context`, `breakdown`, `ctx`, `intel`, `context-intel`, `anatomy` | — |
| **5** | `usage` | `用量与费用` / `Usage & Cost` | `用量` / `Usage` | **`calendar`**, **`usage`**, **`cost`**, **`pricing`** *(all 4 v1!)*, **`slot-pricing`**, `heatmap` | `'cost'`, `'pricing'`, `'slot-pricing'` → `{ tab: 'usage', anchor: 'slot-pricing' }` (visible, scrolled & focused pricing panel) |
| **6** | `quotas` | `配额` / `Quotas` | `配额` / `Quota` | **`models`**, **`profile`**, **`account`**, **`accounts`** *(all 4 v1!)*, **`slot-profile`**, **`model-quota-heading`**, **`profilebillingdayinput`**, `quotas`, `quota`, `allowance` | `'profile'\|'account'\|'accounts'\|'slot-profile'` → `{ tab: 'quotas', anchor: 'slot-profile' }`; **`'model-quota-heading'` → `{ tab: 'quotas', anchor: 'model-quota-heading' }`**; **`'profilebillingdayinput'` → `{ tab: 'quotas', anchor: 'profileBillingDayInput' }`** |
| **7** | `settings` | `设置` / `Settings` | `设置` / `Prefs` | **`settings`** *(v1)*, `prefs`, `updates`, **`aboutupdatessection`**, **`updatessettingscard`**, `cdp`, **`settings-cdp-card`**, **`appoverlayscard`**, `rules`, **`global-rules`**, **`globalrulescard`**, `backup`, **`storagehealthcard`**, `storage-health-card`, **`quotanotifyinput`** | `'updates'\|'aboutupdatessection'\|'updatessettingscard'` → `updatesSettingsCard`; `'cdp'\|'settings-cdp-card'\|'appoverlayscard'` → `settings-cdp-card`; `'rules'\|'global-rules'\|'globalrulescard'` → `globalRulesCard`; `'backup'\|'storagehealthcard'\|'storage-health-card'` → `{ tab: 'settings', anchor: 'storageHealthCard' }` (bare ID, no `'#'`); **`'quotanotifyinput'` → `quotaNotifyInput`** (`src/webview-overview-tab.ts:460`, `src/webview-settings-tab.ts:1006` — scrolls & sets `document.activeElement.id === 'quotaNotifyInput'`!) |
| *Util* | `about` | `关于` / `About` (Topbar `ⓘ`) | `ⓘ` | **`about`** *(v1)*, `info` | Opens visible `#tab-about` / Topbar `ⓘ About` view |

- **`360px` `AUX_PANE` Anti-Clip & Anti-Crush Rules:** `#primaryTabNav` renders zero `1..7` prefixes and collapses via `@container (max-width: 480px)` + `@media (max-width: 640px)` + `ResizeObserver` container-class sync to compact icons + short labels (`概览·请求·会话·空间·用量·配额·设置` / `Home·Calls·Chats·Ctx·Usage·Quota·Prefs`). `#mastheadContextBar` pickers and Swarm worker cards enforce `flex: 1 1 180px; min-width: 180px` wrap bases.

### 6.2 Keyed 4s Polling Shell, Non-Modal Persistent Drawers & `v1.18.4` Parity (`src/client/browser/drawer-shell.ts [NEW v2.1]`, `src/webview-document.ts`, `src/client/browser/webview-main.ts`)

1. **Preserved Shell DOM Contract & Nonce Separation:**
   - Separate `cspNonce` (`src/webview-document.ts:284, 1550`) from `ideHostNonce` (`src/webview-panel.ts:3652`, `src/client/browser/webview-main.ts:161-274`).
   - Preserve `#nativeHudHost > #nativeHudBar` (`patchNativeHudInPlace()` across `webview-main.ts:4383` and `src/app/host-bridge.ts:859`, updating text/attributes on existing chip `<button>` nodes without replacing focused controls or microdrawer nodes!) and `<main id="monitor-content">` with `.tab-pane#tab-<id>` + `.tab-slot#slot-<id>[data-tab-slot]` (all 15 pane/slot route targets preserved).
   - Restore D9 3-Field Swarm Root Lock (`observedHostFocus`, `lockedRootId`, `inspectedMemberId` from `src/conversation-selector.ts:109-111`) in `#mastheadContextBar` (`#lockMainBtn`, `#swarm-inspection-banner`, `← 返回主对话`).
2. **Logical Interaction Preservation, Selector-Based Drawer Focus & Full Mask Invalidation:**
   - Static filter toolbars (`#reqSearchInput`, `<select>` filters), `?` help triggers, worker controls, and `#globalRulesCard` `<textarea>` mount once outside virtualized row bodies — surviving 4s ticks with active CJK IME composition, `(anchorCallKey, offsetPx)` + `scrollLeft`, and dirty Global Rules drafts (guarded by disk `(mtimeMs, sha256)` conflict detection **and** blank-save confirmation!).
   - **`Requests` & `Usage & Cost` Shared CSV Formula Guard (`src/client/browser/requests-virtualizer.ts [NEW v2.1]` & `src/cli-usage-scanner.ts:2825`):** Virtualizer mounts `<= 40` viewport rows (`<= 60` DOM `<tr>`s incl. overscan) for `2,500+` calls and derives KPI strip, 7-metric chart (`Tokens · Cost · Count · Decode · TTFT · Context Δ` *[intentional passive Antigravity adaptation replacing Magpie's proxy-only HTTP `Traffic (bytes)`]* `· Cache %`), Fritsch-Carlson monotone splines, and `272px` Top-7 rankings **from the active filtered request set**. Both `Requests`, `Usage & Cost` (`Calendar`), and the reference prototypes share **one identical `escapeCsvCell(value)` predicate** (unified across `ARCH`, `PRD`, `TEST_PLAN`, `F`, and `W`): inspect **both** raw `str` **and** `str.replace(/^[\s\u0000-\u0020\u007F-\u00A0\u1680\u2000-\u200F\u2028-\u202F\u205F\u2060\u3000\uFEFF]+/, '')` (stripping all Unicode `\s`, C0/C1 controls `U+0000..U+0020` & `U+007F..U+009F`, `U+0085` NEL, `U+00A0` NBSP, zero-width/bidi format chars `U+200B..U+200F` / `U+2028..U+202F` / `U+2060` / `U+FEFF`, and `U+3000` ideographic space!) for leading **`[=+\-@|\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]` (`= + - @ | \t \r \n ＝ ＋ － ＠`)**, prefixing `'` inside RFC-4180 double quotes on every matching string cell!
   - **Stable `lastDrawerTriggerSelector` Focus Restore (`#acmPersistentDrawerRoot`):** Because virtualized table re-renders detach old `<tr>` DOM nodes, opening a non-modal `<aside id="acmPersistentDrawerRoot">` drawer stores a logical selector (`{ kind: 'requestRow', callKey }`, `{ kind: 'turnSpark', turnIndex }`, `{ kind: 'ctxTile', itemId }`), scrolling the virtualizer if needed and re-querying the live DOM node on `Esc` close so focus **never** drops to `document.body`! Cross-drawer `"查看此轮上下文"` links pass `{ cascadeId, branchId, turnIndex }` end-to-end.
   - **Complete Mask-Transition Invalidation (`purgeRevealedPrivacyData()`, `src/client/browser/webview-main.ts:2443`):** Toggling `privacyMasked` ON (or switching account/session) aborts active `AbortController` requests, increments `inspectorReqSeq`, **immediately purges or re-renders `#acmPersistentDrawerRoot` (including any open CSV/export preview or waterfall drawer!), active filter pills (`#clearLentFilterBtn` keyed by opaque worker/session handle rather than cached raw session title!), hidden `#nativeHudBar` microdrawer content, `#globalSessionPicker` option labels/opaque-indexed values, and all in-memory `v2Payloads` islands**, and never writes `ctxtext` to `vscode.setState()` or `sessionStorage`.
   - **100% `v1.18.4` Parity:** Preserves distinct `Handoff Brief v2`, `Compaction Recovery Brief`, and `/context` copy actions (each with working clipboard copy + confirmation), expandable `Orchestrator Split`, Topbar `ⓘ About`, first-open banner, `buildAccountStatusPanel`, AI Credits/`agy usage`/model catalog, and `src/core/currency.ts:52-200, 589-605, 714, 745` mode-aware 10-currency table (`USD $`, `CAD CA$`, `AUD A$`, `HKD HK$`, `CNY ¥`, `EUR €`, `GBP £`: `2` standard/compact & `4` micro decimals; `TWD NT$`: `2` standard / `0` compact & `4` micro decimals; `JPY JP¥`, `KRW ₩`: `0` standard/compact & `2` micro decimals; `DEFAULT_MICRO_THRESHOLD_USD = $0.01` [`L66`] and per-call `usdThreshold = DEFAULT_CALL_MICRO_THRESHOLD_USD = $0.001` [`L67`], which `resolveMicroCostThreshold('USD', { mode: 'call' })` aligns to `displayThreshold = $0.01` [`L598-604, 714`] for 4-decimal micro switching [`$0.005 -> '$0.0050'`], while `<$0.0001` [`<JP¥0.01` / `<₩0.01` at `L745`] is the post-rounding non-zero underflow display floor [`$0.00004 -> '<$0.0001'`], plus `+` partial unpriced badge).

### 6.3 8-State CSS Tokens, Component-State WCAG 2.1 AA Guards & Polarity-Safe Transitions

> **Root `DESIGN.md` Compatibility Note:** Phase 2 (PR #4) appends a v2.1 superseding section to root `DESIGN.md` updating the `v1.18.4` 6-tab Studio Cobalt specification to the 7-tab Calm Graphite Chrome + 4-Theme (`Light / Dark / Paper / Ink`) + Orthogonal Colorblind Pattern system below.

#### A. Strict Elevation, Border-Reset, Polarity Transition & Component-State Contrast Rules
1. **Preflight Border Reset & Uniform `1px` Hairlines:** Base preflight explicitly sets `*, *::before, *::after { box-sizing: border-box; border-width: 0; border-style: solid; border-color: var(--ed-border); }` so single-side utilities (`.border-l.border-dashed` on nested worker trees) never inherit browser-default `3px` widths on top/right/bottom! Zero `box-shadow` everywhere in `Paper` & `Ink` (`--ed-shadow-card/seg/pop: none`), zero `3px` `.acm-takeaway-banner` stripes, zero `backdrop-filter`, zero `<linearGradient>`.
2. **Atomic Opposite-Polarity Flip (Synchronous Subtree Suppression Across Manual AND `matchMedia` `auto` Switches):** Apply `transition: background-color 260ms linear, color 260ms linear, border-color 260ms linear` **only on same-polarity switches** (`Paper ↔ Light` or `Ink ↔ Dark`). On **opposite-polarity switches** (`Paper/Light ↔ Ink/Dark` or `hc-*`, including OS `matchMedia('(prefers-color-scheme: dark)')` `auto` changes!) or `@media (prefers-reduced-motion: reduce)`, synchronously set `data-polarity-switching="1"` on root (`[data-polarity-switching="1"], [data-polarity-switching="1"] * { transition: none !important; }`), swap `data-acm-theme`, force a synchronous style flush (`void root.offsetWidth`), and clear the attribute on the next animation frame (strictly forbidding `document.startViewTransition()` or view-opacity crossfades, which blend `#EAE7E0` and `#253031` through `~1.01:1` midpoint washout!). Host `body.vscode-high-contrast` (`hc-dark`) and `body.vscode-high-contrast-light` (`hc-light`) always win over user/auto theme selections across all Webview, Overlay, and Status Bar SVG renderers.
3. **Component-State Contrast & Chart Legibility Invariants (Beyond Base Palette Pairs):**
   - WCAG 2.1 cutoffs use exact unrounded rational **`18pt = 24px` normal** and **`14pt = 14 * 96 / 72 = 56 / 3` px (`18.6666...px`) bold** (`>= 4.50:1` below cutoff; `>= 3.00:1` at/above cutoff & SC 1.4.11 non-text UI/marks).
   - **Selected Row Alert Backing:** Inside selected/active rows (`--ed-surface-active`), `.hanko-alert` / danger badges render an opaque `background: var(--ed-surface)` (`#253031` in `Ink` → **`>= 5.38:1`**, avoiding translucent `--ed-danger-soft` over `#2F3C3D` which drops to `4.45:1`!).
   - **Unified Chart Font Scale (`>= 9 CSS px` SVG Axis / `>= 11 CSS px` DOM Body) & `0.15` Single-Wash Overlap Rule:** Render SVG charts at measured container CSS pixel width (`viewBox="0 0 ${widthPx} ${heightPx}"`, `1 SVG unit === 1 CSS px`) so SVG chart axis/tick labels never shrink below **`>= 9 CSS px` minimum** (`10–11 CSS px` target at `360px` width, while all DOM body/metadata text stays `>= 11 CSS px`), stacked bar segments leave a true `>= 1 CSS px` exposed gap *outside* any stroke, multi-series line charts apply the **`0.15` (`15%`)** sRGB area wash **only to the primary/hovered series** (verified `>= 4.50:1` text / `>= 3.00:1` strokes on that `0.15` wash, keeping secondary series crisp unwashed strokes `>= 3.15:1`), and Quota forecast lines use `--ed-ink-muted` (`>= 4.77:1`) dashed strokes instead of low-opacity fades.

#### B. Exact 8-State + High-Contrast CSS Custom Properties (`src/webview-editorial-styles.ts` & `src/app/cdp-overlay-assets.ts`)

```css
/* 1. 宣纸 Paper (SANROKstudio warm cotton matte paper — zero shadow everywhere) */
[data-acm-theme="paper"], [data-theme="paper"] {
  --ed-bg: #EDEAE4;
  --ed-surface: #EAE7E0;
  --ed-surface-well: #E4E0D8;
  --ed-surface-active: #DDD8CE;
  --ed-cli-bg: #E1DED6;
  --ed-border: #CAC7C1;          /* Decorative 1px structural grid divider ONLY */
  --ed-control-border: #7A766E;  /* >= 3.18:1 on ALL surfaces incl. hover (#DDD8CE) */
  --ed-ink: #2B2A24;
  --ed-ink-secondary: #4A4841;
  --ed-ink-muted: #534F49;       /* >= 4.88:1 on ALL surfaces, hover & 16% washes */
  --ed-ink-faint: #76726A;       /* >= 3.41:1 graphical ticks/icons on ALL surfaces */
  --ed-chrome-fill: #2F3A3C;
  --ed-chrome-sub: #525C59;
  --ed-cta-ink: #ECFAFB;
  --ed-accent: #596B5C;
  --ed-good: #3F634D;
  --ed-good-text: #2D523B;
  --ed-good-soft: rgba(45, 82, 59, 0.11);
  --ed-warn: #8A5E24;
  --ed-warn-text: #694514;
  --ed-warn-soft: rgba(138, 94, 36, 0.12);
  --ed-danger: #A64336;
  --ed-danger-text: #872F23;
  --ed-danger-soft: rgba(166, 67, 54, 0.10);
  --c1: #3B566B; /* chat */        --c2: #4E6B58; /* skills */
  --c3: #876229; /* rules */       --c4: #9E4B3B; /* tool_results */
  --c5: #42666C; /* tool_calls */  --c6: #66635B; /* system */
  --c7: #736F66; /* thinking */    --c8: #855550; /* Tool Mix 8 */
  --c9: #5D6B4D; /* Tool Mix 9 */
  --h0: #E2DED6; --h1: #C5CEC6; --h2: #97AA9C; --h3: #596B5C; --h4: #2F3A3C; --h-stroke: #76726A;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}

/* 2. 松烟 Ink (SANROKstudio deep sumi-pine ink — zero shadow everywhere, never #000) */
[data-acm-theme="ink"], [data-theme="ink"] {
  --ed-bg: #1F2829;
  --ed-surface: #253031;
  --ed-surface-well: #283435;
  --ed-surface-active: #2F3C3D;
  --ed-cli-bg: #192122;
  --ed-border: #3B4445;
  --ed-control-border: #7D8A8B;  /* >= 3.21:1 on ALL surfaces incl. hover (#2F3C3D) */
  --ed-ink: #EEF3F1;
  --ed-ink-secondary: #C6D0CE;
  --ed-ink-muted: #B4BEBF;       /* >= 4.77:1 on ALL surfaces, hover & 16% washes */
  --ed-ink-faint: #828F90;       /* >= 3.45:1 graphical ticks/icons on ALL surfaces */
  --ed-chrome-fill: #E2E3DC;
  --ed-chrome-sub: #9FB0AD;
  --ed-cta-ink: #1B1A15;
  --ed-accent: #869E8B;
  --ed-good: #7BAE8F;
  --ed-good-text: #9BD1AF;
  --ed-good-soft: rgba(123, 174, 143, 0.13);
  --ed-warn: #D4A55E;
  --ed-warn-text: #EAC07E;
  --ed-warn-soft: rgba(212, 165, 94, 0.14);
  --ed-danger: #D97766;
  --ed-danger-text: #F7A698;     /* >= 4.98:1 on surface; selected row backs badge with var(--ed-surface) >= 5.38:1! */
  --ed-danger-soft: rgba(217, 119, 102, 0.14);
  --c1: #86ACC4; --c2: #86AB93; --c3: #D4AA6A; --c4: #DC8B78; --c5: #82ACB2;
  --c6: #9EA8A5; --c7: #889697; --c8: #D1958C; --c9: #9AB391;
  --h0: #293536; --h1: #3B4E49; --h2: #567063; --h3: #869E8B; --h4: #D8DDD4; --h-stroke: #828F90;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}

/* 3. 亮色 Light (Calm Graphite Chrome + Low-Chroma Mineral Scale) */
[data-acm-theme="light"], [data-theme="light"] {
  --ed-bg: #F4F5F7;
  --ed-surface: #FFFFFF;
  --ed-surface-well: #F1F3F6;
  --ed-surface-active: #E6E9EF;
  --ed-cli-bg: #EEF1F5;
  --ed-border: #E1E5EC;
  --ed-control-border: #778192;
  --ed-ink: #1B1F26;
  --ed-ink-secondary: #454D5B;
  --ed-ink-muted: #525A68;
  --ed-ink-faint: #768091;
  --ed-chrome-fill: #2C333F;
  --ed-chrome-sub: #475569;
  --ed-cta-ink: #FFFFFF;
  --ed-accent: #456B94;
  --ed-good: #38725B;
  --ed-good-text: #265C47;
  --ed-good-soft: rgba(38, 92, 71, 0.10);
  --ed-warn: #9A6A22;
  --ed-warn-text: #754E12;
  --ed-warn-soft: rgba(154, 106, 34, 0.11);
  --ed-danger: #B54B3E;
  --ed-danger-text: #943226;
  --ed-danger-soft: rgba(181, 75, 62, 0.10);
  --c1: #456B94; --c2: #467564; --c3: #946B2D; --c4: #A85C48; --c5: #46737E;
  --c6: #6A7180; --c7: #747D8C; --c8: #946071; --c9: #637A4A;
  --h0: #EAEDF2; --h1: #CFDBE8; --h2: #9DB7D1; --h3: #5B80A6; --h4: #355478; --h-stroke: #768091;
  --ed-shadow-card: none;
  --ed-shadow-seg: 0 1px 2px rgba(20, 26, 36, 0.08);
  --ed-shadow-pop: 0 12px 32px rgba(15, 23, 42, 0.12);
}

/* 4. 暗色 Dark (Calm Graphite Chrome + Mist Mineral Scale) */
[data-acm-theme="dark"], [data-theme="dark"] {
  --ed-bg: #111419;
  --ed-surface: #171B22;
  --ed-surface-well: #1E232C;
  --ed-surface-active: #262C37;
  --ed-cli-bg: #141920;
  --ed-border: #272E3A;
  --ed-control-border: #6D788D;
  --ed-ink: #EDF0F5;
  --ed-ink-secondary: #BFC7D5;
  --ed-ink-muted: #A3ADBE;
  --ed-ink-faint: #758095;
  --ed-chrome-fill: #CBD5E1;
  --ed-chrome-sub: #94A3B8;
  --ed-cta-ink: #111419;
  --ed-accent: #7BA3CC;
  --ed-good: #6EB398;
  --ed-good-text: #8CD1B6;
  --ed-good-soft: rgba(110, 179, 152, 0.13);
  --ed-warn: #D4A564;
  --ed-warn-text: #E6BB7E;
  --ed-warn-soft: rgba(212, 165, 100, 0.14);
  --ed-danger: #DC7F71;
  --ed-danger-text: #F59F91;
  --ed-danger-soft: rgba(220, 127, 113, 0.14);
  --c1: #7BA3CC; --c2: #74AD99; --c3: #D4A564; --c4: #CF8974; --c5: #73A6B3;
  --c6: #9AA3B2; --c7: #7D8799; --c8: #C493A3; --c9: #95B078;
  --h0: #1E232C; --h1: #24384E; --h2: #355678; --h3: #5883AD; --h4: #7BA3CC; --h-stroke: #758095;
  --ed-shadow-card: none;
  --ed-shadow-seg: 0 1px 2px rgba(0, 0, 0, 0.24);
  --ed-shadow-pop: 0 14px 36px rgba(0, 0, 0, 0.42);
}

/* 5. Orthogonal Colorblind-Safe Series Overlays (SC 1.4.11 >= 3.5:1 on BOTH light & dark grounds!) */
[data-acm-theme="paper"][data-a11y-pattern="true"],
[data-acm-theme="light"][data-a11y-pattern="true"],
[data-theme="paper"][data-a11y-pattern="1"],
[data-theme="light"][data-a11y-pattern="1"] {
  --c1: #005A8E; --c2: #006B4F; --c3: #8A5D00; --c4: #A64600; --c5: #1B6CA3;
  --c6: #526073; --c7: #8C436D; --c8: #7A4E00; --c9: #2E6930;
}

[data-acm-theme="ink"][data-a11y-pattern="true"],
[data-acm-theme="dark"][data-a11y-pattern="true"],
[data-theme="ink"][data-a11y-pattern="1"],
[data-theme="dark"][data-a11y-pattern="1"] {
  --c1: #56B4E9; --c2: #34D399; --c3: #E69F00; --c4: #F28149; --c5: #93C5FD;
  --c6: #98A6B8; --c7: #E29CC4; --c8: #F0B469; --c9: #8ED18A;
}

/* 6. Top-Priority High-Contrast Host Overrides (Always win over user/auto theme selection; hc-dark first inherits its remaining 27/42 tokens from [data-acm-theme="dark"] and hc-light first inherits its remaining 27/42 tokens from [data-acm-theme="light"] before applying the 15 HC overrides below) */
body.vscode-high-contrast, [data-acm-theme="hc-dark"] {
  --ed-bg: #000000; --ed-surface: #0A0A0A; --ed-surface-well: #121212; --ed-surface-active: #1F1F1F;
  --ed-border: #6FC3DF; --ed-control-border: #FFFFFF; --ed-ink: #FFFFFF; --ed-ink-secondary: #F0F0F0;
  --ed-ink-muted: #E0E0E0; --ed-ink-faint: #C8C8C8; --ed-chrome-fill: #FFFFFF; --ed-cta-ink: #000000;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}
body.vscode-high-contrast-light, [data-acm-theme="hc-light"] {
  --ed-bg: #FFFFFF; --ed-surface: #FFFFFF; --ed-surface-well: #F5F5F5; --ed-surface-active: #EAEAEA;
  --ed-border: #0F4A85; --ed-control-border: #000000; --ed-ink: #000000; --ed-ink-secondary: #141414;
  --ed-ink-muted: #242424; --ed-ink-faint: #404040; --ed-chrome-fill: #000000; --ed-cta-ink: #FFFFFF;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}
@media (forced-colors: active) {
  * { forced-color-adjust: auto; box-shadow: none !important; }
}
```
- **Deterministic 42-Token High-Contrast Base-Palette Inheritance Rule (`src/webview-editorial-styles.ts`, `src/app/cdp-overlay-assets.ts`, `src/core/statusbar-svg.ts [NEW v2.1]`):** `hc-dark` (`body.vscode-high-contrast` / `[data-acm-theme="hc-dark"]`) deterministically inherits all **`27 / 42` remaining non-overridden tokens** (`--ed-cli-bg`, `--ed-chrome-sub`, `--ed-accent`, `--ed-good`, `--ed-good-text`, `--ed-good-soft`, `--ed-warn`, `--ed-warn-text`, `--ed-warn-soft`, `--ed-danger`, `--ed-danger-text`, `--ed-danger-soft`, `--c1..--c9` [with the dark `+CB` `--c1..--c9` overlay applied when `a11yPatternOverlay === true`], `--h0..--h4`, `--h-stroke`) from **`[data-acm-theme="dark"]`** before applying its `15` HC overrides (`{ ...PALETTES.dark, ...(cb ? CB_DARK_9 : {}), ...HC_DARK_15 }`); `hc-light` (`body.vscode-high-contrast-light` / `[data-acm-theme="hc-light"]`) deterministically inherits all **`27 / 42` remaining non-overridden tokens** from **`[data-acm-theme="light"]`** (with the light `+CB` `--c1..--c9` overlay applied when `a11yPatternOverlay === true`) before applying its `15` HC overrides (`{ ...PALETTES.light, ...(cb ? CB_LIGHT_9 : {}), ...HC_LIGHT_15 }`). Under this composition, **HC text and primary control tokens (`--ed-ink*`, `--ed-chrome-fill`, `--ed-control-border`) achieve `>= 7.50:1` (AAA; `>= 11.4:1` actual text), HC structural borders (`--ed-border`) achieve `>= 7.45:1` (`7.4644:1` [`7.46:1`] worst active pair `#0F4A85` `--ed-border` vs `#EAEAEA` `--ed-surface-active` in `hc-light`, `8.9801:1` [`8.98:1`] at rest vs `#FFFFFF` `--ed-surface` / `--ed-bg`, and `8.236842:1` [`8.24:1`] vs `#F5F5F5` `--ed-surface-well`), and inherited `27 / 42` `dark`/`light` base `--c1..--c9` graphical series marks achieve `>= 3.45:1` (`3.4533:1` [`3.45:1`] minimum for inherited `--c7` `#747D8C` vs `hc-light` `--ed-surface-active` `#EAEAEA`, strictly `>= 3.00:1` WCAG 2.1 AA SC 1.4.11)**.

#### C. 8-State Palette Token Contrast Matrix (`1,392 / 1,392` Palette Checks; Live-DOM Component Gate in `tests/theme-contrast-and-motion.test.ts [NEW v2.1]`)
*(Palette-pair verification using unrounded sRGB compositing on real §6.3.B tokens; in `.q-elapsed` [1px `--ed-ink` core + 1px `--ed-surface` light/dark halo borders], in `Paper` the **`--ed-surface` (`#EAE7E0`) light halo** vs **`--ed-chrome-fill` (`#2F3A3C`) Graphite bar fill** measures **`9.49:1` (`9.4930:1`)**, whereas **`--ed-ink` (`#2B2A24`) core** vs **`--ed-chrome-fill` (`#2F3A3C`)** measures **`1.23:1` (`1.2275:1`)** — which is why the 2-tone core + halo mark is required — while `--ed-ink` (`#2B2A24`) core measures **`10.93:1` (`10.9311:1`)** vs `--ed-surface-well` (`#E4E0D8`) well track, **`10.13:1` (`10.1331:1`)** vs `--ed-surface-active` (`#DDD8CE`), and **`8.53:1` (`8.5315:1`)** vs `--ed-border` (`#CAC7C1`) unfilled bar track; live rendered component states are gated in `tests/theme-contrast-and-motion.test.ts [NEW v2.1]`)*:

| State (`Theme × CB`) | Palette Checks | Worst Normal-Text Pair (`>= 4.50:1`) | Worst UI / Series Pair (`>= 3.00:1`) | 2-Tone `.q-elapsed` Surface Halo vs Graphite & Semantic Fills *(Core vs Well / Unfilled Track)* | Palette Gate |
| --- | ---: | --- | --- | --- | :---: |
| **`1. Paper`** | 174 | `4.93:1` (`inkMuted` on `16% c1 + well`) | `3.18:1` (`controlBorder` on `active`) | Halo `9.49:1` (`#EAE7E0`/`#2F3A3C`; `>= 4.58:1` warn/danger; core `#2B2A24` `10.93:1` well / `10.13:1` active / `8.53:1` border, `1.23:1` Graphite) | **PASS** |
| **`2. Paper + CB`** | 174 | `4.88:1` (`inkMuted` on `16% CB-c1 + well`) | `3.18:1` (`controlBorder` on `active`) | Halo `9.49:1` (`#EAE7E0`/`#2F3A3C`; `>= 4.58:1` warn/danger; core `#2B2A24` `10.93:1` well / `10.13:1` active / `8.53:1` border, `1.23:1` Graphite) | **PASS** |
| **`3. Ink`** | 174 | `4.98:1` (`dangerText` on `dangerSoft + surfaceActive`) | `3.21:1` (`controlBorder` on `active`) | Halo `10.52:1` (`#253031`/`#E2E3DC`; `>= 4.38:1` warn/danger; core `#EEF3F1` `11.47:1` well / `8.92:1` border, `1.15:1` Graphite) | **PASS** |
| **`4. Ink + CB`** | 174 | `4.77:1` (`inkMuted` on `16% CB-c5 + well`) | `3.21:1` (`controlBorder` on `active`) | Halo `10.52:1` (`#253031`/`#E2E3DC`; `>= 4.38:1` warn/danger; core `#EEF3F1` `11.47:1` well / `8.92:1` border, `1.15:1` Graphite) | **PASS** |
| **`5. Light`** | 174 | `5.08:1` (`inkMuted` on `16% c1 + well`) | `3.23:1` (`controlBorder` on `active`) | Halo `12.71:1` (`#FFFFFF`/`#2C333F`; `>= 4.70:1` warn/danger; core `#1B1F26` `14.87:1` well / `13.08:1` border, `1.30:1` Graphite) | **PASS** |
| **`6. Light + CB`** | 174 | `4.88:1` (`inkMuted` on `16% CB-c1 + well`) | `3.23:1` (`controlBorder` on `active`) | Halo `12.71:1` (`#FFFFFF`/`#2C333F`; `>= 4.70:1` warn/danger; core `#1B1F26` `14.87:1` well / `13.08:1` border, `1.30:1` Graphite) | **PASS** |
| **`7. Dark`** | 174 | `5.16:1` (`inkMuted` on `16% c3 + well`) | `3.15:1` (`controlBorder` on `active`) | Halo `11.63:1` (`#171B22`/`#CBD5E1`; `>= 6.01:1` warn/danger; core `#EDF0F5` `13.80:1` well / `11.95:1` border, `1.30:1` Graphite) | **PASS** |
| **`8. Dark + CB`** | 174 | `4.87:1` (`inkMuted` on `16% CB-c5 + well`) | `3.15:1` (`controlBorder` on `active`) | Halo `11.63:1` (`#171B22`/`#CBD5E1`; `>= 6.01:1` warn/danger; core `#EDF0F5` `13.80:1` well / `11.95:1` border, `1.30:1` Graphite) | **PASS** |

### 6.4 Canonical 7+1 Partition Mapping & 8+2 (+2 Tool-Mix) SVG `<pattern>` Definitions (`src/core/svg-print-patterns.ts [NEW v2.1]`)

| Partition Key (`ContextPartitionKey`) | Color Slot | Mineral Name | Pattern ID (`url(#...)`) | Line `stroke-dasharray` / Marker | Default Hybrid Provenance | Plain `zh-CN` / `en` Label |
| --- | --- | --- | --- | --- | --- | --- |
| `'chat'` | `--c1` | Fog Steel (`雾钢蓝`) | `acm-pat-solid` | `none` / `●` circle | `reconciled_estimate` (`估算 (真值总和对齐)`) | `对话历史` / `Conversation` |
| `'skills'` | `--c2` | Pine Sage (`松针绿`) | `acm-pat-sage` | `6 3` / `■` square | `reconciled_estimate` (`估算 (真值总和对齐)`) | `技能摘要目录` / `Skill Catalog` |
| `'rules'` | `--c3` | Warm Sand (`暖沙赭`) | `acm-pat-hatch45` | `2 2` / `▲` triangle | `reconciled_estimate` (`估算 (真值总和对齐)`) | `项目与全局规则` / `Rules (GEMINI/AGENTS)` |
| `'tool_results'` | `--c4` | Dusty Terracotta (`尘陶红`) | `acm-pat-bayer` | `8 3 2 3` / `◆` diamond | `reconciled_estimate` (`估算 (真值总和对齐)`) | `工具返回结果` / `Tool Outputs` |
| `'tool_calls'` | `--c5` | Slate Teal (`岩青蓝`) | `acm-pat-cross` | `12 3` / `▼` inv-tri | `reconciled_estimate` (`估算 (真值总和对齐)`) | `工具调用与参数` / `Tool Calls & Args` |
| `'system'` | `--c6` | Stone Gray (`砾石灰`) | `acm-pat-wash` | `4 4` / `✚` cross | `reconciled_estimate` (`估算 (真值总和对齐)`) | `系统与工具底座` / `System & Tool Schemas` |
| `'thinking'` | `--c7` | Cool Ash (`浅雾灰`) | `acm-pat-dots` | `1 3` / `★` star | `reconciled_estimate` (`估算 (真值总和对齐)`) | `思考推理留存` / `Retained Thinking` |
| `'free'` | `--ed-control-border` | Free Hatch (`空闲斜纹`) | `acm-pat-free` | `-45°` hatch | `exact` (`精确`) | `剩余可用空间` / `Free Space` |

- **100% Wide + `360px` Compact Pattern Coverage & Unwashed Backing Contrast Gate (SC 1.4.11):** The floor for **all** marks is `>= 3.00:1`; the `>= 3.41:1` active-state bound applies **only** to series marks `--c1..--c9`, not every mark. All 12 foreground SVG `<pattern>` marks (`acm-pat-free` using `stroke="var(--ed-control-border)"`, `acm-pat-warn-hatch` & `acm-pat-danger-cross` using `stroke="var(--ed-surface)"` over `var(--ed-warn)` / `var(--ed-danger)`, and `acm-pat-*` using `var(--c1..--c9)` marks) use **unattenuated opaque vector paint (`stroke-opacity = 1` / `fill-opacity = 1`, omitting fractional `stroke-opacity`)**. **Zero Same-Hue Wash on Active Hover / Selected Backing Rule (`P2-Add-7`):** Because compositing an `18%` same-hue `<rect fill="var(--c7)" fill-opacity="0.18"/>` wash over `--ed-surface-active` would drop `--c7` dot contrast to `2.84:1`–`2.91:1`, whenever SVG `<pattern>` textures are active on a tile/row/cell, rest states use solid `var(--ed-surface)` / `var(--ed-surface-well)` (`>= 3.07:1`–`3.30:1` even with the `<pattern>`'s internal `<rect>` wash, and `>= 4.05:1` unwashed), **AND hover/active/selected states using `var(--ed-surface-active)` enforce `0%` same-hue wash (`pattern > rect[fill-opacity]` suppressed to `fill-opacity: 0` on `--ed-surface-active`, or tile ground pinned to `var(--ed-surface)` with a `2px solid var(--ed-ink)` focus/selection ring)** so `--c7` dots (`acm-pat-dots`) and all `--c1..--c9` marks achieve **`>= 3.41:1` (`3.4159:1` [`3.42:1` rounded] worst pair `#747D8C` `--c7` vs `#E6E9EF` `Light` `--ed-surface-active` — `3.53:1` Paper, `3.74:1` Ink, `3.4159:1` [`3.42:1`] Light, `3.87:1` Dark, `>= 3.72:1` `+CB` — strictly `>= 3.00:1` WCAG 2.1 SC 1.4.11 across rest, hover, and selected states!)** while keeping the 12 XML `<pattern>` definitions below 100% byte-identical (`acm-pat-free` `#7A766E` on Paper `#EAE7E0` = `3.66:1`, `#DDD8CE` = `3.184297:1`; `acm-pat-warn-hatch` & `acm-pat-danger-cross` `>= 4.39:1`; scoped to declared vector paint vs composited tile ground, not `1×` sub-pixel anti-aliased raster edge pixels). Patterns apply across wide Treemap, **`360px` `[data-compact-tile="1"]` 2-col Context cards**, Waffle cells, Requests bars, Quota alert bars, 9-category Tool Mix, and Heatmap cells. Shadow DOM SVGs inline `<defs>` per `<svg>`.

```xml
<svg id="acmPatternDefs" aria-hidden="true" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">
  <defs>
    <pattern id="acm-pat-solid" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="4" fill="var(--c1)"/>
    </pattern>
    <pattern id="acm-pat-sage" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="var(--c2)" fill-opacity="0.24"/>
      <line x1="0" y1="3" x2="6" y2="3" stroke="var(--c2)" stroke-width="1.1"/>
    </pattern>
    <pattern id="acm-pat-hatch45" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="var(--c3)" fill-opacity="0.20"/>
      <line x1="0" y1="0" x2="0" y2="6" stroke="var(--c3)" stroke-width="1.2"/>
    </pattern>
    <pattern id="acm-pat-bayer" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="4" fill="var(--c4)" fill-opacity="0.20"/>
      <rect x="0" y="0" width="1.4" height="1.4" fill="var(--c4)"/>
      <rect x="2" y="2" width="1.4" height="1.4" fill="var(--c4)"/>
    </pattern>
    <pattern id="acm-pat-cross" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="var(--c5)" fill-opacity="0.18"/>
      <path d="M0 0L6 6M6 0L0 6" stroke="var(--c5)" stroke-width="0.95"/>
    </pattern>
    <pattern id="acm-pat-wash" width="5" height="5" patternUnits="userSpaceOnUse">
      <rect width="5" height="5" fill="var(--c6)" fill-opacity="0.22"/>
      <line x1="2.5" y1="0" x2="2.5" y2="5" stroke="var(--c6)" stroke-width="1.0"/>
    </pattern>
    <pattern id="acm-pat-dots" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="var(--c7)" fill-opacity="0.18"/>
      <circle cx="3" cy="3" r="1.15" fill="var(--c7)"/>
    </pattern>
    <pattern id="acm-pat-free" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="var(--ed-control-border)" stroke-width="1.0"/>
    </pattern>
    <pattern id="acm-pat-warn-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="var(--ed-warn)"/>
      <line x1="0" y1="0" x2="0" y2="6" stroke="var(--ed-surface)" stroke-width="1.2"/>
    </pattern>
    <pattern id="acm-pat-danger-cross" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="var(--ed-danger)"/>
      <path d="M0 0L6 6M6 0L0 6" stroke="var(--ed-surface)" stroke-width="1.0"/>
    </pattern>
    <pattern id="acm-pat-diag-rev" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <rect width="6" height="6" fill="var(--c8)" fill-opacity="0.20"/>
      <line x1="0" y1="0" x2="0" y2="6" stroke="var(--c8)" stroke-width="1.15"/>
    </pattern>
    <pattern id="acm-pat-grid" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="var(--c9)" fill-opacity="0.18"/>
      <path d="M0 3H6M3 0V6" stroke="var(--c9)" stroke-width="0.95"/>
    </pattern>
  </defs>
</svg>
```

### 6.5 Bilingual & Dual-Register Copy Architecture (`src/i18n-core.ts`), Mandatory CTAs & `?` Cards

#### A. Valid TypeScript Declarations, `'both'`/`'auto'` Rules & Scoped `PlainCopyLint` (`src/i18n-core.ts:13, 161`)
```ts
export type InterpolationParams = Readonly<Record<string, string | number>>;
export type EffectiveLanguage = 'en' | 'zh' | 'both';

export interface DualLayerTipCopy {
    readonly titleZh: string;
    readonly titleEn: string;
    readonly plainSummaryZh: string;
    readonly plainSummaryEn: string;
    readonly whenToCareZh: string;
    readonly whenToCareEn: string;
    readonly techProvenanceZh: string;
    readonly techProvenanceEn: string;
}

export function tReg(key: GlossaryKey, params?: InterpolationParams, register?: CopyRegister, langOverride?: EffectiveLanguage): string;
export function tRegHtml(key: GlossaryKey, params?: InterpolationParams, register?: CopyRegister, langOverride?: EffectiveLanguage): string;
```
- **`'auto'` & `'both'` Resolution:** `'auto'` maps `/^zh/i` host locale → `'zh'`, else `'en'`. In `'both'` mode (`> 480px`), short labels/table headers render `EN` + `.bi-zh` (`src/i18n-core.ts:680`), whereas full prose sentences render single primary language (`/^zh/i` → `zh`, non-Chinese locales e.g. `fr`/`en` → `en`); at `<= 480px`, `resolvePerViewEffectiveLanguage()` folds `'both'` to single primary language.
- **Scoped `PlainCopyLint` Gate:** Speed unit is **`词元/秒`** in `zh-CN` `plain` (`tok/s` in `technical` & `en`). `PlainCopyLint` scans **rendered `plain`-register DOM text, `aria-label`s, `title`s, and HTML templates** (explicitly exempting `[data-tooltip-layer="technical"]` footers, filesystem `<code>` path blocks, and Markdown specification docs explaining the rule!), failing on: `字/秒`, `Fritsch-Carlson`, `Monotone-X`, `非加性`, `加性堆叠`, `OLS`, `quotaCurve`, `Implicit LRU`, `经验缓存`, `Mission Control`, `Payload Anatomy`, `Quartile Shading`, `Roll-up`, `Treemap`, `Waffle`, `华夫`, `TTFT`, `Decode`, `Swarm`, `Coordinator`, `Bento`, `ctxtext`, `Phase-0`, `ELOCKTIMEOUT`, `Opt-In DOM-Only`, `Zero-CDP`, `(CDP)`, `App ZIP`, `并发锁超时`, `Okabe-Ito`, `step_index`, `<th>Tokens</th>`, `1.overview`..`7.settings`.

#### B. Canonical Unified 56-Key Glossary Catalog

| Canonical Key | `zh-CN` `plain` (`通俗直白` — Default) | `zh-CN` `technical` (`开发者术语`) | `en` `plain` (Default) | `en` `technical` (Developer) |
| --- | --- | --- | --- | --- |
| `nav.overview` | `概览` *(窄: `概览`)* | `概览` *(窄: `概览`)* | `Overview` *(narrow: `Home`)* | `Overview` *(narrow: `Home`)* |
| `nav.requests` | `请求` *(窄: `请求`)* | `请求` *(窄: `请求`)* | `Requests` *(narrow: `Calls`)* | `Requests` *(narrow: `Calls`)* |
| `nav.sessions` | `会话` *(窄: `会话`)* | `会话` *(窄: `会话`)* | `Sessions` *(narrow: `Chats`)* | `Sessions` *(narrow: `Chats`)* |
| `nav.context` | `上下文` *(窄: `空间`)* | `上下文` *(窄: `空间`)* | `Context` *(narrow: `Ctx`)* | `Context` *(narrow: `Ctx`)* |
| `nav.usage` | `用量与费用` *(窄: `用量`)* | `用量与费用` *(窄: `用量`)* | `Usage & Cost` *(narrow: `Usage`)* | `Usage & Cost` *(narrow: `Usage`)* |
| `nav.quotas` | `配额` *(窄: `配额`)* | `配额` *(窄: `配额`)* | `Quotas` *(narrow: `Quota`)* | `Quotas` *(narrow: `Quota`)* |
| `nav.settings` | `设置` *(窄: `设置`)* | `设置` *(窄: `设置`)* | `Settings` *(narrow: `Prefs`)* | `Settings` *(narrow: `Prefs`)* |
| `nav.about` | `关于` | `关于 (About)` | `About` | `About` |
| `overview.title` | `当前对话实时状态` | `实时总控台 (Mission Control)` | `Live Conversation Status` | `Live Mission Control` |
| `lock.toggle` | `锁定主对话` | `锁定 Root 会话 (Lock-to-Main)` | `Lock to Main Chat` | `Lock Root Session` |
| `lock.workerBanner` | `正在查看并行助手：{name}` | `临时检视 Worker：{name} (inspectedMemberId)` | `Inspecting helper: {name}` | `Inspecting worker: {name}` |
| `lock.backToMain` | `← 返回主对话` | `← 返回 Coordinator 主会话` | `← Back to Main Chat` | `← Back to Coordinator` |
| `ctx.basis.compaction` | `自动精简线 {cap}` | `压缩阈值 {cap} (Compaction)` | `Auto-Compact {cap}` | `Compaction Cap {cap}` |
| `ctx.basis.native` | `最大容量 {cap}` | `原生窗口 {cap} (Native)` | `Max Capacity {cap}` | `Native Window {cap}` |
| `ctx.cta.inspect` | `查看空间明细 →` | `打开上下文构成 →` | `Inspect Space →` | `Open Context Anatomy →` |
| `ctx.cta.largest` | `定位最大占用项 →` | `检视最大 Partition 条目 →` | `Locate Largest Item →` | `Inspect Top Partition Item →` |
| `ctx.view.map` | `面积图` | `Squarified Treemap (share^0.35)` | `Area Map` | `Squarified Treemap (share^0.35)` |
| `ctx.view.grid` | `方格图` | `400 格华夫图 (50×8 Waffle)` | `Block Grid` | `400-Cell Waffle (50×8)` |
| `ctx.prov.exact` | `精确` | `精确 (RPC 真值)` | `Exact` | `Exact (Host RPC)` |
| `ctx.prov.reconciled` | `估算 (真值总和对齐)` | `~估算 (字节权重锚定总和)` | `Estimated (Reconciled to Exact Total)` | `~Est. (Byte-Weighted Reconciled)` |
| `ctx.headroom` | `预计还可对话 ~{n} 轮` | `预测余量 ~{n} turns` | `~{n} turns remaining` | `~{n} turns headroom` |
| `ctx.health.facets` | `缓存复用 · 起步轻重 · 增长节奏 · 运行稳定` | `Cache · Lean Start · Pace · Reliability` | `Cache Reuse · Light Start · Growth Pace · Stability` | `Cache · Lean Start · Pace · Reliability` |
| `ctx.tuning.title` | `省空间建议模拟` | `反事实压缩与工具裁剪模拟 (Tuned for you)` | `Space-Saving Simulator` | `Counterfactual Compaction & Pruning` |
| `ctx.inspector.badge` | `实时读取本地内容 · 不另存副本` | `仅内存按需流式预览 (ctxtext) · 零落盘` | `Read live from disk · never stored` | `In-memory ctxtext stream · zero retention` |
| `perf.speedUnit` | `{v} 词元/秒` | `{v} tok/s` | `{v} tok/s` | `{v} tok/s` |
| `perf.speedTtft` | `生成速度 {v} 词元/秒 · 首字响应 {ttft}` | `解码速率 {v} tok/s · TTFT {ttft}` | `Output Speed {v} tok/s · First Token {ttft}` | `Decode {v} tok/s · TTFT {ttft}` |
| `cache.gemini` | `上次输入复用 {p}% · 自动记忆 · 停顿 {age} 仍有效` | `实证隐式 LRU 复用 {p}% · 停顿 {age}` | `Last input reused {p}% · Auto-cached · active ({age})` | `Implicit LRU reuse {p}% · {age} idle` |
| `cache.claude5m` | `上次输入复用 {p}% · 临时记忆（约 5 分钟窗口）` | `临时缓存 {p}% (Ephemeral ~5m 预估)` | `Last input reused {p}% · Short-term (~5m est.)` | `Ephemeral ~5m reuse {p}%` |
| `cache.claude1h` | `上次输入复用 {p}% · 长时记忆（1 小时窗口）` | `1h 显式缓存 {p}% (Ephemeral 1h)` | `Last input reused {p}% · 1h cache window` | `Ephemeral 1h reuse {p}%` |
| `cache.unreported` | `该模型未提供缓存复用统计` | `未上报缓存遥测（聚合分母已剔除）` | `Cache reuse not reported by model` | `Unreported cache telemetry (excluded)` |
| `cache.netWriteCost` | `缓存写入净投入 +{p}%` | `Cache Write 预热净增 +{p}%` | `Net cache write +{p}%` | `Cache write surcharge +{p}%` |
| `req.payloadChip` | `每次发送内容占比` | `上行载荷构成 (Payload Anatomy)` | `What Each Request Sends` | `Upstream Payload Anatomy` |
| `req.chartModes` | `柱状图 / 折线图` | `堆叠/刻标柱图 / Monotone-X 折线` | `Bars / Lines` | `Stacked/Marker Bars / Monotone-X` |
| `req.metrics.7` | `用量 · 花费 · 请求数 · 速度 · 首字响应 · 空间增量 · 缓存复用%` | `Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %` | `Volume · Cost · Requests · Speed · First Token · Space Δ · Cache %` | `Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %` |
| `wf.stages.5` | `1.停顿与缓存 · 2.首字响应 · 3.思考推演(~估) · 4.正文生成(~估) · 5.工具执行间隔` | `1.Idle & Cache · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap` | `1.Idle & Cache · 2.First Token · 3.Thinking(~Est) · 4.Streaming(~Est) · 5.Tool Gap` | `1.Idle & Empirical · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap` |
| `team.header` | `并行协作子任务（主对话 + {n} 个并行助手）` | `活跃 Swarm 拓扑 (Coordinator + {n}× Workers)` | `Parallel Team (Main + {n} helpers)` | `Swarm Topology (Coordinator + {n}×)` |
| `team.scopeToggle` | `含并行助手合计 ↔ 仅当前对话` | `含子代理汇总 (Roll-up) ↔ 仅自身 (Self)` | `With Parallel Helpers ↔ This Chat Only` | `Swarm Roll-up ↔ Self Only` |
| `sess.views` | `会话列表树 ↔ 习惯洞察` | `会话树 (Session Tree) ↔ 行为洞察 (Activity Bento)` | `Conversation Tree ↔ Usage Patterns` | `Session Tree ↔ Activity Bento` |
| `sess.badges` | `含回退记录 · 已自动精简` | `Rewind 分支回退 · Checkpoint 压缩` | `Rewound · Auto-Compacted` | `Branch Rewind · Checkpoint Compaction` |
| `sess.toolCats.9` | `读文件 · 跑命令 · 改代码 · 搜内容 · 写文件 · 找路径 · 子任务 · 扩展工具 · 其他` | `Read · Bash/Cmd · Edit · Grep · Write · Glob · Subagent · MCP · Other` | `Read File · Run Cmd · Edit Code · Search · Write File · Find Path · Subtasks · MCP Tools · Other` | `Read · Exec · Edit · Grep · Write · Glob · Subagent · MCP · Other` |
| `usage.heatmap` | `过去一年活跃度（53 周）` | `53 周四分位用量热力图 (Quartile)` | `Past Year Activity (53 Weeks)` | `53-Week Quartile Heatmap` |
| `usage.costToggle` | `实际参考花费（含缓存优惠） ↔ 无缓存列表原价（省 {p}%）` | `含缓存 API 等效费用 ↔ 无缓存基准原价` | `Est. Cost (w/ Cache) ↔ Uncached List ({p}% saved)` | `With-Cache API Equiv. ↔ Uncached Base` |
| `quota.direction` | `剩余优先 ↔ 已用占比` | `Left 剩余优先 ↔ Used 已用占比` | `Remaining First ↔ Used %` | `Left ↔ Used` |
| `quota.pace.under` | `消耗比时间进度慢 {p}%（额度充裕）` | `Pace -{p}%（低于均匀线）` | `{p}% under even pace (comfortable)` | `Pace -{p}%` |
| `quota.pace.on` | `消耗与时间进度一致` | `Pace 0%（贴合均匀线）` | `Right on even pace` | `Pace 0%` |
| `quota.pace.over` | `消耗比时间进度快 {p}%（注意节奏）` | `Pace +{p}%（高于均匀线）` | `{p}% ahead of even pace (watch burn)` | `Pace +{p}%` |
| `quota.eta.safe` | `按当前静默节奏可撑至重置` | `Active/EWMA OLS：预计撑过重置` | `On current quiet pace, lasts until reset` | `Active/EWMA OLS: lasts past reset` |
| `quota.eta.deplete` | `按当前消耗节奏预计 {time} 用完` | `Active/EWMA OLS：预计 {time} 耗尽` | `At current burn pace, runs out {time}` | `Active/EWMA OLS: depletes {time}` |
| `quota.curve` | `配额消耗走势` | `配额燃尽曲线 (quotaCurve + OLS)` | `Quota Burn Trend` | `quotaCurve (Even-Burn + OLS)` |
| `ambient.names` | `窗口右上角浮条 · 输入框进度环 · IDE 底部状态栏 · 面板顶栏 · 终端状态行` | `TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline` | `Top Bar Pill · Composer Ring · IDE Status Bar · Panel HUD · Terminal Line` | `TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline` |
| `settings.themes` | `亮色 · 暗色 · 宣纸 · 松烟` | `Light · Dark · Paper · Ink` | `Light · Dark · Paper · Ink` | `Light · Dark · Paper · Ink` |
| `settings.a11y` | `色觉友好纹理` | `色觉友好纹理 (Okabe-Ito + SVG Pattern)` | `Colorblind-Safe Patterns` | `A11y Patterns (Okabe-Ito + SVG)` |
| `settings.register` | `通俗直白 ↔ 开发者术语` | `copyRegister: plain ↔ technical` | `Plain Language ↔ Developer Terms` | `copyRegister: plain ↔ technical` |
| `settings.launcher` | `Antigravity 悬浮增强启动器` | `零魔改持久化 CDP 启动器` | `Antigravity Overlay Enhancer Launcher` | `Zero-Patch Persistent CDP Launcher` |
| `settings.storage` | `本地数据占用与清理` | `Phase-0 存储分片健康与死桶清理` | `Local Storage & Cleanup` | `Phase-0 Sharded Storage & GC` |
| `privacy.maskedToken` | `[已打码]` | `[已脱敏 / Masked]` | `[Masked]` | `[Redacted / Masked]` |

#### C. Dynamic Data-Bound Takeaway CTAs & Hover-Safe `?` Explain Cards
- Every one of the 6 data tabs (`Overview`, `Requests`, `Sessions`, `Context`, `Usage & Cost`, `Quotas`) requires a non-optional `ctaLabel` + `ctaAction` dynamically bound to the **actual filtered maximum/anomaly record** (e.g. `Context` CTA opens the true largest item across all 7 partitions; priced `Usage` CTA targets the actual highest-spend model or exports CSV; `0`-match `Requests` filter disables drawer jump cleanly).
- `#acmRichTipPopover` (`>= 24×24px` triggers across 15+ distinct topics incl. `quotaValuationBasis`) keeps the card open while the pointer travels across the `8px` bridge onto `#acmRichTipPopover` (`140ms` close-intent timer cancelled on `popover.mouseenter`), sets `aria-expanded="true"` strictly on the single active trigger instance (`data-popover-key`), and localizes `techProvenanceZh`/`techProvenanceEn`.

---

## 7. Five Ambient Display Surfaces (4 GUI Synced + 1 Pure-Stdin CLI) & Cross-Platform Hardening

### 7.1 Enforced Whole-Envelope Encoded UTF-8 `< 1,843 B` `CdpOverlayPayload` (`src/app/cdp-injector.ts:2082, 2104`, `src/app/sidecar-types.ts:201` & `src/client/browser/cdp-overlay-types.ts`)
Measuring only a sub-object leaves base fields + `bridgeUrl` / 64-char `bridgeToken` (`src/app/cdp-injector.ts:2082-2084` AND the post-`missingRuntime` credential-rotation re-injection path at `src/app/cdp-injector.ts:2104-2107`!) unbounded. **`serializeBoundedOverlayEnvelope(finalTargetPayload, hardLimitExclusive = 1843)`** wraps **both** `enrichedPayload` (`L2082`) and `rotatedPayload` (`L2104`), measuring the **final serialized JSON sent to each CDP target (`Buffer.byteLength(JSON.stringify(finalTargetPayload), 'utf8') < 1,843`, i.e. `<= 1,842 B`, soft target `<= 1,800 B`)**:
1. Every string field is UTF-8 byte-capped up front: `resetText <= 24 B`, `wholeText <= 24 B`, `costText <= 16 B`, `modelShort <= 16 B`, `name <= 30 B` (`<= 20` display cols), `top3[].label <= 24 B`.
2. `CdpOverlayV2Extension` transmits **`handleGen: number`** alongside each worker's **collision-checked per-window/generation handle `memberHandle`** (`"w0".."wN"` assigned uniquely in the current active `WindowOverlayHandleTable[windowId].activeHandleGen`), invalidating superseded slots immediately whenever any handle assignment changes so a delayed click on an older generation is deterministically rejected with `409`!
3. If `Buffer.byteLength(JSON.stringify(finalTargetPayload), 'utf8') >= 1843` on either `L2082` or `L2104`, the serializer progressively sheds trailing `swarmWorkers` (incrementing `omittedWorkerCount`), `top3`, and `recentCallsSparkline`; if an extreme base payload + rotated `bridgeUrl`/64-char `bridgeToken` still reaches `>= 1,843 B`, it emits the standardized **discriminated-union `CdpOverlayCompactFallbackEnvelope`** (`compactFallback: true`, **separating authenticated `{ compactFallback: true, authMode: 'bridge', bridgeUrl: string, bridgeToken: string }` from inert no-bridge `{ compactFallback: true, authMode: 'inert' }` [preserving `tests/app-cdp-overlays.test.ts:3230`], rejecting any partial credential pair fail-closed on BOTH producer and decoder, and enforcing `Buffer.byteLength(JSON.stringify(compactEnv), 'utf8') <= 640` UTF-8 bytes [`~365 B` typical including 64-char `bridgeToken`] on BOTH `src/app/cdp-injector.ts:2082` and `src/app/cdp-injector.ts:2104`**):

```ts
export interface CdpOverlayCompactBaseFields {
    readonly compactFallback: true;             // Canonical compact-fallback discriminator (unified across ARCH & TEST_PLAN!)
    readonly effectiveTheme: EffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly privacyMasked: boolean;
    readonly contextPct: number | null;
    readonly contextSeverity: 'normal' | 'warning' | 'critical' | 'overflow' | 'unavailable';
    readonly quotaPrimaryPct: number | null;
    readonly quotaUsedPct: number | null;
    readonly quotaDir: 'remaining' | 'used';
    readonly activeWorkerCount: number;
}

/** Discriminated compact fallback union (<= 640 UTF-8 bytes on BOTH cdp-injector.ts:2082 & L2104):
 *  - authMode: 'bridge' REQUIRES both non-empty bridgeUrl AND non-empty 64-char bridgeToken;
 *  - authMode: 'inert' (no-bridge mode, tests/app-cdp-overlays.test.ts:3230) OMITS both bridgeUrl & bridgeToken;
 *  - Partial credential pairs (only bridgeUrl or only bridgeToken) are rejected fail-closed! */
export type CdpOverlayCompactFallbackEnvelope =
    | (CdpOverlayCompactBaseFields & {
        readonly authMode: 'bridge';
        readonly bridgeUrl: string;
        readonly bridgeToken: string;
    })
    | (CdpOverlayCompactBaseFields & {
        readonly authMode: 'inert';
        readonly bridgeUrl?: undefined;
        readonly bridgeToken?: undefined;
    });

export interface CdpOverlayV2Extension {
    readonly handleGen: number;                 // Monotonic per-window handle-table generation sent WITH memberHandle!
    readonly topBarDensity: 'detailed' | 'minimal';
    readonly topBarCostScope: 'today' | 'session';
    readonly effectiveTheme: EffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly copyRegister: CopyRegister;
    readonly contextWarnPct: number;
    readonly contextCriticalPct: number;
    readonly cacheState: {
        readonly providerModel: CacheProviderModel;
        readonly band: EmpiricalCacheBand;
        readonly lastHitPct: number | null;
        readonly idleSec: number | null;
        readonly remSec: number | null;
    };
    readonly contextMini: {
        readonly basis: 'compaction' | 'native';
        readonly headroomTurns: number | null;
        readonly longCtx200kRefPct: number | null;  // Labeled "200K 长上下文参考线" on flat-1M Gemini 4!
        readonly billingTierPct: number | null;     // Non-null ONLY on models with a real >200K tariff tier
        readonly compactionPct: number | null;
        readonly partsPct: readonly [number, number, number, number, number, number, number, number];
        readonly top3: readonly { readonly label: string; readonly slot: 1 | 2 | 3 | 4 | 5 | 6 | 7; readonly tokK: number }[];
    } | null;
    readonly quotaPace: {
        readonly dir: 'remaining' | 'used';
        readonly primaryPct: number;
        readonly usedPct: number;
        readonly elapsedPct: number;
        readonly paceDeltaPct: number;
        readonly win: '5h' | '7d';
        readonly resetText: string;                 // UTF-8 byte-capped <= 24 B
        readonly wholeText?: string;                // UTF-8 byte-capped <= 24 B
    } | null;
    readonly recentCallsSparkline: readonly [number | null, number | null, number | null, 0 | 1][];
    readonly swarmWorkers: readonly {
        readonly memberHandle: string;              // Paired with parent extension.handleGen ("w0".."wN")
        readonly name: string;                      // <= 20 display cols & <= 30 UTF-8 B, pre-redacted when privacyMasked
        readonly modelShort: string;                // <= 16 UTF-8 B
        readonly state: 'working' | 'waiting' | 'stopped' | 'killed' | 'error';
        readonly ctxPct: number | null;
        readonly costText?: string;                 // <= 16 UTF-8 B
    }[];
    readonly omittedWorkerCount: number;
}
```

### 7.2 Surface A1 — App Top-Right Floating Pill & Verified Target-to-Panel Worker Navigation (`#acm-cdp-topbar-host`, `src/client/browser/cdp-overlay-main.ts`)
- Mounts into `#acm-cdp-topbar-host` (`CDP_TOPBAR_HOST_ID`, `src/app/cdp-overlay-assets.ts:23`) using 100% Trusted-Types-safe `createElement` / `createElementNS` / `textContent` (`0` `innerHTML`, `1` `isInsideUnfocusedPane`, `<defs><pattern>` cloned per Shadow DOM `<svg>`).
- **4-Pill Cluster & 5-Tab Popover (`'quota' | 'context' | 'speed' | 'cost' | 'team'`):** Quota, Context (`200K Long-Ctx Ref` + `512K Compaction` ticks), Speed (10-call TTFT/Speed curves + last-call 5-stage mini waterfall), Cost (`Today ↔ Session` scoped strictly to `subjectCascadeId`), and Team.
- **Verified Target-to-Panel Association & Active-`handleGen` `(handleGen, memberHandle)` Worker Deep-Link (`src/app/cdp-injector.ts:1014`, `src/app/sidecar-runtime.ts:3082, 5768`, `src/client/browser/webview-main.ts:4125`):** Each mounted Sidecar panel registers its `windowId` + DOM correlation beacon (`registerPanelWindowBinding`), pairing the authenticated CDP target (`cdpTargetId`) 1:1 with `targetWindowId`. Clicking a worker posts `POST /api/overlay/action` `{ command: 'openPanel', source: 'topbar', targetTab: 'context', memberHandle: worker.memberHandle, handleGen: ext.handleGen }`. Sidecar verifies the non-expired `cdpTargetId -> targetWindowId` association (rejecting ambiguous/unpaired or expired bindings with `409`), verifies **`req.handleGen === WindowOverlayHandleTable[targetWindowId].activeHandleGen`** (strictly requiring the **currently active** handle generation and rejecting any superseded/retained old generation with **`409 StaleMemberHandle`** — never resolving against a retained historical generation after `w0` has been reassigned!), verifies `rootCascadeId` lineage, updates `WindowSelectionState[targetWindowId].inspectedMemberId`, and delivers `{ seq, targetWindowId, tab: 'context', inspectMemberId }` exclusively to `targetWindowId`!

### 7.3 Surface A2 — Multi-Segment Composer Dual-Layer Ring (`#acm-cdp-composer-host`, `src/client/browser/cdp-overlay-main.ts`)
- Mounts into `#acm-cdp-composer-host` (`CDP_COMPOSER_HOST_ID`, `src/app/cdp-overlay-assets.ts:22`) with **4 selectable CSS box presets unified across all docs: `compact: 26×26px` · `normal: 28×28px` (default) · `large: 30×30px` · `xlarge: 32×32px`** (all sharing internal SVG coordinate `viewBox="0 0 32 32"`).
- `viewBox="0 0 32 32"`, `overflow: visible`, zero `crispEdges`: outer Quota arc (`r = 14.0`, `stroke-width = 1.3`, Graphite `< 65%` used + 2-tone radial `.q-elapsed` tick); inner **7-segment mineral-colored Context ring** (`r = 10.8`, `stroke-width = 2.2`, proportional stroke-dasharray arcs per occupied partition); center CSS-pixel `<span>` (`9px` compact / `9.5px` normal / `10px` large / `10.5px` xlarge — **strictly `>= 9 CSS px` at `1×` and `2×` DPI**). Opens upward `356px` card on **pointer hover, keyboard focus, and click-pin** (`mousedown` `preventDefault()` keeps composer `<textarea>` focus; includes high-pressure `>= 85%` 1-click Handoff copy & `max-height: 148px` scrollable worker list).

### 7.4 Surface A3 — Antigravity IDE Bottom-Right Status Bar & Budget-Verified SVG Hover (`src/statusbar.ts` + `src/tooltip-budget.ts`)
1. **Trusted `showDetails` Links:** Emits `command:antigravity-context-monitor.showDetails?${encodeURIComponent(JSON.stringify([destination]))}` (`package.json:52`, `src/extension.ts:99, 1284, 4830`, `src/statusbar.ts:152, 1279`).
2. **Three Separate Hard Hover Ceilings (`rawB64 <= 2,400`, `URI <= 3,200`, `SVG MD <= 5,200` vs `Compact MD <= 3,500`) (`src/core/statusbar-svg.ts [NEW v2.1]`, `src/tooltip-budget.ts:875`):**
   - Enforces **three distinct hard character gates** unified across `README`, `PRD`, `ARCH`, `TEST_PLAN`, `F`, and `W`:
     1. **Combined Raw Base64 SVG Payload (`rawB64_1.length + rawB64_2.length`):** **Hard ceiling `<= 2,400` chars** across all 8 theme/CB states (measured `<= 2,272` chars even on 7-partition textured native-basis fixtures!);
     2. **Combined Complete Data URIs (`uri1.length + uri2.length`, incl. `data:image/svg+xml;base64,` prefixes):** **Hard ceiling `<= 3,200` chars** (`<= 2,324` measured);
     3. **Final Serialized `MarkdownString.value.length` (`src/tooltip-budget.ts:875, 1106`):** **Hard ceiling `<= 5,200` chars in SVG mode** (`TOOLTIP_MAX_CHARS_SVG = 5200`), and **hard ceiling `<= 3,500` chars in compact text-only fallback mode** (`TOOLTIP_MAX_CHARS = 3500`)!
   - Subscribes to `vscode.window.onDidChangeActiveColorTheme(() => statusBar.refreshFromConfig())`.
3. **End-to-End Atomic Protection Through Both Truncation Stages (`src/tooltip-budget.ts:1095, 1106`):**
   - Reserve the pinned 7-tab + Refresh `command:` footer line **before** budgeting body sections; skip `truncateByDisplayWidth` (`L1095`) on atomic `data:image/` and `command:` lines; **AND** if `rawB64 > 2_400`, `uriTotal > 3_200`, OR final post-assembly `MarkdownString.value.length > 5_200` before `src/tooltip-budget.ts:1106`, atomically substitute SVG sections with `compactLines` Unicode `▰▱` gauges (`<= 3,500` chars) so neither `L1095` nor `L1106` **ever** slices a Base64 URI or `command:` link!

### 7.5 Surface A4 — Zero-CDP `#nativeHudHost` (`src/webview-document.ts:945, 1653`)
- Reconciled via `patchNativeHudInPlace()` across `webview-main.ts:4383` and `src/app/host-bridge.ts:859` (purging hidden microdrawer text immediately on `privacyMasked` toggle!), rendering 6 live `<button>` chips (`Context`, `Speed+TTFT`, `Cache`, `Cost`, `Quota+.q-elapsed`, `Team`).

### 7.6 Surface A5 — Pure-Stdin `agy-statusline.mjs` Isolation, Privacy Flag & Full Emoji/CJK Width (`src/cli/agy-statusline-entry.ts`)
1. **Pure-Stdin Isolation & Explicit CLI Privacy Policy:** Reads stdin JSON + argv only (`64 KB` / `1,500 ms`, `NO_COLOR` honored at `L285`; zero `DurableState` reads!). Precedence: `explicit CLI flag > validated stdin preference > local CLI default`. Titles are omitted unless `--show-title` is passed; passing `--privacy-mask` (or `stdin.privacy_masked === true`) masks workspace basenames and titles to `[Masked]` / `[已打码]`.
2. **Complete Two-Stage Grapheme Terminal Column Width (`src/cli/agy-statusline-entry.ts:270, 1001` & `src/tooltip-budget.ts:243, 285`):**
   - Applied at **both** `sanitizeTerminalText` (`L270`) and final `--max-width` clamp (`L1001`): strip ANSI CSI SGR codes before measuring (re-emitting `\x1b[0m` if cut inside an active SGR span), segment via `Intl.Segmenter(undefined, { granularity: 'grapheme' })`, and count **`2` columns** for: (a) UAX #11 East Asian `W`/`F` code points, (b) `\p{Extended_Pictographic}` & `\p{Emoji_Presentation}` clusters, (c) Regional-Indicator flag pairs (`\p{Regional_Indicator}{2}`, e.g. `🇦🇺`), (d) Keycap sequences (`[0-9#*]\uFE0F?\u20E3`, e.g. `1️⃣`), and (e) VS16 emoji-presentation sequences (`\uFE0F`, e.g. `⚠️`), while ZWJ (`\u200D`) and combining marks (`\p{Mark}`) add `0` extra columns.

### 7.7 Windows, Linux & macOS Cross-Platform Hardening (`src/app/cdp-discovery.ts`, `src/core/cdp-launcher-core.ts`, `src/cli/install-app-plugin-entry.ts`)
1. **Windows:** Shell Folders + localized OneDrive Desktop (`Desktop`, `桌面`, `Bureau`, `Escritorio`, `デスクトップ`); `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` on PowerShell probes; `fs.realpathSync.native()` 8.3 normalization; transactional `.lnk` staging + ACM ownership verification before legacy `.cmd` cleanup; non-killing system-tray argless `Antigravity.exe` conflict warning.
2. **Linux (Exact Case-Sensitive Flatpak ID `com.google.Antigravity`):** Extend `src/app/cdp-discovery.ts:59-105`, `src/core/cdp-launcher-core.ts:32, 284`, and `src/cli-usage-scanner.ts` to probe XDG (`~/.config/Antigravity`), case-sensitive Flatpak (**`~/.var/app/com.google.Antigravity/config/Antigravity`**), and Linux Snap (`~/snap/antigravity/current/.config/Antigravity/DevToolsActivePort`, `~/snap/antigravity/common/...`, and Snap `~/.gemini` roots); use durable `process.env.APPIMAGE` (never `/tmp/.mount_*`); document `StartupWMClass=Antigravity` / Wayland `app_id` & manual unpin hint; include `"Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "WenQuanYi Micro Hei", "WenQuanYi Zen Hei", "Droid Sans Fallback"`.

---

## 8. Verified Baseline & Planned Post-Brotli Byte Budget + Fail-Closed CI Gate Sequence

### 8.1 Same-PR Parity Cutover of `src/activity-panel.ts` & Post-Brotli Byte Budget (`Planned Gate / 待执行门禁`)

- **Measured Local `v1.18.4` Release Artifact Baseline vs Enforced Hard Ceilings (`scripts/package-app-plugin.mjs:76-91`, `scripts/test-dist.mjs:79`):**
  - **IDE VSIX Compressed:** Measured local release artifact (`dist/`, git-ignored) = **`623,628 B` (`609.0 KiB`)** | Hard Ceiling `<= 696,320 B` (`680.0 KiB`), soft target `<= 665,600 B` (`650.0 KiB`)
  - **IDE VSIX Uncompressed (Raw Entries Sum):** Measured local release artifact = **`1,699,331 B`** | Hard Ceiling `<= 1,887,436 B` (`1.80 MiB`)
  - **App Sidecar ZIP Compressed:** Measured local release artifact (`dist/`, git-ignored) = **`633,875 B` (`619.0 KiB`)** | Hard Ceiling `<= 713,031 B` (`0.68 MiB` = `696.3 KiB`), soft target `<= 675,840 B` (`660.0 KiB`)
- **Zero-Broken-PR Cutover Rule for `src/activity-panel.ts` (Preserving Live `L784` & `L4823` Call Sites Through Phase 2!):**
  - Because `buildTimeline` (`src/activity-panel.ts:4823`) calls `buildContextIntelViewer` and the still-live GM tab (`src/activity-panel.ts:784`) calls `buildContextGrowth`, **NEVER delete `buildContextIntelViewer` or `buildContextGrowth` in Phase 2 while `activity-panel.ts` is still live!**
  - **Phase 2 (PR #4):** Extract `buildAccountStatusPanel` (`L5906`), `hasAccountReadyPool` (`L5891`), `AccountSnapshot`, `ResetPool`, and `.acct-*` CSS (`src/webview-document.ts:1467, 1566`) into `src/webview-account-popover.ts [NEW v2.1]` (re-exporting from `activity-panel.ts` for zero caller breakage), land `src/webview-context-tab.ts [NEW v2.1]` for the new Tab 4 (`Context`), and **keep `buildContextIntelViewer`, `buildContextGrowth`, `buildRecentCallsLedger`, and `buildTimeline` intact in `src/activity-panel.ts`** until PR #5 (Phase-2 intermediate raw VSIX `~1,772 KB` stays `115 KB` below the `1,887,436 B` ceiling!).
  - **Phase 3 (PR #5):** Land `src/webview-requests-tab.ts [NEW v2.1]` + `src/client/browser/requests-virtualizer.ts [NEW v2.1]` and **atomically retire all remaining `src/activity-panel.ts` builders (`buildRecentCallsLedger`, `buildTimeline`, `buildContextGrowth`, `buildContextIntelViewer`, `buildTodayLedgerPanel`) in that single PR**!
  - **`scripts/build-bundles.mjs` Updates:** Add `'pattern'` to `BLOCK_HTML_TAGS` (`L56-64`), update `CSS_POOL_SOURCE_FILES` (`L605-616`) with `src/webview-account-popover.ts [NEW v2.1]`, `src/webview-context-tab.ts [NEW v2.1]`, `src/webview-requests-tab.ts [NEW v2.1]`, `src/webview-chat-history-tab.ts`, `src/webview-models-tab.ts`, `src/webview-profile-tab.ts`, `src/webview-settings-tab.ts`, and `src/core/svg-print-patterns.ts [NEW v2.1]`, and server-inject `#acmTipCatalog` once inside `packStaticText` Brotli-11 (`L1476`).

| Ledger Line | Affected Modules | Post-Pack Raw Delta (IDE / App) | ZIP Archive Delta (VSIX / App ZIP) | Provenance & Basis |
| --- | --- | ---: | ---: | --- |
| **Measured `v1.18.4` Baseline** | Local release artifacts `dist/antigravity-context-monitor-1.18.4.vsix` & `-app-1.18.4.zip` | `1,699,331 B` / `1,726,456 B` | **`623,628 B` (`609.0 KiB`) / `633,875 B` (`619.0 KiB`)** | **Measured local release artifacts** (`72,692 B` VSIX / `79,156 B` App ZIP headroom) |
| **Savings A (PR #5 Atomic Swap)** | Extract `webview-account-popover.ts [NEW v2.1]` (PR #4); atomically retire `activity-panel.ts` in PR #5 alongside `webview-requests-tab.ts [NEW v2.1]` | `-46 KB` / `-48 KB` | **`-28 KB` / `-29 KB`** | *Planned estimate* (`59.3 KB` TS + `~45 KB` CSS post-Brotli, retired atomically in PR #5) |
| **Savings B (PR #4)** | Shared Brotli-11 CSS/i18n pool + server-injected `#acmTipCatalog` | `-14 KB` / `-14 KB` | **`-8 KB` / `-8 KB`** | *Planned estimate* (eliminates server+client literal duplication) |
| **Add 1 (Phase 0–1)** | `sharded-json-store`, `sqlite-readonly`, `topology-fusion`, `transcript-scanner`, `static-context-sizer`, `context-anatomy`, `context-tuning`, `empirical-cache`, `ctxtext-inspector` *(all `[NEW v2.1]`)* | `+34 KB` / `+36 KB` | **`+13 KB` / `+14 KB`** | *Planned estimate* (pure Node built-ins, 0 npm deps) |
| **Add 2 (Phase 2–4)** | `tab-routes`, `drawer-shell`, `webview-context-tab`, `context-treemap`, `webview-requests-tab`, `requests-virtualizer`, `quota-curve` *(all `[NEW v2.1]`)* + upgraded `sessions`/`usage`/`quotas`/`settings` | `+42 KB` / `+44 KB` | **`+16 KB` / `+17 KB`** | *Planned estimate* (JSON data islands + shared SVG/DOM controllers) |
| **Add 3 (Phase 2 & 5)** | 8-state CSS tokens, `svg-print-patterns [NEW v2.1]`, 56-key 4-way glossary + `DualLayerTipCopy`, `statusbar-svg [NEW v2.1]`, 5 ambient upgrades | `+22 KB` / `+24 KB` | **`+8 KB` / `+9 KB`** | *Planned estimate* (post-Brotli measurement) |
| **Projected `v2.1` Target** | **Planned Final Packaged Artifacts (`Planned Gate`)** | **`~1,737 KB` (`<= 1,843 KiB`) / `~1,768 KB`** | **`~610.0 KiB` (`~625 KB`) VSIX / `~622.0 KiB` (`~637 KB`) App ZIP** | **`Planned Gate`: enforced by `--require-all` & `test:dist` (`<= 696,320 B` / `<= 713,031 B`)** |

### 8.2 Phase-Aware 3-Runner Post-Run Assertion Manifest Gate, Isolated Missing-SQLite Child & Unified Packaging Sequence *(Build/Artifact Mutating Command — Not Read-Only)*
*(Runtime & gate discipline unified 100% across `README.md`, `ARCHITECTURE_DEV_SPEC.md`, and `TEST_TOS_CROSSPLATFORM_PLAN.md`:
1. `npm run typecheck` (`@types/node@^20`), `npm run typecheck:client`, and **`npm run build:bundles`** execute **first** in a single canonical build order before test runners and packaging; pure-JS CLI entrypoints (`agy-statusline.mjs`, `install-app-plugin.mjs`) are verified on real Node 20 runtime compatibility while full native-SQLite dist execution runs on Node `>= 22.23.4` (`package.json:35`);
2. Missing-`node:sqlite` Tier-3 fallback is verified in a **fresh child Node process** that registers a `Module._load` blocker **before** any module loads `node:sqlite` (unlike `scripts/test-dist.mjs:618` where `DatabaseSync` was already cached);
3. `verify-v2-gate-manifest.mjs [NEW v2.1]` requires both `--scope lane|matrix` and `--phase 0..5|all`. The local command below is **lane only**, including when phase is `all`: verify three fresh unit/integration/browser reports for the actual host OS, recording native `process.platform`, runner identity, phase, run ID and recomputed digest of source/lockfile/test and build inputs (not just Git HEAD). `tests/setup-matcher-counter.mjs` + `scripts/vitest-assertion-reporter.mjs` count completed matchers in each worker, not `expect.getState().assertionCalls`; `run-browser-e2e-gate.mjs` emits actual browser assertions. Reject bare `expect`, unconditional `.skip`/`.todo`, failures and zero executed matchers on designated lanes; require effective negative-control self-tests. OS/capability conditions are allowed only for declared lane assignments. A lane pass can precede local preview packaging and separately authorized local install; it cannot sign a release. For distribution, a trusted coordinator mints one UUID, supplies the **same** source-input digest and phase to native `darwin`, `win32`, `linux` runners, and collects their independently attributable evidence under `<reports-dir>/<os>/`. Run `node scripts/verify-v2-gate-manifest.mjs --scope matrix --phase all --run-id "$RUN_ID" --reports-dir "$MATRIX_DIR"` before release acceptance. Verify all **nine** fresh reports (three per OS), real runner provenance rather than caller-supplied OS labels, the digest from each runner against coordinator inputs, and positive assertions for each gate on every required lane. Missing/duplicated lanes, relabeled copies, unequal digests, reused run IDs, or an unmet platform/capability gate block release; a checksum is integrity evidence only.)*

```bash
PKG_VER="$(node -p "require('./package.json').version")" \
  && RUN_ID="$(node -e "process.stdout.write(require('crypto').randomUUID())")" \
  && REPORT_DIR="$(mktemp -d "${TMPDIR:-/tmp}/acm-gate-reports.XXXXXX")" \
  && npm run typecheck && npm run typecheck:client \
  && npm run build:bundles \
  && ACM_GATE_RUN_ID="$RUN_ID" npx vitest run --reporter=default --reporter=json --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORT_DIR/vitest-unit.json" \
  && ACM_GATE_RUN_ID="$RUN_ID" npx vitest run --config vitest.integration.config.mts --reporter=default --reporter=json --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORT_DIR/vitest-integration.json" \
  && ACM_GATE_RUN_ID="$RUN_ID" node scripts/run-browser-e2e-gate.mjs --run-id "$RUN_ID" --output "$REPORT_DIR/browser-e2e.json" \
  && node scripts/verify-v2-gate-manifest.mjs --scope lane --phase "${ACM_PHASE:-all}" --run-id "$RUN_ID" --reports-dir "$REPORT_DIR" \
  && node scripts/package-app-plugin.mjs --package-vsix \
       --baseImagesUrl "https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/v${PKG_VER}" \
       --baseContentUrl "https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/blob/v${PKG_VER}" \
  && node scripts/package-app-plugin.mjs --require-all \
  && npm run test:dist
```

---

## 9. Phased Execution Plan (Phases 0–5, Atomic PR Roadmap & Canonical 5 Planned Test Suites)

Every new module below is explicitly marked **`[NEW v2.1]`**, and every phase exit gate maps directly to the **5 Canonical Planned v2 Test Suites** defined in `TEST_TOS_CROSSPLATFORM_PLAN.md §0`:
1. `tests/tos-compliance-guards.test.ts` *(Planned Gate / 待执行门禁 — Phase 0)*
2. `tests/durable-state-v2-dedup.test.ts` *(Planned Gate / 待执行门禁 — Phase 0)*
3. `tests/transcript-fusion-and-rewind.test.ts` *(Planned Gate / 待执行门禁 — Phase 1)*
4. `tests/context-treemap-and-waffle.test.ts` *(Planned Gate / 待执行门禁 — Phase 2)*
5. `tests/theme-contrast-and-motion.test.ts` *(Planned Gate / 待执行门禁 — Phase 2)*

### Phase 0 — Generation-Addressed Sharded Storage, Legacy-Safe Locks, Memento Reconciliation & Safety Guards *(PR #1–#2)*
- **Scope:**
  - `src/core/v2-schemas.ts [NEW v2.1]`, `src/core/sharded-json-store.ts [NEW v2.1]`, `tests/setup-matcher-counter.mjs [NEW v2.1]`, `scripts/vitest-assertion-reporter.mjs [NEW v2.1]`, `scripts/run-browser-e2e-gate.mjs [NEW v2.1]`, `scripts/verify-v2-gate-manifest.mjs [NEW v2.1]`, and `src/monitor-store.ts`: `version: 1` envelope, physically separated `global.v2StorageMeta.v2Workspaces`, immutable `.g<gen>.json` shards, §2.1 canonical pre-scrub HMAC + real-v1 restore/replay or abort with original source and data untouched; complete activity/GM counters and startup/ledger state. Preserve provisional-to-settled call promotion, lossless UTF-16LE shard names, cross-platform previous-root pinning, initial-migration-only legacy fallback, two-checkpoint/60s post-publication retention, atomic retries, digest-verified sanitized v1 rollback, disk breaker, tagged per-setting three-way merge and window-generation fences (§2.1).
  - Pre-scrub `stepFingerprint` computation + zero-text serializer scrubbing (`src/activity/helpers.ts:154-168` & `src/activity/tracker.ts` [computing `stepFingerprint` before stripping `userInput`/`detail`/`aiResponse`, retaining `stepFingerprint` + separate `gmCacheReadTokens`, `gmCacheCreationTokens`, `gmCredits` at `L660, 1065, 1563`], `src/gm/tracker.ts` `checkpointSummaries`/`systemContextItems`, `src/tracker.ts` `gitOriginUrl`, unified `computeSnapshotRepresentationKey` [`verifiedPrincipalId` + `sessionId` + `boundWindowId` + `effectiveRepresentation`] pre-render `sidecar-runtime.ts:5656` cache + HTTP `304` & SDK `200 { unchanged: true }` separation).
  - v1-compatible colon-delimited lock header + strict `(rank, canonicalKey)` Total Lock Order + pre-populated `.lock.init` `link()` publish on POSIX & NTFS + `60s` empty-lock & live-paused-owner deferral (`ELOCKDEFERRED`) + Windows NTFS jittered backoff (`src/durable-state.ts`, `src/global-rules.ts`, `src/cli/install-app-plugin-entry.ts`).
  - `reconcileMementoBeforeSweep()` imports only registered properties and keeps live hosts in `'deferred_coexistence'`. Apply §2.2's exact-row property-preserving SQLite `UPDATE` and cross-database `<= 65,536 B` gate **only** in offline zero-host maintenance with both lock classes and no installed `< 2.0.0` extension; complete the receipt only after durable imports and verified commits. No whole-row removal or pruning of settings/unknown properties.
  - `src/core/sqlite-readonly.ts [NEW v2.1]` + `src/types/node-sqlite.d.ts [NEW v2.1]` + `src/core/topology-fusion.ts [NEW v2.1]`: apply §3.5. Tier 1 strictly requires Node `>= 22.5`, existing DB/WAL/SHM, non-writable DB/SHM/parent and non-`EROFS` FS. Tier 2 is restricted to a sealed standalone artifact. Tier 3 requires an independently verified single-generation snapshot or backup; otherwise supply **no SQLite rows** and fall back to labeled RPC/JSON. Clean private copies outside `telemetry-v2/**`; keep fixed metadata-only projections, both UNC spellings, exact member kill/ancestry semantics, and proven-prefix fork accounting.
  - Pre-I/O fenced `shared-rpc-lease.json` (`sharedBackendFingerprint`), `X-Monitor-Client-Active` `30s` Sidecar UI lease, minimized IDE trajectory backoff, typed RPC circuit breakers, `runtime-instance.json` socket-verified `'wedged'` vs `'unknown'` probe, manual-enable fail-closed `config.json` & `SHA256SUMS.txt` installer guards, `HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY` TLS preservation, `extension.ts` diff/ISO log fixes, and full emoji/CJK 2-col terminal width at both CLI stages.
- **Planned Exit Gate (`Planned Gate / 待执行门禁`):** `tests/tos-compliance-guards.test.ts` + `tests/durable-state-v2-dedup.test.ts` + `tests/install-app-plugin.test.ts`.

### Phase 1 — Resumable Streaming Fusion, Hardened Empirical Cache & Verified-Principal `ctxtext` *(PR #3)*
- **Scope:**
  - `src/core/transcript-scanner.ts [NEW v2.1]` (`StringDecoder`, BOM/CRLF, non-advancing partial-EOF cursor, append-safe `{ dev, ino, headHash16 }` identity + full decoder/lexer resume state under unified `16 MiB` tick budget, `<= 64` depth & `256` tool cap, `USER_INPUT.media` count/MIME, ambiguity-abstaining `demultiplexConversationStream`, `O(n)` `forkStepIndex`-protected & `intentOnly`/`isCompactionCompleted`/`completed`-normalized index-aware `CHECKPOINT` `partitionTranscriptBranches`).
  - `src/core/static-context-sizer.ts [NEW v2.1]`, `src/core/context-anatomy.ts [NEW v2.1]`, `src/core/context-tuning.ts [NEW v2.1]` (`{ asciiBytes, nonAsciiUtf8Bytes }`, independent `usedTokensProvenance` [`'exact' | 'step_estimated' | 'reconciled_estimate' | 'unavailable'`], `limitTokensProvenance`, unified `effectiveBaselineStatus` [`'measured_turn1' | 'static_fallback_estimated' | 'unavailable'`] & usage-independent `rawTurn1Measured`, checkpoint & no-checkpoint `B_fixed_eff`, overflow-safe, negative/no-evidence-`null`-returning & uniform `'system'`-residual-reconciled `allocateWaffle400()`, `[0.45..0.92] × compactionLimit` `230K–471K` + `Off/32K/16K/8K/4K` simulator).
  - `src/core/empirical-cache.ts [NEW v2.1]` (`1e12`-capped `safeTok`, unified cache-eligibility truth table [positive `cacheRead > 0 || totalWrite > 0` checked BEFORE `cacheTelemetryAvailable === true`, `0/0` with `false|null|undefined` -> `'unreported'`], `thinking > 0` independent spend guard preserving residual `cacheCreation` as `'unknown_assumed_5m'` when `cacheCreation5m === 0`, contiguous `modelFamilyEpochId`, 4-band Gemini `<1h / 1–2h / 2–6h / >=6h` warmth, Claude `1h` `2,700s`).
  - `src/core/ctxtext-inspector.ts [NEW v2.1]` (orthogonal `(principalScope, verifiedPrincipalId, sessionId, boundWindowId, accountHash, dev, ino, mtimeMs, size)` `inspectRef`, host-owned IDE IPC + per-window single-use host-minted launch `nonceId -> POST /api/session/exchange -> boundWindowId` HTTP session [`403` without unburned host nonce] + per-panel SDK capability, 6-field `SanitizedMcpServerSummary`, stateful pre-slice secret scrubber incl. standalone `"key"`/`"token"`/`"dsn"`/`ENV=`/YAML & post-redaction pagination).
- **Planned Exit Gate (`Planned Gate / 待执行门禁`):** `tests/transcript-fusion-and-rewind.test.ts` + `tests/tos-compliance-guards.test.ts` (`TOS-06b`).

### Phase 2 — Keyed Shell, `webview-account-popover.ts` Extraction, 8-State Tokens, Glossary & `Context` Tab *(PR #4)*
- **Scope:**
  - Extract `src/webview-account-popover.ts [NEW v2.1]` (`buildAccountStatusPanel`, `hasAccountReadyPool`, `.acct-*`), land `src/webview-context-tab.ts [NEW v2.1]` + `src/client/browser/context-treemap.ts [NEW v2.1]`, and **keep `buildContextIntelViewer` + `buildContextGrowth` + `buildRecentCallsLedger` + `buildTimeline` alive in `src/activity-panel.ts` (`L784, 4823`) until PR #5's atomic swap**; update `BLOCK_HTML_TAGS` (`'pattern'`) & `CSS_POOL_SOURCE_FILES` in `scripts/build-bundles.mjs`; append v2.1 section to root `DESIGN.md`.
  - `src/core/tab-routes.ts [NEW v2.1]` (explicit normalized anchor inputs `slot-activity` → `req-ledger-heading`, `slot-pricing`, `slot-profile`, `model-quota-heading`, `profileBillingDayInput`, `storage-health-card` / `storageHealthCard`, `quotaNotifyInput` [`src/webview-settings-tab.ts:1006`] + `#`/`#tab-` normalization, conditional `#swarm-inspection-banner` → global masthead `#lockRootBtn` [`tab: 'overview'`] fallback, and `0`-session empty-state `#ovRestoreSessionsBtn`/tab-root focus fallback), `src/client/browser/drawer-shell.ts [NEW v2.1]` (`lastDrawerTriggerSelector` `Esc` restore, `{ cascadeId, branchId, turnIndex }` deep links, complete mask-transition drawer/HUD/picker/CSV purge), restored D9 3-Field Swarm Root Lock, hover-bridge `#acmRichTipPopover`.
  - `src/core/svg-print-patterns.ts [NEW v2.1]` (12 `acm-pat-*` defs on wide & `360px` compact tiles), `src/webview-editorial-styles.ts` (preflight `border-width: 0`, atomic opposite-polarity swap vs same-polarity `260ms linear` fade, HC top priority, selected-row `.hanko-alert` `--ed-surface` backing, `1:1` CSS-px chart `viewBox` `>= 9px` SVG axis / `>= 11px` DOM text & `0.15` single wash, Linux CJK font stack), `src/i18n-core.ts` (56-key glossary, `词元/秒`, scoped `PlainCopyLint`), refreshed `src/webview-overview-tab.ts`.
- **Planned Exit Gate (`Planned Gate / 待执行门禁`):** `tests/context-treemap-and-waffle.test.ts` + `tests/theme-contrast-and-motion.test.ts` (live-DOM component contrast + `PlainCopyLint` + `360×800` layout + raw VSIX `<= 1,887,436 B` + Phase-2 intermediate GM/timeline regression check).

### Phase 3 — `Requests` Virtualized Filtered Ledger & Waterfall + `Sessions` Recursive Tree & Bento *(PR #5)*
- **Scope:**
  - `src/webview-requests-tab.ts [NEW v2.1]` + `src/client/browser/requests-virtualizer.ts [NEW v2.1]` (KPIs, 7-metric chart & Top-7 rankings derived from active filter, shared `U+3000`/`U+0085`/full-width-safe CSV formula guard across `Requests` & `Calendar`, missingness-preserving `'measured' | 'lower_bound' | 'unavailable'` non-negative conserved 5-stage Waterfall clamping concurrent overlaps) — **atomically retiring all `src/activity-panel.ts` builders in this single PR**.
  - `src/webview-chat-history-tab.ts` (recursive `inheritedCallFingerprintCounts`-deduplicated Roll-up, exact turn-`k` sparkline lookup, 6-KPI Bento with `<5m` focus time, adaptive chart, top skills & 9-category duration/count Tool Mix).
- **Planned Exit Gate (`Planned Gate / 待执行门禁`):** Virtualizer filter reconciliation, shared CSV formula guard, `thinkingMsEst + decodeMsEst === totalStreamingMs`, mode-aware 10-currency `src/core/currency.ts` parity (incl. 2-decimal `CNY ¥`).

### Phase 4 — `Quotas` Pool-Weighted Valuation & 7-State OLS + `Usage & Cost` & `Settings` Hardening *(PR #6)*
- **Scope:**
  - `src/core/quota-curve.ts [NEW v2.1]`, `src/core/quota-cap-estimator.ts`, `src/core/quota-cap-runtime.ts`, `src/quota-runway.ts [EXTENDED IN v2.1]`, `src/webview-models-tab.ts`, `src/webview-profile-tab.ts`: exact `src/pricing-store.ts` tariffs (Opus 5.5 `$4/$0.20/$20`, Sonnet 5.5 `$2/$0.10/$10` + `2026-10-07`-dated `[NEW v2.1]` `cacheWrite5m`/`cacheWrite1h` resolved via `resolvePricingDetail()` at `src/pricing-store.ts:448` -> `L477` -> `findPricingForDate()` at `src/pricing-store.ts:407`), Orchestrator `'mapped'` (`w=3` Carbon/Argon, `w=1` Neon/Hydrogen) vs `'strict'` unpriced handling, `QuotaValuationBasis` (`actual_api_1x` vs `pool_baseline_weighted` + `<= 0%` overage disclaimer), float-tolerant pure-L1 **`Σ|s_i - s'_i| >= 0.15 - 1e-9` (`L1_MIX_SHIFT_EPS = 1e-9`)** `mix_shift_likely`, `impliedPoolBaselineCapUsd` + `activeModelRemainingUsd`, `7d` `60m` grace on **both** `L999` expiry & `L2831` late ingestion, single-account CLI spend pairing, 4-part `|`-delimited `${accountKey}|${poolId}|${windowKind}|${resetEpochKey}` series keys (`QuotaHorizonWindow = '5h' | '7d' | 'custom'` & `normalizeWindowKind` at `src/quota-runway.ts:65, 392-394, 403-409` `[EXTENDED IN v2.1]`), 7-state strict-precedence OLS (`1. reset_pending -> 2. exhausted -> 3. insufficient_samples -> 4. reset_time_unknown [NEW v2.1, replacing v1 L958 'at_risk' in TS & CC-33] -> 5. depletes_before_reset -> 6. stale_projection_reanchoring -> 7. safe_until_reset`), 3-field `${localCivilDateKey}|${utcHourStartMs}|${utcOffsetMin}` buckets, and non-destructive staged midnight rollover.
  - `src/webview-calendar-tab.ts` + `src/pricing-panel.ts` (reconciled daily spend, Mon-aligned `53–54`-column `371`-date Heatmap [with non-interactive decorative `aria-hidden="true"` leading/trailing partial-week padding cells when day 1 is Tue–Sun] + weekday ARIA & dated drill-down, `null` vs `$0.00` unpriced guard) + `src/webview-settings-tab.ts` (Global Rules revision-conflict check & blank-save guard, `parseAndValidateSettingsBackup` full `cdpOverlay*` + `cdpTopBarDensity` strip, Windows tray & Linux case-sensitive `com.google.Antigravity` / Snap / AppImage polish).
- **Planned Exit Gate (`Planned Gate / 待执行门禁`):** Extended `tests/quota-cap-estimator.test.ts`, `tests/telemetry-and-runway.test.ts`, `tests/daily-ledger-and-archival.test.ts`, `tests/updater-and-supply-chain.test.ts`.

### Phase 5 — 5 Ambient Surfaces (`< 1,843 B` Whole Envelope & `TOOLTIP_MAX_CHARS_SVG = 5,200` Hover SVGs) + Final Distribution Gate *(PR #7)*
- **Scope:**
  - `src/client/browser/cdp-overlay-main.ts`, `src/app/cdp-overlay-assets.ts`, `src/app/cdp-injector.ts` (`ALLOWED_CDP_METHODS` + `ECDPFORBIDDENMETHOD`, `serializeBoundedOverlayEnvelope < 1843 B` + discriminated `CdpOverlayCompactFallbackEnvelope` [`compactFallback: true`, `authMode: 'bridge' | 'inert'`, `<= 640 B`, rejecting partial credentials] on both `L2082` & `L2104`, active-`handleGen` `(handleGen, memberHandle)` `409` stale guard + verified target-to-panel `targetWindowId` jump, 7-segment **`26/28/30/32px`** Composer Dual-Ring with hover/focus/click card).
  - `src/statusbar.ts`, `src/tooltip-budget.ts` (`rawB64 <= 2400`, `URI <= 3200`, `SVG MD <= 5200` / `compact MD <= 3500`, `L1095 & L1106` atomic SVG-to-`compactLines` fallback + reserved `showDetails` footer), `src/core/statusbar-svg.ts [NEW v2.1]` (HC priority, `onDidChangeActiveColorTheme`), `#nativeHudHost` reconciler, and `src/cli/agy-statusline-entry.ts` (`--show-cache`, `--quota-mode`, `--lang`, `--privacy-mask`).
- **Planned Exit Gate (`Planned Gate / 待执行门禁`):** §8.2's **`--scope matrix --phase all`** passes across all three native OS lanes (nine reports from one coordinator run/source-input digest); every required case executes and records positive completed matchers on every designated lane. Require zero unconditional skips/todos, zero bare `expect(x)` and successful negative controls. Check the reviewed artifacts separately: `VSIX <= 696,320 B` compressed / `<= 1,887,436 B` raw; `App ZIP <= 713,031 B`. Neither a single `--scope lane` pass, local preview install nor checksums are this release gate.
