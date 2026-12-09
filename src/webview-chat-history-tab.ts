import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { t, tBi, tHtml, getLanguage } from './i18n-core';
import { ContextUsage, TrajectorySummary, getModelDisplayName, normalizeUri } from './tracker';
import { localizePickerEffortLabel, normalizeModelDisplayName, resolveModelId } from './models';
import {
    computeMedianNumber,
    esc,
    formatFullDateMinute,
    formatFullDateTime,
    fritschCarlsonPath,
    layoutGappedSvgSegments,
    redactPrivacyString,
    redactWorkspacePathString,
    richTipAttrs,
    sanitizeDurationMs,
    tBiHtml,
    toSafeTipKey,
} from './webview-helpers';
import type { GMSummary, GMConversationData } from './gm-tracker';
import { ICON } from './webview-icons';
import { formatCurrencyAmount, resolveCurrencyConfig, type CurrencyInput } from './core/currency';
import type { SwarmMemberNode, SwarmTopologySnapshot } from './core/swarm-registry';
import { renderSwarmRecordedCost, renderSwarmMemberItemHtml, type SwarmMemberLiveRow, type SwarmOverviewDisplayData } from './webview-overview-tab';

const SES_BI_CATALOG = `Unscoped	未分组
No workspace path	无工作区路径
Conversation	对话
Running	运行中
Finished	已完成
Idle	空闲
Cancelled	已取消
Failed	失败
Pending	等待中
Unknown	未知
Local service status	本地服务状态
Unknown Status	未知状态
Unrecognized run state.	暂未上报明确状态。
Current Workspace	当前工作区
Filter to sessions recorded in the workspace folder currently open in Antigravity.	筛选出属于当前在 Antigravity 中打开的工作区目录的会话。
Disabled because no sessions in the catalog match the currently open workspace.	暂无匹配当前打开工作区的历史会话，因此此快捷筛选已禁用。
Current Repo	当前仓库
Filter to sessions belonging to the active Git repository.	筛选出属于当前活跃 Git 仓库的全部会话。
Disabled because no active Git repository or matching repo sessions were detected.	未检测到当前活跃 Git 仓库或对应仓库会话，因此此快捷筛选已禁用。
Backup Ready	可备份
Filter to sessions that have local files on disk ready to inspect or back up.	筛选出在本地磁盘上存有可查看或备份文件的会话。
Disabled because no sessions currently have local Session Records, .pb archives, or recordings on disk.	本地磁盘暂未发现任何会话记录目录、对话存档 (.pb) 或录屏文件，因此已禁用。
Criteria: has Session Records folder, Archive (.pb), or browser recording locally	判定口径：本地存在会话记录目录、对话存档 (.pb) 或浏览器录屏之一
Show only sessions that have local Session Records, Archive (.pb), or browser recordings on disk.	仅显示本地磁盘上存在会话记录、对话存档 (.pb) 或录屏文件的会话。
Matches ~/.gemini/antigravity/{brain,conversations,browser_recordings}	匹配 ~/.gemini/antigravity 下的本地会话产物
Search sessions	搜索会话
Search title, folder, repo, model...	搜索标题、文件夹、仓库、模型...
Session catalog filters	会话目录筛选
All	全部
Workspace	工作区
Repo	仓库
Session Timestamps	会话时间戳
Latest model recorded for this session.	该会话最近记录的执行模型。
Session Records	会话记录
Local folder holding markdown artifacts, plans, and scratch files created during this conversation.	保存本次对话生成的计划文档、产物与临时分析文件的本地目录。
Browser Recording	浏览器录屏
Screen recordings captured when a browser subagent navigated pages during this session.	浏览器子智能体在本次会话中执行网页操作时保存的录屏文件。
Rec	录屏
Archive (.pb)	对话存档 (.pb)
Serialized binary conversation archive (.pb) storing the full turn-by-turn message history locally.	以序列化格式保存在本地的完整对话历史存档文件（.pb）。
Open Workspace	打开工作区
Open this session’s recorded project folder in your workspace.	打开此会话关联的项目工作区目录。
Disabled because this conversation has no local workspace path recorded.	此对话未记录本地工作区路径（例如全局/未分组对话），因此无法打开工作区。
Unavailable for unscoped sessions	未关联工作区的会话不可用
Reveal this conversation’s local Session Records folder (artifacts, plans, and scratch files).	在文件管理器中打开此对话的本地会话记录目录（含产物、计划与临时文件）。
Reveal the serialized conversation archive (.pb) file on disk for inspection or backup.	在文件管理器中定位该会话的本地对话存档（.pb）文件以便查看或备份。
Disabled because no local .pb conversation archive file was found for this session.	本地未找到此会话对应的 .pb 对话存档文件，因此无法打开。
Expected under ~/.gemini/antigravity/conversations/	默认路径：~/.gemini/antigravity/conversations/
Unscoped conversation session	未绑定工作区的对话会话
Current Session	当前会话
This is the active conversation currently being monitored.	当前正在监控的活跃对话。
Current	当前
This session belongs to the workspace folder currently open in Antigravity.	此会话属于当前在 Antigravity 中打开的工作区目录。
Matches the workspace folder currently open in Antigravity.	与当前在 Antigravity 中打开的工作区目录一致。
Sessions in Group	该分组会话数
Active Running Sessions	正在运行的会话
Count of sessions with status = Running	统计口径：状态为「运行中」的会话数量
run	运行
Orphan	缺少父成员
Cycle	循环引用
Conflict	记录冲突
Stale	清单已过期
active	活跃
Waiting for conversation history... the session catalog will appear after the first local service sync.	正在等待对话历史... 首次与本地服务同步后会自动显示会话目录。
{0} matching sessions	匹配 {0} 个会话
Created: {0} · Last active: {1}	创建：{0} · 最近活跃：{1}
Responded by {0}	实际响应模型：{0}
{0} steps	{0} 步
Workspace: {0}	工作区：{0}
Contains {0} {1} recorded under this workspace.	此工作区下共记录了 {0} 个历史对话。
{0} {1} actively executing in this workspace group right now.	此工作区分组中当前有 {0} 个对话正在活跃执行。`;
const SES_BI_ROWS = SES_BI_CATALOG.split("\n").map(line => line.split("\t"));
const fmt_sesBi = (s: string, a: Array<string | number | undefined>): string => a.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(a[Number(i)] ?? '')) : s;
const sesBi = (idx: number, ...a: Array<string | number | undefined>): string => tBi(fmt_sesBi(SES_BI_ROWS[idx][0], a), fmt_sesBi(SES_BI_ROWS[idx][1], a));
const sesBiHtml = (idx: number, ...a: Array<string | number | undefined>): string => tBiHtml(fmt_sesBi(SES_BI_ROWS[idx][0], a), fmt_sesBi(SES_BI_ROWS[idx][1], a));

export interface SessionCallEntry {
    callId?: string;
    id?: string;
    callFingerprint?: string;
    fingerprint?: string;
    costUsd?: number | null;
    unpriced?: boolean;
    billedTokensK?: number;
    tokensK?: number;
    tokens?: number;
    inherited?: boolean;
    inheritedFromParent?: boolean;
}

export interface SessionTurnToolItem {
    name?: string;
    en?: string;
    zh?: string;
    category?: string;
    ms?: number | null;
    durationMs?: number | null;
}

export interface SessionTurnNode {
    step?: number;
    branch?: string;
    askEn?: string;
    askZh?: string;
    summary?: string;
    ctxK: number;
    deltaK?: number;
    costUsd?: number | null;
    unpriced?: boolean;
    rewound?: boolean;
    compacted?: boolean;
    tsMs?: number | null;
    timestamp?: string;
    gapMs?: number | null;
    idleSec?: number | null;
    callFingerprint?: string;
    tools?: readonly SessionTurnToolItem[];
}

export interface SessionTreeNode {
    id: string;
    title: string;
    titleZh?: string;
    workspace?: string;
    workspacePath?: string;
    parentId?: string | null;
    directParentId?: string | null;
    addedBy?: string | null;
    relationshipKind?: 'root' | 'subagent' | 'nested_helper' | 'fork' | string;
    isForked?: boolean;
    forkSourceId?: string | null;
    workerState?: 'working' | 'waiting' | 'stopped' | 'killed' | string;
    killed?: boolean;
    model?: string;
    usedK: number;
    capK?: number;
    nativeCapK?: number;
    calls?: number | readonly (SessionCallEntry | string)[];
    callRecords?: readonly (SessionCallEntry | string)[];
    callFingerprints?: readonly string[];
    forkAtCallIndex?: number;
    inheritedCalls?: number;
    inheritedCostUsd?: number;
    inheritedBilledTokensK?: number;
    inheritedCallFingerprints?: readonly string[];
    inheritedCallFingerprintCounts?: Readonly<Record<string, number>>;
    billedTokensK?: number;
    selfCostUsd?: number | null;
    unpricedCalls?: number;
    cacheHit?: number | null;
    cacheTelemetryAvailable?: boolean;
    hasRewind?: boolean;
    hasCompaction?: boolean;
    compactIdx?: number;
    rewindIdx?: number;
    sparkline?: readonly number[];
    turns?: readonly SessionTurnNode[];
    turnCount?: number;
    durationMs?: number;
    durationMin?: number;
    toolCalls?: number;
    spanDays?: number;
    tsMs?: number;
    createdTime?: string;
    lastModifiedTime?: string;
}

export interface SessionSubtreeRollupResult {
    rootId: string;
    calls: number;
    billedTokensK: number;
    costUsd: number;
    unpricedCalls: number;
    descendants: SessionTreeNode[];
    killedWorkerCount: number;
    maxObservedDepth: number;
    isPartialRollup: boolean;
    /** Single-window invariant: row Context % ALWAYS reflects root's own window fill, never summed across helpers. */
    windowUsedK: number;
    windowCapK: number;
    windowFillPct: number;
    singleWindowOnly: true;
}

export interface SessionLoadedSkillStat {
    slug: string;
    realPath?: string;
    tokensK: number;
    calls: number;
}

export interface SessionActivityRequestRow {
    id?: string;
    callFingerprint?: string;
    sessionId?: string;
    model?: string;
    tsMs?: number;
    timestamp?: string;
    dayOff?: number;
    idleSec?: number;
    turnIdx?: number;
    isOrchestrator?: boolean;
    inNew?: number;
    cacheRead?: number;
    cacheWrite?: number;
    cacheWrite5m?: number;
    cacheWrite1h?: number;
    out?: number;
    think?: number;
    costUsd?: number | null;
    listCostUsd?: number | null;
    unpriced?: boolean;
    cacheEligible?: boolean;
    tool?: string;
    toolCat?: string;
    toolDurationMs?: number | null;
    tools?: ReadonlyArray<string | SessionTurnToolItem>;
    weekday?: number;
    hour?: number;
}

export type SessionToolCategoryId =
    | 'read'
    | 'exec'
    | 'edit'
    | 'grep'
    | 'write'
    | 'glob'
    | 'subagent'
    | 'mcp'
    | 'other';

export interface SessionToolMixCategoryStat {
    id: SessionToolCategoryId;
    labelEn: string;
    labelZh: string;
    techLabelEn: string;
    techLabelZh: string;
    color: string;
    patternId: string;
    calls: number;
    exactPct: number;
    pct: number;
    measuredCount: number;
    totalMs: number;
    medMs: number;
}

export interface SessionToolMixSummary {
    totalCalls: number;
    categories: SessionToolMixCategoryStat[];
    topCategory: SessionToolMixCategoryStat;
}

export interface SessionDepthHistogramBinSet {
    labels: readonly [string, string, string, string, string, string];
    vals: [number, number, number, number, number, number];
    peak: number;
    total: number;
}

export interface SessionDepthHistogramMap {
    messages: SessionDepthHistogramBinSet;
    length: SessionDepthHistogramBinSet;
    tools: SessionDepthHistogramBinSet;
}

export interface SessionsActivityStats {
    sessionCount: number;
    workspaceCount: number;
    totalFocusMs: number;
    focusLabel: string;
    helperOffloadPct: number;
    medTurns: number;
    perSessionFocusMs: Map<string, number>;
}

export interface SessionsBentoRenderOptions {
    displayCurrency?: CurrencyInput;
    privacyMasked?: boolean;
    copyRegister?: 'plain' | 'technical';
    a11yPatternOverlay?: boolean;
    useTextures?: boolean;
    bentoIncludeCache?: boolean;
    histogramMetric?: 'messages' | 'length' | 'tools';
    activitySpan?: 'auto' | '90d' | '371d' | '540d';
    anchorDate?: string;
    requests?: readonly SessionActivityRequestRow[];
    loadedSkills?: readonly SessionLoadedSkillStat[];
    weeklyToolVolume?: readonly number[];
    weeklyToolMedianMs?: readonly number[];
}

export interface ChatHistoryRenderOptions {
    activeCascadeId?: string;
    swarmTopology?: SwarmTopologySnapshot | null;
    swarmOverview?: SwarmOverviewDisplayData | null;
    inspectedMemberId?: string | null;
    lockedRootId?: string | null;
    displayCurrency?: CurrencyInput;
    privacyMasked?: boolean;
    subview?: 'tree' | 'bento';
    rollup?: boolean;
    treeExpanded?: boolean;
    workspaceFilter?: string;
    copyRegister?: 'plain' | 'technical';
    a11yPatternOverlay?: boolean;
    useTextures?: boolean;
    bentoIncludeCache?: boolean;
    histogramMetric?: 'messages' | 'length' | 'tools';
    activitySpan?: 'auto' | '90d' | '371d' | '540d';
    anchorDate?: string;
    v2Sessions?: readonly SessionTreeNode[];
    v2Requests?: readonly SessionActivityRequestRow[];
    loadedSkills?: readonly SessionLoadedSkillStat[];
    weeklyToolVolume?: readonly number[];
    weeklyToolMedianMs?: readonly number[];
}

export const MAX_SESSION_TREE_DEPTH = 16;

interface HistoryGMStats {
    calls: number;
    credits: number;
    latestModel: string;
    latestRawResponseModel: string;
}

interface HistoryEntry {
    cascadeId: string;
    title: string;
    titleHtml: string;
    workspaceLabel: string;
    workspaceLabelHtml: string;
    workspaceSubtitleHtml: string;
    workspacePath: string;
    workspaceUri: string;
    repositoryName: string;
    branchName: string;
    status: string;
    modelLabel: string;
    stepCount: number;
    createdTime: string;
    lastModifiedTime: string;
    lastUserInputTime: string;
    isCurrentSession: boolean;
    isCurrentWorkspace: boolean;
    isCurrentRepo: boolean;
    hasPb: boolean;
    hasBrain: boolean;
    hasRecording: boolean;
    gmCalls: number;
    gmCredits: number;
    latestGMModel: string;
    latestRawResponseModel: string;
}

interface HistoryGroup {
    key: string;
    labelHtml: string;
    subtitleHtml: string;
    entries: HistoryEntry[];
    isCurrentWorkspace: boolean;
}

function getAntigravityRoot(): string {
    return path.join(os.homedir(), '.gemini', 'antigravity');
}

interface PathExistenceCacheEntry {
    exists: boolean;
    checkedAtMs: number;
}

const DEFAULT_EXISTENCE_CACHE_TTL_MS = 30_000;
const MAX_EXISTENCE_CACHE_ENTRIES = 5_000;
const PREWARM_CONCURRENCY = 16;

let existenceCacheTtlMs = DEFAULT_EXISTENCE_CACHE_TTL_MS;
const pathExistenceCache = new Map<string, PathExistenceCacheEntry>();
const pathExistenceInFlight = new Map<string, Promise<boolean>>();

function setExistenceCacheEntry(targetPath: string, existsFlag: boolean, checkedAtMs: number): void {
    if (pathExistenceCache.has(targetPath)) {
        pathExistenceCache.delete(targetPath);
    } else if (pathExistenceCache.size >= MAX_EXISTENCE_CACHE_ENTRIES) {
        const oldestKey = pathExistenceCache.keys().next().value;
        if (oldestKey !== undefined) {
            pathExistenceCache.delete(oldestKey);
        }
    }
    pathExistenceCache.set(targetPath, { exists: existsFlag, checkedAtMs });
}

function probePathExistenceAsync(targetPath: string, nowFn: () => number = Date.now): Promise<boolean> {
    const existingFlight = pathExistenceInFlight.get(targetPath);
    if (existingFlight) {
        return existingFlight;
    }
    const promise = fs.promises.access(targetPath)
        .then(() => {
            setExistenceCacheEntry(targetPath, true, nowFn());
            return true;
        })
        .catch(() => {
            setExistenceCacheEntry(targetPath, false, nowFn());
            return false;
        })
        .finally(() => {
            pathExistenceInFlight.delete(targetPath);
        });
    pathExistenceInFlight.set(targetPath, promise);
    return promise;
}

/**
 * Non-blocking TTL cache lookup for local session artifacts during rendering.
 * Never performs synchronous `fs.accessSync` on the render thread; triggers an
 * asynchronous background refresh on cache miss or TTL expiry.
 */
function existsCachedNonBlocking(targetPath: string, nowMs = Date.now()): boolean {
    const cached = pathExistenceCache.get(targetPath);
    if (cached && (nowMs - cached.checkedAtMs) <= existenceCacheTtlMs) {
        return cached.exists;
    }
    void probePathExistenceAsync(targetPath);
    return cached ? cached.exists : false;
}

/**
 * Pre-warm the async existence cache for all conversation artifacts (`.pb`, `brain/`, `browser_recordings/`)
 * before rendering the Sessions / Chat History tab.
 */
export async function prewarmChatHistoryExistenceCache(
    trajectories: readonly Pick<TrajectorySummary, 'cascadeId'>[],
    options: { antigravityRoot?: string; force?: boolean; nowMs?: number } = {},
): Promise<void> {
    if (!trajectories || trajectories.length === 0) { return; }
    const root = options.antigravityRoot || getAntigravityRoot();
    const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const force = Boolean(options.force);
    const pathsToProbe: string[] = [];

    for (const trajectory of trajectories) {
        if (!trajectory?.cascadeId) { continue; }
        const candidates = [
            path.join(root, 'conversations', `${trajectory.cascadeId}.pb`),
            path.join(root, 'brain', trajectory.cascadeId),
            path.join(root, 'browser_recordings', trajectory.cascadeId),
        ];
        for (const p of candidates) {
            const cached = pathExistenceCache.get(p);
            if (force || !cached || (nowMs - cached.checkedAtMs) > existenceCacheTtlMs) {
                pathsToProbe.push(p);
            }
        }
    }

    if (pathsToProbe.length === 0) { return; }

    let cursor = 0;
    const workerCount = Math.min(PREWARM_CONCURRENCY, pathsToProbe.length);
    const workers: Promise<void>[] = [];
    for (let i = 0; i < workerCount; i++) {
        workers.push((async () => {
            while (cursor < pathsToProbe.length) {
                const idx = cursor++;
                await probePathExistenceAsync(pathsToProbe[idx], () => nowMs);
            }
        })());
    }
    await Promise.all(workers);
}

/** Clear all cached local artifact existence entries (for tests or manual refresh). */
export function clearChatHistoryExistenceCache(): void {
    pathExistenceCache.clear();
}

/** Override cache TTL in ms (clamped to >= 0; defaults to 30_000ms). */
export function setChatHistoryExistenceCacheTtlMs(ttlMs: number): void {
    existenceCacheTtlMs = Number.isFinite(ttlMs) && ttlMs >= 0 ? Math.floor(ttlMs) : DEFAULT_EXISTENCE_CACHE_TTL_MS;
}

/** Inspect cache diagnostics without mutating state. */
export function getChatHistoryExistenceCacheStats(): { size: number; inFlight: number; ttlMs: number } {
    return {
        size: pathExistenceCache.size,
        inFlight: pathExistenceInFlight.size,
        ttlMs: existenceCacheTtlMs,
    };
}

export function fileUriToPath(uri: string): string {
    if (!uri) { return ''; }
    if (uri.startsWith('file:///')) {
        const rawEncoded = uri.slice('file:///'.length);
        let raw = rawEncoded;
        try {
            raw = decodeURIComponent(rawEncoded);
        } catch {
            // Malformed percent-encoding (e.g. '%ZZ' or bare '%'): decode valid segments independently.
            raw = rawEncoded.split('/').map((segment) => {
                try {
                    return decodeURIComponent(segment);
                } catch {
                    return segment;
                }
            }).join('/');
        }
        return process.platform === 'win32'
            ? raw.replace(/\//g, path.sep)
            : '/' + raw;
    }
    return uri;
}

function getWorkspaceLabel(
    workspaceUri: string,
    repositoryName: string,
): { label: string; labelHtml: string; subtitleHtml: string; localPath: string } {
    const localPath = fileUriToPath(workspaceUri);
    const cleanPath = localPath.replace(/[\\/]+$/, '');
    const base = cleanPath ? path.basename(cleanPath) : '';
    const resolvedName = base || repositoryName;
    const label = resolvedName || sesBi(0);
    const labelHtml = resolvedName ? esc(resolvedName) : sesBiHtml(0);
    const subtitleHtml = repositoryName && repositoryName !== label
        ? esc(repositoryName)
        : (cleanPath ? esc(cleanPath) : sesBiHtml(1));
    return { label, labelHtml, subtitleHtml, localPath: cleanPath };
}

function getGMStats(
    cascadeId: string,
    gmSummary: GMSummary | null,
    gmConversations?: Record<string, GMConversationData>,
): HistoryGMStats {
    const conversation = gmSummary?.conversations.find(item => item.cascadeId === cascadeId)
        || gmConversations?.[cascadeId]
        || null;
    if (!conversation || conversation.calls.length === 0) {
        return { calls: 0, credits: 0, latestModel: '', latestRawResponseModel: '' };
    }

    let credits = 0;
    for (const call of conversation.calls) {
        credits += call.credits;
    }
    const latestCall = conversation.calls[conversation.calls.length - 1];
    const isRawPlaceholder = (v: string): boolean => /^MODEL_[A-Z0-9_]+$/i.test((v || '').trim());
    const lang = getLanguage();
    const resolvedLatestId = resolveModelId(latestCall.model || latestCall.modelDisplay || latestCall.responseModel || '') || latestCall.model || '';
    const primaryLatest = normalizeModelDisplayName(latestCall.modelDisplay || latestCall.model || '');
    const respLatest = normalizeModelDisplayName(latestCall.responseModel || '');
    const baseLatest = (primaryLatest && !isRawPlaceholder(primaryLatest))
        ? primaryLatest
        : (respLatest && !isRawPlaceholder(respLatest))
            ? respLatest
            : (latestCall.responseModel || primaryLatest || '');
    const friendlyLatest = resolvedLatestId && baseLatest
        ? localizePickerEffortLabel(resolvedLatestId, baseLatest, lang)
        : baseLatest;

    return {
        calls: conversation.calls.length,
        credits,
        latestModel: friendlyLatest,
        latestRawResponseModel: latestCall.responseModel || '',
    };
}

function buildEntries(
    trajectories: TrajectorySummary[],
    currentUsage: ContextUsage | null,
    gmSummary: GMSummary | null,
    gmConversations: Record<string, GMConversationData> | undefined,
    currentWorkspaceUri?: string,
    antigravityRootOverride?: string,
    privacyMasked = false,
): HistoryEntry[] {
    const antigravityRoot = antigravityRootOverride || getAntigravityRoot();
    const normalizedCurrentWorkspace = currentWorkspaceUri ? normalizeUri(currentWorkspaceUri) : '';
    const currentRepoName = currentUsage?.repositoryName || '';

    return trajectories.map((trajectory, idx) => {
        const workspaceUri = (Array.isArray(trajectory.workspaceUris) ? trajectory.workspaceUris[0] : '') || trajectory.gitRootUri || '';
        const workspaceMeta = getWorkspaceLabel(workspaceUri, trajectory.repositoryName || '');
        const normalizedWorkspace = workspaceUri ? normalizeUri(workspaceUri) : '';
        const gmStats = getGMStats(trajectory.cascadeId, gmSummary, gmConversations);
        const pbPath = path.join(antigravityRoot, 'conversations', `${trajectory.cascadeId}.pb`);
        const brainDir = path.join(antigravityRoot, 'brain', trajectory.cascadeId);
        const recordingDir = path.join(antigravityRoot, 'browser_recordings', trajectory.cascadeId);
        const modelId = trajectory.requestedModel || trajectory.generatorModel || '';
        const lang = getLanguage();
        const resolvedTrajId = resolveModelId(modelId) || modelId;
        const rawTrajLabel = modelId ? (normalizeModelDisplayName(modelId) || getModelDisplayName(modelId)) : '';
        const localizedTrajLabel = resolvedTrajId && rawTrajLabel
            ? localizePickerEffortLabel(resolvedTrajId, rawTrajLabel, lang)
            : rawTrajLabel;
        const resolvedModelLabel = (localizedTrajLabel && !/^MODEL_[A-Z0-9_]+$/i.test(localizedTrajLabel))
            ? localizedTrajLabel
            : (gmStats.latestModel || localizedTrajLabel);

        const shortId = (trajectory.cascadeId || '').substring(0, 8);
        const rawTitle = trajectory.summary || `${sesBi(2)} ${shortId}`;
        const safeTitle = privacyMasked ? redactPrivacyString(rawTitle, true, `Session #${idx + 1}`) : rawTitle;
        const safeTitleHtml = privacyMasked
            ? esc(safeTitle)
            : (trajectory.summary ? esc(trajectory.summary) : `${sesBiHtml(2)} ${esc(shortId)}`);
        const safeWsLabel = privacyMasked
            ? redactWorkspacePathString(workspaceMeta.label, true, idx + 1)
            : workspaceMeta.label;
        const safeWsPath = privacyMasked
            ? (workspaceMeta.localPath ? redactWorkspacePathString(workspaceMeta.localPath, true, idx + 1) : '')
            : workspaceMeta.localPath;
        const safeRepo = privacyMasked
            ? (trajectory.repositoryName ? redactPrivacyString(trajectory.repositoryName, true, `repo-${idx + 1}`) : '')
            : (trajectory.repositoryName || '');
        const safeBranch = privacyMasked
            ? (trajectory.branchName ? redactPrivacyString(trajectory.branchName, true, 'branch') : '')
            : (trajectory.branchName || '');

        return {
            cascadeId: trajectory.cascadeId,
            title: safeTitle,
            titleHtml: safeTitleHtml,
            workspaceLabel: safeWsLabel,
            workspaceLabelHtml: privacyMasked ? esc(safeWsLabel) : workspaceMeta.labelHtml,
            workspaceSubtitleHtml: privacyMasked
                ? (safeWsPath ? esc(safeWsPath) : workspaceMeta.subtitleHtml)
                : workspaceMeta.subtitleHtml,
            workspacePath: safeWsPath,
            workspaceUri: privacyMasked ? '' : workspaceUri,
            repositoryName: safeRepo,
            branchName: safeBranch,
            status: (trajectory.status || 'UNKNOWN').replace('CASCADE_STATUS_', '').replace('CASCADE_RUN_STATUS_', ''),
            modelLabel: resolvedModelLabel,
            stepCount: trajectory.stepCount,
            createdTime: trajectory.createdTime,
            lastModifiedTime: trajectory.lastModifiedTime,
            lastUserInputTime: trajectory.lastUserInputTime,
            isCurrentSession: currentUsage?.cascadeId === trajectory.cascadeId,
            isCurrentWorkspace: !!normalizedCurrentWorkspace && normalizedWorkspace === normalizedCurrentWorkspace,
            isCurrentRepo: !!currentRepoName && trajectory.repositoryName === currentRepoName,
            hasPb: existsCachedNonBlocking(pbPath),
            hasBrain: existsCachedNonBlocking(brainDir),
            hasRecording: existsCachedNonBlocking(recordingDir),
            gmCalls: gmStats.calls,
            gmCredits: gmStats.credits,
            latestGMModel: gmStats.latestModel,
            latestRawResponseModel: gmStats.latestRawResponseModel,
        };
    }).sort((a, b) =>
        Date.parse(b.lastModifiedTime || '') - Date.parse(a.lastModifiedTime || ''),
    );
}

function buildGroups(entries: HistoryEntry[]): HistoryGroup[] {
    const grouped = new Map<string, HistoryGroup>();
    for (const entry of entries) {
        const key = entry.workspacePath || entry.repositoryName || entry.workspaceLabel;
        const existing = grouped.get(key);
        if (existing) {
            existing.entries.push(entry);
            existing.isCurrentWorkspace = existing.isCurrentWorkspace || entry.isCurrentWorkspace;
            continue;
        }
        grouped.set(key, {
            key,
            labelHtml: entry.workspaceLabelHtml,
            subtitleHtml: entry.workspacePath
                ? esc(entry.workspacePath)
                : (entry.repositoryName ? esc(entry.repositoryName) : entry.workspaceSubtitleHtml),
            entries: [entry],
            isCurrentWorkspace: entry.isCurrentWorkspace,
        });
    }

    return [...grouped.values()]
        .sort((a, b) => {
            if (a.isCurrentWorkspace !== b.isCurrentWorkspace) {
                return a.isCurrentWorkspace ? -1 : 1;
            }
            const aLatest = Date.parse(a.entries[0]?.lastModifiedTime || '') || 0;
            const bLatest = Date.parse(b.entries[0]?.lastModifiedTime || '') || 0;
            return bLatest - aLatest;
        });
}

// ── Inline SVG Icons ──
const IC = {
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
};

// ── Localized status badge helper ──
function renderStatusBadgeLabel(status: string): string {
    switch ((status || 'UNKNOWN').toUpperCase()) {
        case 'RUNNING': return sesBiHtml(3);
        case 'FINISHED': return sesBiHtml(4);
        case 'IDLE': return sesBiHtml(5);
        case 'CANCELLED':
        case 'CANCELED': return sesBiHtml(6);
        case 'FAILED':
        case 'ERROR': return sesBiHtml(7);
        case 'PENDING':
        case 'QUEUED': return sesBiHtml(8);
        case 'UNKNOWN': return sesBiHtml(9);
        default: return esc(status);
    }
}

const STATUS_TIP_TABLE: Record<string, [string, string, string, string, string?, string?]> = {
    RUNNING: ['Running', '运行中', 'Actively generating or running tools.', '当前正在生成回复或执行工具。'],
    FINISHED: ['Finished', '已完成', 'Conversation run ended.', '本次对话流程已结束。', 'Contrast with Idle', '区别于「空闲」'],
    IDLE: ['Idle', '空闲', 'Session is open and ready for your next message.', '会话保持打开，正等待你的下一条消息。', 'Contrast with Finished', '区别于「已完成」'],
    CANCELLED: ['Cancelled', '已取消', 'Latest run stopped before finishing.', '最近执行在完成前已取消。'],
    CANCELED: ['Cancelled', '已取消', 'Latest run stopped before finishing.', '最近执行在完成前已取消。'],
    FAILED: ['Failed', '失败', 'Latest run exited with an error.', '最近执行因异常终止。'],
    ERROR: ['Failed', '失败', 'Latest run exited with an error.', '最近执行因异常终止。'],
    PENDING: ['Pending', '等待中', 'Queued to start execution.', '正在排队等待执行。'],
    QUEUED: ['Pending', '等待中', 'Queued to start execution.', '正在排队等待执行。'],
};

function getStatusBadgeTip(status: string): { title: string; body: string; meta: string } {
    const key = (status || 'UNKNOWN').toUpperCase();
    const row = STATUS_TIP_TABLE[key];
    if (row) {
        return {
            title: tBi(row[0], row[1]),
            body: tBi(row[2], row[3]),
            meta: row[4] ? tBi(row[4], row[5]!) : sesBi(10),
        };
    }
    return {
        title: sesBi(11),
        body: sesBi(12),
        meta: key,
    };
}

// ── Compact date formatting (full YYYY-MM-DD HH:mm) ──
function fmtCompactDate(iso: string): string {
    return formatFullDateMinute(iso);
}

// ── Shortcut filter cards ──
function renderShortcuts(entries: HistoryEntry[], currentUsage: ContextUsage | null): string {
    const currentRepoName = currentUsage?.repositoryName || entries.find(e => e.isCurrentRepo)?.repositoryName || '';
    const currentWorkspaceCount = entries.filter(e => e.isCurrentWorkspace).length;
    const currentRepoCount = currentRepoName ? entries.filter(e => e.isCurrentRepo).length : 0;
    const recordableCount = entries.filter(e => e.hasBrain || e.hasPb || e.hasRecording).length;

    const cards = [
        {
            filter: 'current',
            icon: ICON.folder,
            titleHtml: sesBiHtml(13),
            count: currentWorkspaceCount,
            active: currentWorkspaceCount > 0,
            tipTitle: sesBi(13),
            tipBody: currentWorkspaceCount > 0
                ? sesBi(14)
                : sesBi(15),
            tipMeta: sesBi(64, currentWorkspaceCount),
        },
        {
            filter: 'currentrepo',
            icon: ICON.git,
            titleHtml: currentRepoName ? esc(currentRepoName) : sesBiHtml(16),
            count: currentRepoCount,
            active: currentRepoCount > 0,
            tipTitle: currentRepoName || sesBi(16),
            tipBody: currentRepoCount > 0
                ? sesBi(17)
                : sesBi(18),
            tipMeta: sesBi(64, currentRepoCount),
        },
        {
            filter: 'recordable',
            icon: ICON.database,
            titleHtml: sesBiHtml(19),
            count: recordableCount,
            active: recordableCount > 0,
            tipTitle: sesBi(19),
            tipBody: recordableCount > 0
                ? sesBi(20)
                : sesBi(21),
            tipMeta: sesBi(22),
        },
    ];

    return `
        <div class="ses-shortcuts">
            ${cards.map(card => {
                const tipAttrs = richTipAttrs(`ses-shortcut-${card.filter}`, card.tipTitle, card.tipBody, card.tipMeta);
                const btnHtml = `<button
                    type="button"
                    class="ses-shortcut${card.active ? '' : ' is-disabled'}"
                    data-history-shortcut="${card.filter}"
                    ${card.active ? tipAttrs : 'disabled'}
                >
                    <span class="ses-shortcut-icon">${card.icon}</span>
                    <span class="ses-shortcut-title">${card.titleHtml}</span>
                    <span class="ses-shortcut-count">${card.count}</span>
                </button>`;
                return card.active
                    ? btnHtml
                    : `<span class="rich-tip-disabled-wrap" ${tipAttrs} tabindex="0">${btnHtml}</span>`;
            }).join('')}
        </div>`;
}

// ── Compact toolbar (search + filters) ──
function renderToolbar(): string {
    const backupFilterTip = richTipAttrs(
        'ses-filter-recordable',
        sesBi(19),
        sesBi(23),
        sesBi(24),
    );
    return `
        <div class="ses-toolbar">
            <div class="ses-search-wrap">
                ${ICON.search}
                <input
                    id="historySearchInput" aria-label="${esc(sesBi(25))}"
                    class="ses-search-input"
                    type="text"
                    placeholder="${esc(sesBi(26))}"
                    autocomplete="off"
                    spellcheck="false"
                />
            </div>
            <div class="ses-filters" role="group" aria-label="${esc(sesBi(27))}">
                <button type="button" class="ses-filter-btn is-active" aria-pressed="true" data-history-filter="all"><span>${sesBiHtml(28)}</span></button>
                <button type="button" class="ses-filter-btn" aria-pressed="false" data-history-filter="current"><span>${sesBiHtml(29)}</span></button>
                <button type="button" class="ses-filter-btn" aria-pressed="false" data-history-filter="currentrepo"><span>${sesBiHtml(30)}</span></button>
                <button type="button" class="ses-filter-btn" aria-pressed="false" data-history-filter="running"><span>${sesBiHtml(3)}</span></button>
                <button type="button" class="ses-filter-btn" aria-pressed="false" data-history-filter="recordable" ${backupFilterTip}><span>${sesBiHtml(19)}</span></button>
            </div>
        </div>`;
}

// ── Single session row (compact card) ──
function renderRow(entry: HistoryEntry, rowIdx: number): string {
    const safeId = `${toSafeTipKey(entry.cascadeId.substring(0, 12))}-${rowIdx}`;
    const shortId = (entry.cascadeId || '').substring(0, 8);
    const searchCorpus = [
        entry.title, entry.workspaceLabel, entry.workspacePath,
        entry.repositoryName, entry.branchName, entry.modelLabel, entry.latestGMModel, entry.latestRawResponseModel,
    ].join(' ').toLowerCase();

    const statusClass = entry.status === 'RUNNING' ? 'is-running'
        : entry.status === 'FINISHED' ? 'is-finished' : 'is-idle';

    // ── Context line: repo/branch ──
    const contextParts: string[] = [];
    if (entry.repositoryName) { contextParts.push(esc(entry.repositoryName)); }
    if (entry.branchName) { contextParts.push(`<span class="ses-ctx-branch">${ICON.branch} ${esc(entry.branchName)}</span>`); }

    // ── Metric chips (time only; calls/credits/steps shown elsewhere) ──
    const chips: string[] = [];

    // ── Time range ──
    const created = fmtCompactDate(entry.createdTime);
    const modified = fmtCompactDate(entry.lastModifiedTime);
    if (created || modified) {
        const timeStr = created && modified && created !== modified
            ? `${created} → ${modified}`
            : (modified || created);
        const createdFull = entry.createdTime ? formatFullDateTime(entry.createdTime, { escapeInvalid: false }) : '—';
        const modifiedFull = entry.lastModifiedTime ? formatFullDateTime(entry.lastModifiedTime, { escapeInvalid: false }) : '—';
        const rawMetaIso = (entry.lastModifiedTime && fmtCompactDate(entry.lastModifiedTime) ? entry.lastModifiedTime : '')
            || (entry.createdTime && fmtCompactDate(entry.createdTime) ? entry.createdTime : '');
        const timeTip = richTipAttrs({
            key: `ses-time-${safeId}`,
            title: sesBi(31),
            body: sesBi(65, createdFull, modifiedFull),
            meta: rawMetaIso || undefined,
        });
        chips.push(`<span class="ses-chip ses-chip-time" ${timeTip} tabindex="0">${IC.clock} ${esc(timeStr)}</span>`);
    }
    const displaySessionModel = entry.latestGMModel || entry.modelLabel;
    if (displaySessionModel && !/^MODEL_[A-Z0-9_]+$/i.test(displaySessionModel)) {
        const modelChipTip = richTipAttrs({
            key: `ses-model-${safeId}`,
            title: displaySessionModel,
            body: entry.latestRawResponseModel && entry.latestRawResponseModel !== displaySessionModel
                ? sesBi(66, entry.latestRawResponseModel)
                : sesBi(32),
        });
        chips.push(`<span class="ses-chip ses-chip-model" ${modelChipTip} tabindex="0">${esc(displaySessionModel)}</span>`);
    }

    // ── Storage badges (consistent plain-language localized labeling + rich-tip popovers) ──
    const storageTags: string[] = [];
    if (entry.hasBrain) {
        const brainTip = richTipAttrs(
            `ses-storage-records-${safeId}`,
            sesBi(33),
            sesBi(34),
            `~/.gemini/antigravity/brain/${shortId}…`,
        );
        storageTags.push(`<span class="ses-storage-tag" ${brainTip} tabindex="0"><span>${sesBiHtml(33)}</span></span>`);
    }
    if (entry.hasRecording) {
        const recTip = richTipAttrs(
            `ses-storage-rec-${safeId}`,
            sesBi(35),
            sesBi(36),
            `~/.gemini/antigravity/browser_recordings/${shortId}…`,
        );
        storageTags.push(`<span class="ses-storage-tag" ${recTip} tabindex="0"><span>${sesBiHtml(37)}</span></span>`);
    }
    if (entry.hasPb) {
        const pbTip = richTipAttrs(
            `ses-storage-pb-${safeId}`,
            sesBi(38),
            sesBi(39),
            `~/.gemini/antigravity/conversations/${shortId}….pb`,
        );
        storageTags.push(`<span class="ses-storage-tag" ${pbTip} tabindex="0"><span>${sesBiHtml(38)}</span></span>`);
    }

    // ── Action buttons (frozen #acmRichTipPopover + accessible disabled wrappers) ──
    const wsLabel = sesBi(40);
    const wsEnabledTip = richTipAttrs(
        `ses-act-ws-${safeId}`,
        wsLabel,
        sesBi(41),
        entry.workspacePath || entry.workspaceUri,
    );
    const wsDisabledTip = richTipAttrs(
        `ses-act-ws-${safeId}`,
        wsLabel,
        sesBi(42),
        sesBi(43),
    );
    const wsBtnHtml = entry.workspaceUri
        ? `<button
                type="button"
                class="ses-act-btn" ${wsEnabledTip} aria-label="${esc(wsLabel)}"
                data-history-action="workspace"
                data-history-uri="${esc(entry.workspaceUri)}"
            >${ICON.folder}</button>`
        : `<span class="rich-tip-disabled-wrap" ${wsDisabledTip} tabindex="0"><button
                type="button"
                class="ses-act-btn" aria-label="${esc(wsLabel)}"
                data-history-action="workspace"
                data-history-uri=""
                disabled
            >${ICON.folder}</button></span>`;

    const recordLabel = sesBi(33);
    const recordTip = richTipAttrs(
        `ses-act-records-${safeId}`,
        recordLabel,
        sesBi(44),
        `~/.gemini/antigravity/brain/${shortId}…`,
    );
    const recordBtnHtml = `<button
                type="button"
                class="ses-act-btn ses-act-accent" ${recordTip} aria-label="${esc(recordLabel)}"
                data-history-action="record"
                data-cascade-id="${esc(entry.cascadeId)}"
            >${ICON.chat}</button>`;

    const pbLabel = sesBi(38);
    const pbEnabledTip = richTipAttrs(
        `ses-act-pb-${safeId}`,
        pbLabel,
        sesBi(45),
        `~/.gemini/antigravity/conversations/${shortId}….pb`,
    );
    const pbDisabledTip = richTipAttrs(
        `ses-act-pb-${safeId}`,
        pbLabel,
        sesBi(46),
        sesBi(47),
    );
    const pbBtnHtml = entry.hasPb
        ? `<button
                type="button"
                class="ses-act-btn" ${pbEnabledTip} aria-label="${esc(pbLabel)}"
                data-history-action="pb"
                data-cascade-id="${esc(entry.cascadeId)}"
            >${ICON.file}</button>`
        : `<span class="rich-tip-disabled-wrap" ${pbDisabledTip} tabindex="0"><button
                type="button"
                class="ses-act-btn" aria-label="${esc(pbLabel)}"
                data-history-action="pb"
                data-cascade-id="${esc(entry.cascadeId)}"
                disabled
            >${ICON.file}</button></span>`;

    const actions = `
        <div class="ses-row-actions">
            ${wsBtnHtml}
            ${recordBtnHtml}
            ${pbBtnHtml}
        </div>`;

    const titleMetaParts = [`ID ${shortId || '—'}`];
    if (entry.modelLabel) {
        titleMetaParts.push(
            entry.latestRawResponseModel && entry.latestRawResponseModel !== entry.modelLabel
                ? `${entry.modelLabel} (${entry.latestRawResponseModel})`
                : entry.modelLabel,
        );
    }
    if (entry.stepCount > 0) { titleMetaParts.push(sesBi(67, entry.stepCount)); }
    const titleTip = richTipAttrs(
        `ses-row-title-${safeId}`,
        entry.title,
        entry.workspacePath
            ? sesBi(68, entry.workspacePath)
            : sesBi(48),
        titleMetaParts.join(' · '),
    );

    const currentSessionBadge = entry.isCurrentSession
        ? `<span class="ses-badge is-current" ${richTipAttrs(
            `ses-badge-cur-${safeId}`,
            sesBi(49),
            sesBi(50),
            `ID ${shortId || '—'}`,
        )}><span>${sesBiHtml(51)}</span></span>`
        : '';

    const currentWsBadge = entry.isCurrentWorkspace
        ? `<span class="ses-badge is-workspace" ${richTipAttrs(
            `ses-badge-ws-${safeId}`,
            sesBi(13),
            sesBi(52),
            entry.workspaceLabel,
        )}><span>${sesBiHtml(13)}</span></span>`
        : '';

    const statusInfo = getStatusBadgeTip(entry.status);
    const statusTip = richTipAttrs(`ses-badge-status-${safeId}`, statusInfo.title, statusInfo.body, statusInfo.meta);

    return `
        <article
            class="ses-row${entry.isCurrentSession ? ' is-current' : ''}"
            data-history-row="true"
            data-search="${esc(searchCorpus)}"
            data-current-workspace="${entry.isCurrentWorkspace ? 'true' : 'false'}"
            data-current-repo="${entry.isCurrentRepo ? 'true' : 'false'}"
            data-running="${entry.status === 'RUNNING' ? 'true' : 'false'}"
            data-recordable="${entry.hasPb || entry.hasBrain || entry.hasRecording ? 'true' : 'false'}"
        >
            <div class="ses-row-head">
                <h3 class="ses-row-title" ${titleTip}>${entry.titleHtml}</h3>
                <div class="ses-row-badges">
                    ${currentSessionBadge}
                    ${currentWsBadge}
                    <span class="ses-badge ${statusClass}" ${statusTip}><span>${renderStatusBadgeLabel(entry.status)}</span></span>
                </div>
            </div>
            ${contextParts.length > 0 ? `<div class="ses-row-ctx">${contextParts.join(' <span class="ses-ctx-sep">·</span> ')}</div>` : ''}
            <div class="ses-row-metrics">
                <div class="ses-chips">${chips.join('')}</div>
                ${storageTags.length > 0 ? `<div class="ses-storage">${storageTags.join('')}</div>` : ''}
            </div>
            ${actions}
        </article>`;
}

// ── Group (collapsible) ──
function renderGroup(group: HistoryGroup, index: number, rowOffset: number): string {
    const runningCount = group.entries.filter(e => e.status === 'RUNNING').length;
    const openAttr = group.isCurrentWorkspace || index === 0 ? ' open' : '';
    const wsGroupTip = richTipAttrs(
        `ses-grp-ws-${index}`,
        sesBi(13),
        sesBi(53),
    );
    const countGroupTip = richTipAttrs(
        `ses-grp-count-${index}`,
        sesBi(54),
        sesBi(69, group.entries.length, group.entries.length === 1 ? 'conversation' : 'conversations'),
    );
    const runGroupTip = richTipAttrs(
        `ses-grp-run-${index}`,
        sesBi(55),
        sesBi(70, runningCount, runningCount === 1 ? 'conversation is' : 'conversations are'),
        sesBi(56),
    );

    return `
        <details class="collapsible ses-group" id="history-group-${index}"${openAttr}>
            <summary>
                <div class="ses-group-head">
                    <div class="ses-group-labels">
                        <span class="ses-group-title">${group.labelHtml}</span>
                        <span class="ses-group-path">${group.subtitleHtml}</span>
                    </div>
                    <div class="ses-group-chips">
                        ${group.isCurrentWorkspace ? `<span class="ses-group-chip is-ws" ${wsGroupTip}><span>${sesBiHtml(51)}</span></span>` : ''}
                        <span class="ses-group-chip" ${countGroupTip}>${group.entries.length}</span>
                        ${runningCount > 0 ? `<span class="ses-group-chip is-run" ${runGroupTip}><span>${runningCount} ${sesBiHtml(57)}</span></span>` : ''}
                    </div>
                </div>
            </summary>
            <div class="details-body ses-group-body">
                ${group.entries.map((e, ei) => renderRow(e, rowOffset + ei)).join('')}
            </div>
        </details>`;
}

function renderSwarmHierarchyTree(trajectories: readonly TrajectorySummary[], options?: ChatHistoryRenderOptions): string {
    const topo = options?.swarmTopology;
    const overview = options?.swarmOverview;
    if (!topo && (!overview || overview.members.length === 0)) { return ''; }

    const overviewById = new Map((overview?.members ?? []).map(m => [m.cascadeId, m]));
    const itemOpts = {
        displayCurrency: options?.displayCurrency,
        inspectedMemberId: options?.inspectedMemberId,
        lockedRootId: options?.lockedRootId,
        treeMode: true,
        activeCascadeId: options?.activeCascadeId,
        readableMemberIds: new Set(trajectories.map(tr => tr.cascadeId)),
    };

    type TreeGroup = { rootId: string; title: string; activeCount: number; rows: Array<SwarmMemberLiveRow & { depth: number; anomalyTags?: string[] }> };
    const groups: TreeGroup[] = [];

    if (topo && topo.groupsByRootId.size > 0) {
        for (const group of topo.groupsByRootId.values()) {
            const nodes = Array.from(new Set([...group.coordinatorIds, ...group.memberIds]))
                .map(id => topo.nodesById.get(id)).filter((n): n is SwarmMemberNode => Boolean(n));
            if (nodes.length === 0) { continue; }
            const kidsMap = new Map<string, SwarmMemberNode[]>();
            const roots: SwarmMemberNode[] = [];
            for (const n of nodes) {
                if (n.cascadeId === group.rootId) { roots.unshift(n); continue; }
                const candidateParent = (n.directParentId && n.directParentId !== n.cascadeId && topo.nodesById.has(n.directParentId))
                    ? n.directParentId
                    : ((n as SwarmMemberNode & { addedBy?: string | null }).addedBy
                        && (n as SwarmMemberNode & { addedBy?: string | null }).addedBy !== n.cascadeId
                        && topo.nodesById.has((n as SwarmMemberNode & { addedBy?: string | null }).addedBy!)
                        ? (n as SwarmMemberNode & { addedBy?: string | null }).addedBy!
                        : group.rootId);
                const list = kidsMap.get(candidateParent) || [];
                list.push(n);
                kidsMap.set(candidateParent, list);
            }
            if (roots.length === 0) { roots.push(nodes.find(n => n.isCoordinator) || nodes[0]); }
            const seen = new Set<string>();
            const rows: TreeGroup['rows'] = [];
            const visit = (n: SwarmMemberNode, depth: number): void => {
                if (seen.has(n.cascadeId) || depth > MAX_SESSION_TREE_DEPTH) { return; }
                seen.add(n.cascadeId);
                const live = overviewById.get(n.cascadeId);
                rows.push({
                    cascadeId: n.cascadeId,
                    memberName: live?.memberName || n.memberName || n.cascadeId.slice(0, 8),
                    role: live?.role || n.assignedRole,
                    isCoordinator: Boolean(n.isCoordinator || n.cascadeId === group.rootId),
                    relationshipKind: n.relationshipKind,
                    phase: live?.phase || n.phase || (n.killed ? 'KILLED' : ''),
                    killed: Boolean(n.killed || live?.killed),
                    assignedModel: live?.assignedModel ?? n.assignedModel ?? null,
                    measuredModel: live?.measuredModel ?? n.measuredModel ?? null,
                    contextPct: live?.contextPct ?? n.contextPct ?? null,
                    directCostUsd: live?.directCostUsd ?? null,
                    recordedCalls: live?.recordedCalls,
                    unpricedCalls: live?.unpricedCalls,
                    lastObservedAt: live?.lastObservedAt ?? n.lastObservedAt ?? null,
                    isInspected: live?.isInspected,
                    isLockedRoot: live?.isLockedRoot,
                    depth,
                    anomalyTags: [n.isOrphan ? sesBi(58) : '', n.cycleDetected ? sesBi(59) : '', n.hasConflict ? sesBi(60) : '', n.isStaleManifest ? sesBi(61) : ''].filter(Boolean),
                });
                for (const kid of kidsMap.get(n.cascadeId) || []) { visit(kid, depth + 1); }
            };
            for (const r of roots) { visit(r, 0); }
            for (const n of nodes) { visit(n, 1); }
            groups.push({ rootId: group.rootId, title: group.title || overview?.title || `${t('swarm.rootLabel')} ${group.rootId.slice(0, 8)}`, activeCount: group.activeMemberIds.length, rows });
        }
    } else if (overview && overview.members.length > 0) {
        groups.push({
            rootId: overview.rootId,
            title: overview.title || `${t('swarm.rootLabel')} ${overview.rootId.slice(0, 8)}`,
            activeCount: overview.members.filter(m => !m.killed).length,
            rows: overview.members.map(m => ({ ...m, depth: m.isCoordinator ? 0 : (m.relationshipKind === 'nested_helper' ? 2 : 1) })),
        });
    }

    if (groups.length === 0) { return ''; }
    const groupsHtml = groups.map(g => {
        const isCurrentGroup = g.rows.some(m => m.cascadeId === options?.activeCascadeId || m.cascadeId === options?.inspectedMemberId);
        const cost = overview?.rootId === g.rootId ? renderSwarmRecordedCost(overview, options?.displayCurrency) : '';
        const costLine = cost ? `<span class="swarm-group-cost">${cost}</span>` : '';
        return `<details class="collapsible ses-swarm-group" id="sessions-swarm-group-${esc(g.rootId)}"${isCurrentGroup || groups.length === 1 ? ' open' : ''}><summary><div class="ses-group-head"><div class="ses-group-labels"><span class="ses-group-title swarm-member-name">${esc(g.title)}</span>${costLine}</div><div class="ses-group-chips"><span class="ses-group-chip">${g.rows.length}</span>${g.activeCount > 0 ? `<span class="ses-group-chip is-run">${g.activeCount} ${sesBiHtml(62)}</span>` : ''}</div></div></summary><ul class="swarm-tree-list">${g.rows.map(r => renderSwarmMemberItemHtml(r, { ...itemOpts, groupId: g.rootId })).join('')}</ul></details>`;
    }).join('');
    const partialHtml = (overview?.partialCoverage || (overview && (overview.totalMemberCount ?? overview.members.length) >= 20))
        ? `<p class="swarm-partial-note" data-swarm-partial-coverage="true">${tHtml('swarm.partialCoverage')}</p>`
        : '';
    return `<section class="ses-swarm-tree" id="sessionsSwarmTree" data-swarm-hierarchy="true" aria-labelledby="ses-swarm-heading"><div class="ses-swarm-head"><h3 id="ses-swarm-heading">${tHtml('swarm.liveTracking')}</h3>${partialHtml}</div>${groupsHtml}</section>`;
}

// ── V2 Sessions: Recursive Depth-16 Fork-Deduplicated Roll-Up, 1:1 Turn-k Sparkline, Drawer 2 & Activity Bento ──

function resolveNodeParentId(node: SessionTreeNode): string | null {
    const pid = node.parentId || node.directParentId || node.addedBy || null;
    if (!pid || pid === node.id) { return null; }
    return pid;
}

function isKilledWorkerNode(node: SessionTreeNode): boolean {
    return Boolean(node.killed || (node.workerState && node.workerState.toLowerCase() === 'killed'));
}

/**
 * Cycle-safe recursive BFS subtree collector up to `maxDepth` (default 16).
 * Follows `parentId`, `directParentId`, and `addedBy` edges and preserves `'killed'` workers
 * whose worktrees were deleted so historical spend is never lost.
 */
export function collectSessionSubtree(
    rootId: string,
    sessions: readonly SessionTreeNode[],
    maxDepth = MAX_SESSION_TREE_DEPTH,
): Array<{ node: SessionTreeNode; depth: number }> {
    if (!rootId || !Array.isArray(sessions) || sessions.length === 0) {
        return [];
    }
    const visited = new Set<string>([rootId]);
    const descendants: Array<{ node: SessionTreeNode; depth: number }> = [];
    const queue: Array<{ id: string; depth: number }> = [{ id: rootId, depth: 0 }];

    while (queue.length > 0) {
        const current = queue.shift()!;
        if (current.depth >= maxDepth) { continue; }
        for (const cand of sessions) {
            if (!cand || !cand.id || visited.has(cand.id)) { continue; }
            const matchesParent = (cand.parentId === current.id)
                || (cand.directParentId === current.id)
                || (cand.addedBy === current.id);
            if (matchesParent) {
                visited.add(cand.id);
                const nextDepth = current.depth + 1;
                descendants.push({ node: cand, depth: nextDepth });
                queue.push({ id: cand.id, depth: nextDepth });
            }
        }
    }
    return descendants;
}

function extractEntryFingerprint(
    entry: SessionCallEntry | SessionTurnNode | string,
    nodeId: string,
    idx: number,
): string {
    if (typeof entry === 'string') { return entry; }
    if (entry && typeof entry === 'object') {
        const obj = entry as SessionCallEntry & SessionTurnNode;
        return String(obj.callFingerprint || obj.fingerprint || obj.callId || obj.id || `${nodeId}#${idx}`);
    }
    return `${nodeId}#${idx}`;
}

function resolveExplicitCallSequence(
    node: SessionTreeNode | undefined,
    hasCrossSessionSharedReqs: boolean,
    reqsBySession: Map<string, SessionActivityRequestRow[]>,
): ReadonlyArray<SessionCallEntry | SessionTurnNode | SessionActivityRequestRow | string> | null {
    if (!node) { return null; }
    if (Array.isArray(node.callRecords)) { return node.callRecords; }
    if (Array.isArray(node.callFingerprints)) { return node.callFingerprints; }
    if (Array.isArray(node.calls)) { return node.calls; }
    if (Array.isArray(node.turns) && node.turns.some(tn => Boolean(tn?.callFingerprint))) {
        return node.turns;
    }
    if (hasCrossSessionSharedReqs && reqsBySession.has(node.id)) {
        return reqsBySession.get(node.id) ?? null;
    }
    return null;
}

function sumRequestWholeTokens(req: SessionActivityRequestRow): number {
    const cap = 1e12;
    const clamp = (v: unknown): number =>
        (typeof v === 'number' && Number.isFinite(v) && v > 0) ? Math.min(cap, Math.floor(v)) : 0;
    const inNew = clamp(req.inNew);
    const cacheRead = clamp(req.cacheRead);
    const w5m = clamp(req.cacheWrite5m);
    const w1h = clamp(req.cacheWrite1h);
    const wAgg = clamp(req.cacheWrite);
    const totalWrite = w5m + w1h + Math.max(0, wAgg - w5m - w1h);
    const out = clamp(req.out);
    const think = clamp(req.think);
    const effectiveOut = Math.max(0, out - think) + think;
    return inNew + cacheRead + totalWrite + effectiveOut;
}

/**
 * Recursive depth-16 fork-prefix-deduplicated subtree roll-up.
 * - Preserves `'killed'` workers (`Killed · Billed kept`).
 * - Strips inherited pre-fork calls along `parent -> child` edges with multiplicity.
 * - Marks `isPartialRollup = true` if a child is flagged as a fork without fingerprint/index proof.
 * - Strictly preserves single-window Context `%` on `rootNode` (`singleWindowOnly: true`).
 */
export function rollupSessionSubtreeMetrics(
    rootOrId: SessionTreeNode | string,
    sessions: readonly SessionTreeNode[],
    requestRows: readonly SessionActivityRequestRow[] = [],
): SessionSubtreeRollupResult {
    const rootNode = typeof rootOrId === 'string'
        ? sessions.find(s => s.id === rootOrId)
        : rootOrId;
    if (!rootNode) {
        return {
            rootId: typeof rootOrId === 'string' ? rootOrId : '',
            calls: 0,
            billedTokensK: 0,
            costUsd: 0,
            unpricedCalls: 0,
            descendants: [],
            killedWorkerCount: 0,
            maxObservedDepth: 0,
            isPartialRollup: false,
            windowUsedK: 0,
            windowCapK: 512,
            windowFillPct: 0,
            singleWindowOnly: true,
        };
    }

    const subtreeEntries = collectSessionSubtree(rootNode.id, sessions, MAX_SESSION_TREE_DEPTH);
    const descendants = subtreeEntries.map(e => e.node);
    const maxObservedDepth = subtreeEntries.reduce((m, e) => Math.max(m, e.depth), 0);
    const nodes = [rootNode, ...descendants];
    const nodeById = new Map<string, SessionTreeNode>(sessions.map(n => [n.id, n]));
    nodeById.set(rootNode.id, rootNode);
    const subtreeIds = new Set(nodes.map(n => n.id));

    const reqByFp = new Map<string, SessionActivityRequestRow>();
    const reqsBySession = new Map<string, SessionActivityRequestRow[]>();
    for (const r of requestRows) {
        if (!r) { continue; }
        const fp = String(r.callFingerprint || r.id || '');
        if (fp && !reqByFp.has(fp)) { reqByFp.set(fp, r); }
        if (r.sessionId && subtreeIds.has(r.sessionId)) {
            const list = reqsBySession.get(r.sessionId) ?? [];
            list.push(r);
            reqsBySession.set(r.sessionId, list);
        }
    }

    const fpSessionCount = new Map<string, number>();
    for (const [, sReqs] of reqsBySession.entries()) {
        const localSet = new Set<string>();
        for (const r of sReqs) {
            const fp = String(r.callFingerprint || r.id || '');
            if (fp && !localSet.has(fp)) {
                localSet.add(fp);
                fpSessionCount.set(fp, (fpSessionCount.get(fp) ?? 0) + 1);
            }
        }
    }
    const hasCrossSessionSharedReqs = Array.from(fpSessionCount.values()).some(cnt => cnt > 1);

    let totalCalls = 0;
    let totalBilledK = 0;
    let totalCost = 0;
    let totalUnpricedCalls = 0;
    let killedWorkerCount = 0;
    let isPartialRollup = false;

    for (const node of nodes) {
        if (node !== rootNode && isKilledWorkerNode(node)) {
            killedWorkerCount += 1;
        }
        const isForkedChild = node !== rootNode && Boolean(node.isForked || node.relationshipKind === 'fork' || node.forkSourceId);
        const seq = resolveExplicitCallSequence(node, hasCrossSessionSharedReqs, reqsBySession);

        if (seq) {
            const inheritedBudget: Record<string, number> = { ...(node.inheritedCallFingerprintCounts ?? {}) };
            if (Array.isArray(node.inheritedCallFingerprints)) {
                for (const ifp of node.inheritedCallFingerprints) {
                    inheritedBudget[ifp] = (inheritedBudget[ifp] ?? 0) + 1;
                }
            }
            const hasExplicitMultiset = Object.keys(inheritedBudget).length > 0;

            let prefixLen = 0;
            if (!hasExplicitMultiset && node !== rootNode) {
                const parentId = resolveNodeParentId(node);
                const parentNode = parentId ? nodeById.get(parentId) : undefined;
                const parentSeq = resolveExplicitCallSequence(parentNode, hasCrossSessionSharedReqs, reqsBySession);
                if (typeof node.forkAtCallIndex === 'number' && Number.isFinite(node.forkAtCallIndex)) {
                    prefixLen = Math.max(0, Math.min(seq.length, Math.floor(node.forkAtCallIndex)));
                } else if (parentSeq && parentSeq.length > 0) {
                    const maxCmp = Math.min(seq.length, parentSeq.length);
                    while (
                        prefixLen < maxCmp
                        && extractEntryFingerprint(seq[prefixLen] as SessionCallEntry | string, node.id, prefixLen)
                        === extractEntryFingerprint(parentSeq[prefixLen] as SessionCallEntry | string, parentNode!.id, prefixLen)
                    ) {
                        prefixLen += 1;
                    }
                } else if (isForkedChild) {
                    isPartialRollup = true;
                }
            }

            const rawCount = Math.max(1, seq.length);
            const fallbackUnitCost = (typeof node.selfCostUsd === 'number' && Number.isFinite(node.selfCostUsd) ? node.selfCostUsd : 0) / rawCount;
            const fallbackUnitTokK = (typeof node.billedTokensK === 'number' && Number.isFinite(node.billedTokensK) ? node.billedTokensK : 0) / rawCount;

            for (let idx = 0; idx < seq.length; idx++) {
                const entry = seq[idx];
                const isObj = Boolean(entry && typeof entry === 'object');
                const obj = (isObj ? entry : null) as (SessionCallEntry & SessionActivityRequestRow) | null;
                const fp = extractEntryFingerprint(entry as SessionCallEntry | string, node.id, idx);

                if (obj && (obj.inherited === true || obj.inheritedFromParent === true)) {
                    if (hasExplicitMultiset && (inheritedBudget[fp] ?? 0) > 0) {
                        inheritedBudget[fp] -= 1;
                    }
                    continue;
                }
                if (hasExplicitMultiset) {
                    if ((inheritedBudget[fp] ?? 0) > 0) {
                        inheritedBudget[fp] -= 1;
                        continue;
                    }
                } else if (idx < prefixLen) {
                    continue;
                }

                totalCalls += 1;
                const matchedReq = reqByFp.get(fp);
                if ((obj && obj.unpriced === true) || (matchedReq && matchedReq.unpriced === true)) {
                    totalUnpricedCalls += 1;
                }
                const cUsd = (obj && typeof obj.costUsd === 'number' && Number.isFinite(obj.costUsd))
                    ? obj.costUsd
                    : (matchedReq && typeof matchedReq.costUsd === 'number' && Number.isFinite(matchedReq.costUsd))
                        ? matchedReq.costUsd
                        : fallbackUnitCost;
                const tK = (obj && typeof obj.billedTokensK === 'number' && Number.isFinite(obj.billedTokensK))
                    ? obj.billedTokensK
                    : (obj && typeof obj.tokensK === 'number' && Number.isFinite(obj.tokensK))
                        ? obj.tokensK
                        : (obj && typeof obj.tokens === 'number' && Number.isFinite(obj.tokens))
                            ? (obj.tokens / 1000)
                            : matchedReq
                                ? (sumRequestWholeTokens(matchedReq) / 1000)
                                : fallbackUnitTokK;
                totalCost += Math.max(0, cUsd);
                totalBilledK += Math.max(0, tK);
            }
            continue;
        }

        let inhCalls = Number(node.inheritedCalls) || 0;
        let inhCost = Number(node.inheritedCostUsd) || 0;
        let inhTokK = Number(node.inheritedBilledTokensK) || 0;
        const hasInheritedProof = inhCalls > 0
            || inhCost > 0
            || inhTokK > 0
            || Boolean(node.inheritedCallFingerprintCounts && Object.keys(node.inheritedCallFingerprintCounts).length > 0);
        if (isForkedChild && !hasInheritedProof) {
            isPartialRollup = true;
        }
        if (node.inheritedCallFingerprintCounts && typeof node.inheritedCallFingerprintCounts === 'object') {
            for (const [fp, cnt] of Object.entries(node.inheritedCallFingerprintCounts)) {
                const cNum = Math.max(0, Number(cnt) || 0);
                if (cNum > 0) {
                    inhCalls += cNum;
                    const mr = reqByFp.get(fp);
                    if (mr) {
                        inhCost += cNum * (typeof mr.costUsd === 'number' ? mr.costUsd : 0);
                        inhTokK += cNum * (sumRequestWholeTokens(mr) / 1000);
                    }
                }
            }
        }
        const rawNodeCalls = typeof node.calls === 'number' ? node.calls : 0;
        const nCalls = Math.max(0, rawNodeCalls - inhCalls);
        const ratio = (rawNodeCalls > 0 && inhCalls > 0 && inhCost === 0) ? (nCalls / rawNodeCalls) : 1;
        totalCalls += nCalls;
        totalUnpricedCalls += Math.max(0, Number(node.unpricedCalls) || 0);
        totalCost += Math.max(0, ((Number(node.selfCostUsd) || 0) * ratio) - inhCost);
        totalBilledK += Math.max(0, ((Number(node.billedTokensK) || 0) * ratio) - inhTokK);
    }

    const windowUsedK = Math.max(0, Number(rootNode.usedK) || 0);
    const windowCapK = Math.max(1, Number(rootNode.capK) || 512);
    const windowFillPct = Number(((windowUsedK / windowCapK) * 100).toFixed(2));

    return {
        rootId: rootNode.id,
        calls: totalCalls,
        billedTokensK: Number(totalBilledK.toFixed(3)),
        costUsd: Number(totalCost.toFixed(6)),
        unpricedCalls: totalUnpricedCalls,
        descendants,
        killedWorkerCount,
        maxObservedDepth,
        isPartialRollup,
        windowUsedK,
        windowCapK,
        windowFillPct,
        singleWindowOnly: true,
    };
}

/**
 * 1:1 Turn-k staircase sparkline (`144×30` SVG) with compaction (`↓`) and rewind (`↺`) markers.
 * Every rendered `<circle>` corresponds 1:1 to `turnIdx = 0..turns.length - 1`.
 */
export function buildSessionStaircaseSparklineSvg(
    session: SessionTreeNode,
    options: { sessionOptionKey?: string; privacyMasked?: boolean } = {},
): string {
    const turnsArr = Array.isArray(session.turns) ? session.turns : [];
    if (turnsArr.length === 0) { return ''; }
    const W = 144;
    const H = 30;
    const cap = Math.max(1, Number(session.capK) || 512);
    const sparkArr = Array.isArray(session.sparkline)
        ? session.sparkline.filter(v => typeof v === 'number' && Number.isFinite(v))
        : [];
    const turnVals = turnsArr.map(tn => (tn && typeof tn.ctxK === 'number' && Number.isFinite(tn.ctxK)) ? Math.max(0, tn.ctxK) : 0);
    const maxV = Math.max(cap * 0.85, ...sparkArr, ...turnVals, 1);
    const n = turnsArr.length;
    const optKey = options.sessionOptionKey || `s:${toSafeTipKey(session.id)}`;
    const safeTitle = options.privacyMasked
        ? redactPrivacyString(session.title, true, 'Session')
        : session.title;

    const pts = turnsArr.map((tn, i) => {
        const vVal = turnVals[i];
        return {
            x: 5 + (n > 1 ? (i / (n - 1)) : 0.5) * (W - 10),
            y: H - 5 - Math.min(1, vVal / maxV) * (H - 10),
            v: vVal,
            turnIdx: i,
            isComp: i === session.compactIdx || Boolean(tn?.compacted),
            isRew: i === session.rewindIdx || Boolean(tn?.rewound),
        };
    });

    let d = '';
    for (let i = 0; i < pts.length; i++) {
        if (i === 0) {
            d += `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
        } else {
            d += ` H ${pts[i].x.toFixed(1)} V ${pts[i].y.toFixed(1)}`;
        }
    }

    const hitNodes = pts.map((p, i) => {
        const fill = p.isComp ? 'var(--ed-good)' : p.isRew ? 'var(--ed-warn)' : 'var(--ed-chrome-fill)';
        const r = (p.isComp || p.isRew || i === pts.length - 1) ? 3.3 : 2.2;
        const markerKind = p.isComp ? 'compaction' : p.isRew ? 'rewind' : 'turn';
        const markerPrefix = p.isComp ? '↓ ' : p.isRew ? '↺ ' : '';
        const aria = `${safeTitle} ${markerPrefix}${tBi(`Turn ${p.turnIdx + 1} (${p.v.toFixed(1)}K)`, `第 ${p.turnIdx + 1} 轮 (${p.v.toFixed(1)}K)`)}`;
        const tip = `${markerPrefix}${tBi(`Jump to Turn ${p.turnIdx + 1}`, `点击直达第 ${p.turnIdx + 1} 轮`)} (${p.v.toFixed(1)}K)`;
        return `<circle data-spark-key="${esc(optKey)}" data-spark-turn="${p.turnIdx}" data-spark-marker="${markerKind}" tabindex="0" role="button" aria-label="${esc(aria)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="var(--ed-surface)" stroke-width="1" class="cursor-pointer"><title>${esc(tip)}</title></circle>`;
    }).join('');

    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="shrink-0" data-staircase-sparkline="true" data-turn-count="${n}" role="group" aria-label="${esc(tBi('Turn staircase sparkline (1:1 exact turn nodes)', '对话阶梯增长曲线（节点与轮次 1:1 严格对应）'))}"><path d="${d}" fill="none" stroke="var(--ed-chrome-fill)" stroke-width="1.5"></path>${hitNodes}</svg>`;
}

/**
 * Drawer 2: Non-modal `Turn k / N` Turn Trajectory Drawer HTML builder.
 */
export function buildTurnTrajectoryDrawerHtml(
    session: SessionTreeNode,
    turnIndex: number,
    options: {
        displayCurrency?: CurrencyInput;
        privacyMasked?: boolean;
        copyRegister?: 'plain' | 'technical';
        rollupMetrics?: SessionSubtreeRollupResult | null;
    } = {},
): string {
    const turns = Array.isArray(session.turns) && session.turns.length > 0
        ? session.turns
        : [{ step: 1, branch: 'main', askEn: session.title, askZh: session.titleZh || session.title, ctxK: session.usedK || 0, deltaK: session.usedK || 0, costUsd: session.selfCostUsd ?? 0, tools: [] }];
    const idx = Math.max(0, Math.min(turns.length - 1, Math.floor(Number(turnIndex) || 0)));
    const cur = turns[idx];
    const currencyCfg = resolveCurrencyConfig(options.displayCurrency);
    const mask = Boolean(options.privacyMasked);
    const isTech = options.copyRegister === 'technical';

    const safeTitle = mask ? redactPrivacyString(session.title, true, 'Session [Redacted]') : session.title;
    const safeId = mask ? 'sess-****' : session.id;
    const rawAsk = tBi(cur.askEn || cur.summary || session.title, cur.askZh || cur.summary || session.titleZh || session.title);
    const askText = mask ? redactPrivacyString(rawAsk, true, '[Turn summary redacted]') : rawAsk;
    const deltaVal = typeof cur.deltaK === 'number' && Number.isFinite(cur.deltaK) ? cur.deltaK : 0;
    const deltaStr = `${deltaVal >= 0 ? '+' : ''}${deltaVal.toFixed(1)}K`;
    const turnCostDisp = cur.unpriced && (cur.costUsd === null || cur.costUsd === undefined)
        ? tBi('Unpriced', '未定价')
        : (typeof cur.costUsd === 'number' && Number.isFinite(cur.costUsd))
            ? `${formatCurrencyAmount(cur.costUsd, currencyCfg, { mode: 'call' })}${cur.unpriced ? '+' : ''}`
            : '—';
    const stepNum = typeof cur.step === 'number' && Number.isFinite(cur.step) ? cur.step : (idx + 1);
    const stepHeading = isTech
        ? `Turn ${idx + 1}/${turns.length} · step_index=${stepNum}`
        : tBi(`Turn ${idx + 1} / ${turns.length} · Step ${stepNum}`, `第 ${idx + 1} / ${turns.length} 轮 · 步骤 ${stepNum}`);

    const rollup = options.rollupMetrics;
    const selfCalls = Array.isArray(session.calls) ? session.calls.length : (Number(session.calls) || turns.length);
    const selfCostDisp = typeof session.selfCostUsd === 'number' && Number.isFinite(session.selfCostUsd)
        ? formatCurrencyAmount(session.selfCostUsd, currencyCfg, { mode: 'standard' })
        : '—';
    const rollupCostFmt = rollup
        ? `${formatCurrencyAmount(rollup.costUsd, currencyCfg, { mode: 'standard' })}${rollup.unpricedCalls > 0 ? '+' : ''}`
        : '';
    const rollupCompareHtml = rollup && rollup.descendants.length > 0
        ? `<div class="card-2 p-2.5 text-xs tnum flex flex-wrap items-center justify-between gap-2" data-turn-self-vs-rollup="true">
            <span><strong>${esc(tBi('Self:', '仅自身：'))}</strong> ${selfCalls} ${esc(tBi('calls', '次'))} · ${esc(selfCostDisp)}</span>
            <span><strong>${esc(tBi(`Roll-up (+${rollup.descendants.length} helpers):`, `含子助手 (+${rollup.descendants.length})：`))}${rollup.isPartialRollup ? ' ~' : ''}</strong> ${rollup.calls} ${esc(tBi('calls', '次'))} · ${esc(rollupCostFmt)}</span>
        </div>`
        : '';

    const turnTools: readonly SessionTurnToolItem[] = cur.tools ?? [];
    const toolsHtml = turnTools.map((tl: SessionTurnToolItem, ti: number) => {
        const rawToolName = tBi(tl.en || tl.name || `Tool #${ti + 1}`, tl.zh || tl.name || tl.en || `工具 #${ti + 1}`);
        const safeToolName = mask ? '[Redacted]' : rawToolName;
        const msVal = typeof tl.ms === 'number' && Number.isFinite(tl.ms)
            ? Math.round(tl.ms)
            : (typeof tl.durationMs === 'number' && Number.isFinite(tl.durationMs) ? Math.round(tl.durationMs) : null);
        const msLabel = msVal !== null ? `${msVal} ms` : '—';
        return `<span class="px-2 py-0.5 rounded border" data-turn-tool-chip="${ti}" style="background:var(--ed-surface);border-color:var(--ed-border);">${esc(safeToolName)} · <strong>${esc(msLabel)}</strong></span>`;
    }).join('');

    const railHtml = turns.map((tn, i) => {
        const rawNodeAsk = tBi(tn.askEn || tn.summary || `Turn ${i + 1}`, tn.askZh || tn.summary || `第 ${i + 1} 轮`);
        const safeNodeAsk = mask ? `[Turn ${i + 1}]` : rawNodeAsk;
        const dVal = typeof tn.deltaK === 'number' && Number.isFinite(tn.deltaK) ? tn.deltaK : 0;
        const dStr = `${dVal >= 0 ? '+' : ''}${dVal.toFixed(1)}K`;
        const marker = tn.compacted ? '↓ ' : tn.rewound ? '↺ ' : '';
        return `<button type="button" data-jump-turn="${i}" class="print-node ${i === idx ? 'is-solid' : ''} w-full text-left card-2 p-2.5 text-xs flex items-center justify-between gap-2 cursor-pointer" style="border-color:${i === idx ? 'var(--ed-chrome-fill)' : 'var(--ed-control-border)'};">
            <span class="truncate"><strong class="tnum mr-1.5">${i + 1}/${turns.length}</strong>${esc(marker + safeNodeAsk)}</span>
            <span class="tnum shrink-0" style="color:var(--ed-ink-muted);">${(Number(tn.ctxK) || 0).toFixed(1)}K (${esc(dStr)})</span>
        </button>`;
    }).join('');

    return `<section class="turn-trajectory-drawer space-y-3" data-turn-drawer="true" data-session-id="${esc(safeId)}" data-turn-index="${idx}">
        <header class="space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-xs px-1.5 py-0.5 rounded font-medium" style="background:var(--accent-soft);color:var(--ed-ink);">${esc(tBi('Turn-by-Turn Trajectory', '对话逐轮回看'))}</span>
                <span class="text-xs px-1.5 py-0.5 rounded tnum" style="background:var(--ed-surface);border:1px solid var(--ed-border);">${esc(tBi(`Turn ${idx + 1} / ${turns.length}`, `第 ${idx + 1} / ${turns.length} 轮`))}</span>
            </div>
            <h3 class="text-sm font-semibold">${esc(`${safeTitle} (${safeId})`)}</h3>
        </header>
        ${rollupCompareHtml}
        <div class="flex items-center justify-between gap-2 card-2 p-2.5 text-xs tnum">
            <button type="button" id="turnPrevBtn" class="btn-outline"${idx === 0 ? ' disabled style="opacity:.45"' : ''}>← ${esc(tBi('Prev', '上一轮'))}</button>
            <span class="font-semibold">${esc(stepHeading)}</span>
            <button type="button" id="turnNextBtn" class="btn-outline"${idx === turns.length - 1 ? ' disabled style="opacity:.45"' : ''}>${esc(tBi('Next', '下一轮'))} →</button>
        </div>
        <div class="card-2 p-3.5 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-semibold">${esc(tBi('Turn Goal & Tool Durations', '本轮任务与工具耗时明细'))}</span>
                ${cur.rewound
                    ? `<span class="text-xs px-2 py-0.5 rounded font-medium" style="background:var(--ed-warn-soft);color:var(--ed-warn-text);">↺ ${esc(tBi('Rewound (excluded from active space, kept in spend)', '已回退记录（不占当前空间，保留历史账单）'))}</span>`
                    : `<span class="text-xs px-2 py-0.5 rounded font-medium" style="background:var(--ed-good-soft);color:var(--ed-good-text);">${esc(tBi('Active branch', '当前有效主线'))}</span>`}
            </div>
            <div class="text-sm font-medium">${esc(askText)}</div>
            ${toolsHtml ? `<div class="flex flex-wrap gap-1.5 text-xs tnum">${toolsHtml}</div>` : ''}
            <div class="grid grid-cols-3 gap-2 pt-2 border-t text-xs tnum" style="border-color:var(--ed-border);">
                <div><span style="color:var(--ed-ink-muted);">${esc(tBi('Context', '当轮空间'))}</span><div class="font-bold">${(Number(cur.ctxK) || 0).toFixed(1)}K</div></div>
                <div><span style="color:var(--ed-ink-muted);">${esc(tBi('Delta', '空间变化'))}</span><div class="font-bold" style="color:${deltaVal < 0 ? 'var(--ed-good-text)' : 'var(--ed-ink)'};">${esc(deltaStr)}</div></div>
                <div><span style="color:var(--ed-ink-muted);">${esc(tBi('Turn Cost', '本轮花费'))}</span><div class="font-bold">${esc(turnCostDisp)}</div></div>
            </div>
        </div>
        <div class="print-rail space-y-1.5">${railHtml}</div>
        <div class="pt-2 flex justify-end">
            <button type="button" id="turnOpenCtxBtn" class="btn-primary" data-cascade-id="${esc(safeId)}" data-branch-id="${esc(cur.branch || 'main')}" data-turn-index="${idx}">${esc(tBi(`Inspect Context at Turn ${idx + 1} →`, `查看第 ${idx + 1} 轮空间构成快照 →`))}</button>
        </div>
    </section>`;
}

const FOCUS_GAP_CAP_MS = 300_000; // < 5 minutes

function parseTimestampMs(raw: { tsMs?: number | null; timestamp?: string; createdTime?: string; lastModifiedTime?: string } | null | undefined): number | null {
    if (!raw) { return null; }
    if (typeof raw.tsMs === 'number' && Number.isFinite(raw.tsMs)) {
        return raw.tsMs;
    }
    const iso = raw.timestamp || raw.lastModifiedTime || raw.createdTime;
    if (typeof iso === 'string' && iso.trim()) {
        const parsed = Date.parse(iso);
        if (Number.isFinite(parsed)) { return parsed; }
    }
    return null;
}

export function formatActiveFocusDuration(totalMs: number): string {
    if (typeof totalMs !== 'number' || !Number.isFinite(totalMs) || totalMs <= 0) {
        return '0m';
    }
    const totalMin = Math.floor(totalMs / 60_000);
    if (totalMin <= 0) {
        return `${Math.max(1, Math.round(totalMs / 1000))}s`;
    }
    if (totalMin < 60) {
        return `${totalMin}m`;
    }
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Computes decoupled per-session `< 5m` active focus duration in ms.
 * Strictly sums intra-session adjacent turn gaps `0 <= gapMs < 300_000`,
 * ignoring negative clock skew (`gapMs < 0`) and `>= 5m` idle pauses.
 */
export function computeActiveFocusDurationMs(
    sessions: readonly SessionTreeNode[],
    requests: readonly SessionActivityRequestRow[] = [],
): { totalFocusMs: number; helperFocusMs: number; perSessionFocusMs: Map<string, number> } {
    const perSessionFocusMs = new Map<string, number>();
    const reqsBySession = new Map<string, SessionActivityRequestRow[]>();
    for (const r of requests) {
        if (!r || r.isOrchestrator || !r.sessionId) { continue; }
        const list = reqsBySession.get(r.sessionId) ?? [];
        list.push(r);
        reqsBySession.set(r.sessionId, list);
    }

    let totalFocusMs = 0;
    let helperFocusMs = 0;

    for (const s of sessions) {
        if (!s || !s.id) { continue; }
        let sessFocusMs = 0;
        const turns = Array.isArray(s.turns) ? s.turns : [];
        const sReqs = reqsBySession.get(s.id) ?? [];

        if (turns.length >= 2) {
            const turnTs = turns.map(tn => parseTimestampMs(tn));
            for (let ti = 1; ti < turns.length; ti++) {
                const prevTs = turnTs[ti - 1];
                const curTs = turnTs[ti];
                if (prevTs !== null && curTs !== null) {
                    const gap = curTs - prevTs;
                    if (gap >= 0 && gap < FOCUS_GAP_CAP_MS) {
                        sessFocusMs += Math.round(gap);
                    }
                    continue;
                }
                const tn = turns[ti];
                if (tn && typeof tn.gapMs === 'number' && Number.isFinite(tn.gapMs)) {
                    if (tn.gapMs >= 0 && tn.gapMs < FOCUS_GAP_CAP_MS) {
                        sessFocusMs += Math.round(tn.gapMs);
                    }
                } else if (tn && typeof tn.idleSec === 'number') {
                    const gm = sanitizeDurationMs(tn.idleSec);
                    if (gm !== null && gm >= 0 && gm < FOCUS_GAP_CAP_MS) {
                        sessFocusMs += gm;
                    }
                }
            }
        } else if (sReqs.length >= 2) {
            const ordered = [...sReqs].sort((a, b) => {
                const ta = parseTimestampMs(a);
                const tb = parseTimestampMs(b);
                if (ta !== null && tb !== null && ta !== tb) { return ta - tb; }
                return 0;
            });
            for (let qi = 1; qi < ordered.length; qi++) {
                const prev = ordered[qi - 1];
                const cur = ordered[qi];
                if (typeof prev.turnIdx === 'number' && typeof cur.turnIdx === 'number' && prev.turnIdx === cur.turnIdx) {
                    continue;
                }
                const ta = parseTimestampMs(prev);
                const tb = parseTimestampMs(cur);
                let gapMs: number | null = null;
                if (ta !== null && tb !== null) {
                    gapMs = tb - ta;
                } else if (typeof cur.idleSec === 'number') {
                    gapMs = sanitizeDurationMs(cur.idleSec);
                }
                if (gapMs !== null && gapMs >= 0 && gapMs < FOCUS_GAP_CAP_MS) {
                    sessFocusMs += Math.round(gapMs);
                }
            }
        } else if (typeof s.durationMs === 'number' && Number.isFinite(s.durationMs) && s.durationMs >= 0) {
            sessFocusMs = Math.round(s.durationMs);
        } else if (typeof s.durationMin === 'number' && Number.isFinite(s.durationMin) && s.durationMin >= 0) {
            sessFocusMs = Math.round(s.durationMin * 60_000);
        }

        perSessionFocusMs.set(s.id, sessFocusMs);
        totalFocusMs += sessFocusMs;
        if (resolveNodeParentId(s) !== null) {
            helperFocusMs += sessFocusMs;
        }
    }

    return { totalFocusMs, helperFocusMs, perSessionFocusMs };
}

export function computeSessionsActivityStats(
    sessions: readonly SessionTreeNode[],
    requests: readonly SessionActivityRequestRow[] = [],
): SessionsActivityStats {
    const focus = computeActiveFocusDurationMs(sessions, requests);
    const wsSet = new Set<string>();
    const distinctIds = new Set<string>();
    for (const s of sessions) {
        if (!s) { continue; }
        if (s.id) { distinctIds.add(s.id); }
        const ws = (s.workspace || s.workspacePath || '').trim();
        if (ws) { wsSet.add(ws); }
    }
    const helperCount = sessions.filter(s => Boolean(s && resolveNodeParentId(s))).length;
    const helperOffloadPct = focus.totalFocusMs > 0
        ? (focus.helperFocusMs / focus.totalFocusMs) * 100
        : (sessions.length > 0 ? (helperCount / sessions.length) * 100 : 0);

    const turnCounts = sessions
        .map(s => {
            if (!s) { return 0; }
            if (typeof s.turnCount === 'number' && Number.isFinite(s.turnCount)) { return Math.max(0, s.turnCount); }
            if (Array.isArray(s.turns) && s.turns.length > 0) { return s.turns.length; }
            if (Array.isArray(s.calls)) { return s.calls.length; }
            return Math.max(0, Number(s.calls) || 0);
        })
        .filter(n => n > 0)
        .sort((a, b) => a - b);

    const medTurns = Math.round(computeMedianNumber(turnCounts) ?? 0);
    return {
        sessionCount: distinctIds.size,
        workspaceCount: wsSet.size,
        totalFocusMs: focus.totalFocusMs,
        focusLabel: formatActiveFocusDuration(focus.totalFocusMs),
        helperOffloadPct,
        medTurns,
        perSessionFocusMs: focus.perSessionFocusMs,
    };
}

/**
 * 3-Mode (`messages` | `length` | `tools`) 6-Bin Session Depth Histogram.
 * Strictly guarantees `sum(vals) === sessions.length` for every mode (0 when empty, N for N sessions).
 */
export function computeSessionDepthHistogram(
    sessions: readonly SessionTreeNode[],
    activityStats?: SessionsActivityStats,
    requests: readonly SessionActivityRequestRow[] = [],
): SessionDepthHistogramMap {
    const stats = activityStats ?? computeSessionsActivityStats(sessions, requests);
    const msgVals: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    const lenVals: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    const toolVals: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];

    const toolCountBySid = new Map<string, number>();
    for (const r of requests) {
        if (!r || r.isOrchestrator || !r.sessionId) { continue; }
        const cnt = Array.isArray(r.tools)
            ? r.tools.length
            : (r.tool && r.tool !== '—' ? 1 : 0);
        if (cnt > 0) {
            toolCountBySid.set(r.sessionId, (toolCountBySid.get(r.sessionId) ?? 0) + cnt);
        }
    }

    for (let i = 0; i < sessions.length; i++) {
        const s = sessions[i];
        const sid = s?.id || `idx:${i}`;
        const turnCnt = typeof s?.turnCount === 'number' && Number.isFinite(s.turnCount)
            ? Math.max(0, s.turnCount)
            : (Array.isArray(s?.turns)
                ? s.turns.length
                : (Array.isArray(s?.calls) ? s.calls.length : Math.max(0, Number(s?.calls) || 0)));
        const mBin = turnCnt <= 3 ? 0 : turnCnt <= 8 ? 1 : turnCnt <= 15 ? 2 : turnCnt <= 30 ? 3 : turnCnt <= 60 ? 4 : 5;
        msgVals[mBin] += 1;

        const focusMs = typeof s?.durationMs === 'number' && Number.isFinite(s.durationMs)
            ? Math.max(0, s.durationMs)
            : (typeof s?.durationMin === 'number' && Number.isFinite(s.durationMin)
                ? Math.max(0, s.durationMin * 60_000)
                : (stats.perSessionFocusMs.get(sid) ?? 0));
        const lBin = focusMs < 300_000 ? 0 : focusMs < 900_000 ? 1 : focusMs < 1_800_000 ? 2 : focusMs < 3_600_000 ? 3 : focusMs < 7_200_000 ? 4 : 5;
        lenVals[lBin] += 1;

        let tCnt: number | null = toolCountBySid.has(sid) ? (toolCountBySid.get(sid) ?? 0) : null;
        if (tCnt === null) {
            if (typeof s?.toolCalls === 'number' && Number.isFinite(s.toolCalls)) {
                tCnt = Math.max(0, s.toolCalls);
            } else if (Array.isArray(s?.turns)) {
                tCnt = s.turns.reduce((acc, tn) => acc + (Array.isArray(tn?.tools) ? tn.tools.length : 0), 0);
            } else {
                tCnt = 0;
            }
        }
        const resolvedToolCnt = tCnt ?? 0;
        const tBin = resolvedToolCnt <= 2 ? 0 : resolvedToolCnt <= 8 ? 1 : resolvedToolCnt <= 20 ? 2 : resolvedToolCnt <= 40 ? 3 : resolvedToolCnt <= 80 ? 4 : 5;
        toolVals[tBin] += 1;
    }

    const pickPeak = (arr: readonly number[]): number => {
        let bestIdx = 0;
        let bestVal = -1;
        for (let k = 0; k < arr.length; k++) {
            if (arr[k] > bestVal) {
                bestVal = arr[k];
                bestIdx = k;
            }
        }
        return bestVal > 0 ? bestIdx : -1;
    };

    const total = sessions.length;
    return {
        messages: { labels: ['1–3', '4–8', '9–15', '16–30', '31–60', '60+'], vals: msgVals, peak: pickPeak(msgVals), total },
        length: { labels: ['<5m', '5–15m', '15–30m', '30–60m', '1–2h', '2h+'], vals: lenVals, peak: pickPeak(lenVals), total },
        tools: { labels: ['0–2', '3–8', '9–20', '21–40', '41–80', '80+'], vals: toolVals, peak: pickPeak(toolVals), total },
    };
}

const TOOL_CATEGORY_DEFS: ReadonlyArray<{
    id: SessionToolCategoryId;
    labelEn: string;
    labelZh: string;
    techLabelEn: string;
    techLabelZh: string;
    color: string;
    patternId: string;
}> = [
    { id: 'read', labelEn: 'Read File', labelZh: '读取文件', techLabelEn: 'Read / View', techLabelZh: 'Read / View', color: 'var(--c1)', patternId: 'acm-pat-solid' },
    { id: 'exec', labelEn: 'Run Command', labelZh: '运行命令', techLabelEn: 'Exec / Shell', techLabelZh: 'Exec / Shell', color: 'var(--c2)', patternId: 'acm-pat-sage' },
    { id: 'edit', labelEn: 'Edit Code', labelZh: '修改代码', techLabelEn: 'Edit / Patch', techLabelZh: 'Edit / Patch', color: 'var(--c3)', patternId: 'acm-pat-ochre' },
    { id: 'grep', labelEn: 'Search Text', labelZh: '检索文本', techLabelEn: 'Grep / Search', techLabelZh: 'Grep / Search', color: 'var(--c4)', patternId: 'acm-pat-plum' },
    { id: 'write', labelEn: 'Write File', labelZh: '写入文件', techLabelEn: 'Write / Create', techLabelZh: 'Write / Create', color: 'var(--c5)', patternId: 'acm-pat-sienna' },
    { id: 'glob', labelEn: 'Find Paths', labelZh: '查找路径', techLabelEn: 'Glob / List', techLabelZh: 'Glob / List', color: 'var(--c6)', patternId: 'acm-pat-olive' },
    { id: 'subagent', labelEn: 'Delegate Helper', labelZh: '派发子助手', techLabelEn: 'Subagent / Swarm', techLabelZh: 'Subagent / Swarm', color: 'var(--c7)', patternId: 'acm-pat-warn-hatch' },
    { id: 'mcp', labelEn: 'MCP Tool', labelZh: 'MCP 扩展', techLabelEn: 'MCP / Resource', techLabelZh: 'MCP / Resource', color: 'var(--c8)', patternId: 'acm-pat-solid' },
    { id: 'other', labelEn: 'Other Tool', labelZh: '其他工具', techLabelEn: 'Other', techLabelZh: 'Other', color: 'var(--c9)', patternId: 'acm-pat-free' },
];

export function classifyToolCategory(rawCategory?: string, rawLabel?: string): SessionToolCategoryId {
    const c = (rawCategory || '').trim().toLowerCase();
    if (c) {
        if (c === 'read' || c === 'read_file' || c === 'view') { return 'read'; }
        if (c === 'exec' || c === 'bash' || c === 'cmd' || c === 'bash/cmd' || c === 'run_command' || c === 'shell' || c === 'terminal') { return 'exec'; }
        if (c === 'edit' || c === 'edit_file' || c === 'patch' || c === 'replace') { return 'edit'; }
        if (c === 'grep' || c === 'search' || c === 'ripgrep') { return 'grep'; }
        if (c === 'write' || c === 'write_file' || c === 'create') { return 'write'; }
        if (c === 'glob' || c === 'find' || c === 'find_by_name' || c === 'list_dir') { return 'glob'; }
        if (c === 'subagent' || c === 'agent' || c === 'worker' || c === 'helper' || c === 'swarm' || c === 'task' || c === 'invoke_subagent') { return 'subagent'; }
        if (c === 'mcp' || c === 'mcp_tool') { return 'mcp'; }
        if (c === 'other') { return 'other'; }
    }
    const txt = `${rawLabel || ''} ${rawCategory || ''}`.trim();
    if (!txt) { return 'other'; }
    if (/\b(?:exec|bash|cmd|command|shell|run|script|build|test|check|probe|verify)\b|命令|脚本|运行|校验|探针|测试/i.test(txt)) { return 'exec'; }
    if (/\b(?:edit|patch|modify|replace|refactor)\b|改代码|修改|更新组件/i.test(txt)) { return 'edit'; }
    if (/\b(?:grep|search)\b|搜|检索/i.test(txt)) { return 'grep'; }
    if (/\b(?:write|save|create)\b|写入|写文件/i.test(txt)) { return 'write'; }
    if (/\b(?:glob|find|path|locate|scan)\b|找路径|路径|目录扫描|扫描规则/i.test(txt)) { return 'glob'; }
    if (/\b(?:subagent|helper|worker|spawn|swarm)\b|助手|派发|子任务/i.test(txt)) { return 'subagent'; }
    if (/\b(?:mcp|board|resource)\b|进度板|扩展/i.test(txt)) { return 'mcp'; }
    if (/\b(?:read|view|open|cat|inspect|analyze)\b|读取|读文件|分析/i.test(txt)) { return 'read'; }
    return 'other';
}

export function computeToolMixStats(
    sessions: readonly SessionTreeNode[],
    requests: readonly SessionActivityRequestRow[] = [],
): SessionToolMixSummary {
    const buckets = new Map<SessionToolCategoryId, { calls: number; durations: number[] }>();
    for (const def of TOOL_CATEGORY_DEFS) {
        buckets.set(def.id, { calls: 0, durations: [] });
    }

    const recordTool = (catId: SessionToolCategoryId, ms: number | null | undefined): void => {
        const b = buckets.get(catId)!;
        b.calls += 1;
        if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) {
            b.durations.push(Math.round(ms));
        }
    };

    let ingestedFromRequests = false;
    for (const r of requests) {
        if (!r || r.isOrchestrator) { continue; }
        if (Array.isArray(r.tools) && r.tools.length > 0) {
            ingestedFromRequests = true;
            for (const tl of r.tools) {
                if (typeof tl === 'string') {
                    recordTool(classifyToolCategory(r.toolCat, tl), r.toolDurationMs);
                } else if (tl) {
                    const cat = classifyToolCategory(tl.category || r.toolCat, tl.en || tl.zh || tl.name);
                    recordTool(cat, tl.ms ?? tl.durationMs ?? r.toolDurationMs);
                }
            }
        } else if (r.tool && r.tool !== '—') {
            ingestedFromRequests = true;
            recordTool(classifyToolCategory(r.toolCat, r.tool), r.toolDurationMs);
        }
    }

    if (!ingestedFromRequests) {
        for (const s of sessions) {
            for (const tn of s?.turns ?? []) {
                for (const tl of tn?.tools ?? []) {
                    const cat = classifyToolCategory(tl.category, tl.en || tl.zh || tl.name);
                    recordTool(cat, tl.ms ?? tl.durationMs);
                }
            }
        }
    }

    const totalCalls = Array.from(buckets.values()).reduce((acc, b) => acc + b.calls, 0);
    const categories: SessionToolMixCategoryStat[] = TOOL_CATEGORY_DEFS.map(def => {
        const b = buckets.get(def.id)!;
        const exactPct = totalCalls > 0 ? (b.calls / totalCalls) * 100 : 0;
        const pct = totalCalls > 0 ? Math.round(exactPct) : 0;
        const sortedMs = [...b.durations].sort((a, c) => a - c);
        const totalMs = sortedMs.reduce((acc, v) => acc + v, 0);
        const medMs = Math.round(computeMedianNumber(sortedMs) ?? 0);
        return {
            ...def,
            calls: b.calls,
            exactPct,
            pct,
            measuredCount: sortedMs.length,
            totalMs,
            medMs,
        };
    });

    const topCategory = [...categories].sort((a, b) => (b.calls - a.calls) || (b.totalMs - a.totalMs))[0] ?? categories[0];
    return { totalCalls, categories, topCategory };
}

export function dedupeLoadedSkills(
    skills: readonly SessionLoadedSkillStat[],
    privacyMasked = false,
): SessionLoadedSkillStat[] {
    const byCanonicalKey = new Map<string, SessionLoadedSkillStat>();
    for (const sk of skills) {
        if (!sk || !sk.slug) { continue; }
        const canonical = (sk.realPath || sk.slug).trim().replace(/\\/g, '/').toLowerCase();
        const existing = byCanonicalKey.get(canonical);
        if (existing) {
            existing.calls += Math.max(0, Number(sk.calls) || 0);
            existing.tokensK = Math.max(existing.tokensK, Math.max(0, Number(sk.tokensK) || 0));
        } else {
            byCanonicalKey.set(canonical, {
                slug: sk.slug,
                realPath: sk.realPath,
                calls: Math.max(0, Number(sk.calls) || 0),
                tokensK: Math.max(0, Number(sk.tokensK) || 0),
            });
        }
    }
    return Array.from(byCanonicalKey.values())
        .sort((a, b) => (b.calls - a.calls) || (b.tokensK - a.tokensK))
        .map((sk, idx) => ({
            ...sk,
            slug: privacyMasked ? `skill-${idx + 1}` : sk.slug,
        }));
}

function formatCompactTokens(tokens: number): string {
    if (!Number.isFinite(tokens) || tokens <= 0) { return '0'; }
    if (tokens >= 1e9) { return `${(tokens / 1e9).toFixed(2)}B`; }
    if (tokens >= 1e6) { return `${(tokens / 1e6).toFixed(2)}M`; }
    if (tokens >= 1e3) { return `${(tokens / 1e3).toFixed(1)}K`; }
    return String(Math.round(tokens));
}

function formatToolDurationMs(ms: number): string {
    if (!Number.isFinite(ms) || ms <= 0) { return '0ms'; }
    if (ms < 1000) { return `${Math.round(ms)}ms`; }
    if (ms < 60_000) { return `${(ms / 1000).toFixed(1)}s`; }
    const m = Math.floor(ms / 60_000);
    const s = Math.round((ms % 60_000) / 1000);
    return `${m}m ${s}s`;
}

function parseAnchorParts(anchorDate?: string): { y: number; m: number; d: number } {
    if (typeof anchorDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(anchorDate.trim())) {
        const [ys, ms, ds] = anchorDate.trim().split('-').map(Number);
        return { y: ys, m: ms - 1, d: ds };
    }
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
}

function civilIsoAtOffset(anchor: { y: number; m: number; d: number }, daysBack: number): { iso: string; mondayDow: number } {
    const dt = new Date(anchor.y, anchor.m, anchor.d - daysBack);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const mondayDow = (dt.getDay() + 6) % 7;
    return { iso: `${yyyy}-${mm}-${dd}`, mondayDow };
}

function heatmapPatternIdForLevel(level: number): string {
    if (level >= 4) { return 'acm-pat-solid'; }
    if (level === 3) { return 'acm-pat-danger-cross'; }
    if (level === 2) { return 'acm-pat-warn-hatch'; }
    return 'acm-pat-ochre';
}

export function buildSpanAdaptiveActivityTrendHtml(
    sessions: readonly SessionTreeNode[],
    options: SessionsBentoRenderOptions = {},
): string {
    const spanOpt = options.activitySpan ?? 'auto';
    const anchor = parseAnchorParts(options.anchorDate);
    const anchorMidMs = new Date(anchor.y, anchor.m, anchor.d).getTime();
    const requests = options.requests ?? [];

    const countsByDayOff = new Map<number, number>();
    let maxObservedOff = 0;
    for (const r of requests) {
        if (!r) { continue; }
        let off = typeof r.dayOff === 'number' && Number.isFinite(r.dayOff) && r.dayOff >= 0
            ? Math.floor(r.dayOff)
            : null;
        if (off === null) {
            const ts = parseTimestampMs(r);
            if (ts !== null) {
                const dt = new Date(ts);
                const dayMid = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
                off = Math.max(0, Math.round((anchorMidMs - dayMid) / 86_400_000));
            }
        }
        if (off !== null) {
            countsByDayOff.set(off, (countsByDayOff.get(off) ?? 0) + 1);
            if (off > maxObservedOff) { maxObservedOff = off; }
        }
    }
    for (const s of sessions) {
        if (!s) { continue; }
        if (typeof s.spanDays === 'number' && Number.isFinite(s.spanDays) && s.spanDays - 1 > maxObservedOff) {
            maxObservedOff = Math.max(0, Math.round(s.spanDays) - 1);
        }
        const ts = parseTimestampMs(s);
        if (ts !== null) {
            const dt = new Date(ts);
            const dayMid = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
            const off = Math.max(0, Math.round((anchorMidMs - dayMid) / 86_400_000));
            if (!countsByDayOff.has(off) && requests.length === 0) {
                const fallbackCalls = Array.isArray(s.calls) ? s.calls.length : Math.max(1, Number(s.calls) || 1);
                countsByDayOff.set(off, (countsByDayOff.get(off) ?? 0) + fallbackCalls);
            }
            if (off > maxObservedOff) { maxObservedOff = off; }
        }
    }

    const spanDays = spanOpt === '90d'
        ? 90
        : spanOpt === '371d'
            ? 371
            : spanOpt === '540d'
                ? 540
                : Math.max(1, maxObservedOff + 1);
    const trendMode = spanDays <= 100 ? 'daily-bars' : (spanDays <= 371 ? 'calendar-heatmap' : 'weekly-bars');
    const modeLabel = trendMode === 'daily-bars'
        ? tBi('Daily Bars (<=100d)', '日柱状图 (<=100天)')
        : trendMode === 'calendar-heatmap'
            ? tBi('Calendar Heatmap (101–371d)', '日历热力图 (101–371天)')
            : tBi('Weekly Bars (>371d)', '周柱状图 (>371天)');

    const cbPatOn = Boolean(options.a11yPatternOverlay);
    const tex = Boolean(options.useTextures || cbPatOn);
    let chartHtml = '';

    if (trendMode === 'daily-bars') {
        const barDaysCount = Math.min(100, Math.max(1, spanDays));
        const dayItems: Array<{ off: number; iso: string; v: number }> = [];
        for (let i = 0; i < barDaysCount; i++) {
            const off = barDaysCount - 1 - i;
            const civ = civilIsoAtOffset(anchor, off);
            dayItems.push({ off, iso: civ.iso, v: countsByDayOff.get(off) ?? 0 });
        }
        const maxV = Math.max(1, ...dayItems.map(x => x.v));
        const padL = 8;
        const padR = 8;
        const padT = 8;
        const padB = 4;
        const H = 76;
        const strokeW = 0.5;
        const minGapVb = 1.65;
        const W = Math.max(360, Math.ceil(padL + padR + dayItems.length * 3.44));
        const pW = W - padL - padR;
        const pH = H - padT - padB;
        const slotW = pW / dayItems.length;
        const bw = Math.min(7.5, Math.max(1.2, Number(Math.min(slotW * 0.52, slotW - strokeW - minGapVb).toFixed(3))));
        const fillAttr = tex ? 'url(#acm-pat-solid)' : 'var(--c1)';
        let rects = `<line x1="${padL}" y1="${padT + pH}" x2="${W - padR}" y2="${padT + pH}" stroke="var(--ed-control-border)" stroke-width="1"></line>`;
        for (let i = 0; i < dayItems.length; i++) {
            const v = dayItems[i].v;
            if (v <= 0) { continue; }
            const bh = Math.max(2, (v / maxV) * (pH - 2));
            const bx = padL + i * slotW + (slotW - bw) / 2;
            const by = padT + pH - bh;
            rects += `<rect data-adaptive-bar="${i}" data-day-calls="${v}" x="${bx.toFixed(3)}" y="${by.toFixed(2)}" width="${bw.toFixed(3)}" height="${bh.toFixed(2)}" rx="1" fill="${fillAttr}" stroke="var(--c1)" stroke-width="${strokeW}"><title>${esc(`${dayItems[i].iso}: ${v}`)}</title></rect>`;
        }
        chartHtml = `<div class="space-y-1">
            <svg viewBox="0 0 ${W} ${H}" data-daily-bar-slots="${dayItems.length}" class="w-full h-auto block" role="img" aria-label="${esc(tBi('Span-adaptive daily activity bar chart', '跨度自适应日活跃柱状图'))}">${rects}</svg>
            <div class="flex items-center justify-between text-xs tnum px-1" style="color:var(--ed-ink-muted);"><span>${esc(dayItems[0].iso.slice(5))}</span><span>${esc(dayItems[dayItems.length - 1].iso.slice(5))}</span></div>
        </div>`;
    } else if (trendMode === 'calendar-heatmap') {
        const calDaysCount = Math.min(371, Math.max(101, spanDays));
        const calItems: Array<{ off: number; iso: string; dow: number; v: number }> = [];
        for (let i = 0; i < calDaysCount; i++) {
            const off = calDaysCount - 1 - i;
            const civ = civilIsoAtOffset(anchor, off);
            calItems.push({ off, iso: civ.iso, dow: civ.mondayDow, v: countsByDayOff.get(off) ?? 0 });
        }
        const nonZero = calItems.map(x => x.v).filter(v => v > 0).sort((a, b) => a - b);
        const q1 = nonZero[Math.floor(nonZero.length * 0.25)] || 1;
        const q2 = nonZero[Math.floor(nonZero.length * 0.50)] || 2;
        const q3 = nonZero[Math.floor(nonZero.length * 0.75)] || 3;
        const leadPad = calItems.length > 0 ? calItems[0].dow : 0;
        const numWeeks = Math.ceil((leadPad + calItems.length) / 7);
        let colsHtml = '';
        for (let w = 0; w < numWeeks; w++) {
            let cells = '';
            for (let dow = 0; dow < 7; dow++) {
                const idx = w * 7 + dow - leadPad;
                if (idx < 0 || idx >= calItems.length) {
                    cells += `<div aria-hidden="true" data-adaptive-cal-pad="1" class="w-2.5 h-2.5 rounded-[1.5px] shrink-0 pointer-events-none" style="opacity:0;"></div>`;
                    continue;
                }
                const item = calItems[idx];
                const v = item.v;
                const lvl = v <= 0 ? 0 : v <= q1 ? 1 : v <= q2 ? 2 : v <= q3 ? 3 : 4;
                const patId = heatmapPatternIdForLevel(lvl);
                const bg = (cbPatOn && lvl > 0) ? 'background:var(--ed-surface);' : `background:var(--h${lvl});`;
                const bd = lvl > 0 ? 'border:1px solid var(--h-stroke);' : 'border:1px dashed var(--ed-control-border);';
                const inner = (cbPatOn && lvl > 0)
                    ? `<svg width="100%" height="100%" class="block w-full h-full pointer-events-none" aria-hidden="true"><rect width="100%" height="100%" fill="url(#${patId})"/></svg>`
                    : '';
                cells += `<div data-adaptive-cal-lvl="${lvl}" data-dow="${item.dow}" class="w-2.5 h-2.5 rounded-[1.5px] shrink-0 overflow-hidden" style="${bg}${bd}" role="img" aria-label="${esc(`${item.iso}: ${v}`)}">${inner}</div>`;
            }
            colsHtml += `<div class="flex flex-col gap-[1.5px] shrink-0">${cells}</div>`;
        }
        chartHtml = `<div class="overflow-x-auto py-1"><div class="flex gap-[1.5px]" data-cal-cols="${numWeeks}">${colsHtml}</div></div>`;
    } else {
        const totalWeeks = Math.max(54, Math.ceil(spanDays / 7));
        const weekVals: number[] = [];
        for (let w = 0; w < totalWeeks; w++) {
            const weeksBack = totalWeeks - 1 - w;
            const offLo = weeksBack * 7;
            const offHi = Math.min(spanDays - 1, offLo + 6);
            let sumW = 0;
            for (let off = offLo; off <= offHi; off++) {
                sumW += countsByDayOff.get(off) ?? 0;
            }
            weekVals.push(sumW);
        }
        const maxW = Math.max(1, ...weekVals);
        const padL = 8;
        const padR = 8;
        const padT = 8;
        const padB = 4;
        const H = 76;
        const strokeW = 0.5;
        const minGapVb = 1.65;
        const W = Math.max(360, Math.ceil(padL + padR + weekVals.length * 3.44));
        const pW = W - padL - padR;
        const pH = H - padT - padB;
        const slotW = pW / weekVals.length;
        const bw = Math.min(7.5, Math.max(1.2, Number(Math.min(slotW * 0.52, slotW - strokeW - minGapVb).toFixed(3))));
        const fillAttr = tex ? 'url(#acm-pat-sage)' : 'var(--c2)';
        let rects = `<line x1="${padL}" y1="${padT + pH}" x2="${W - padR}" y2="${padT + pH}" stroke="var(--ed-control-border)" stroke-width="1"></line>`;
        for (let i = 0; i < weekVals.length; i++) {
            const v = weekVals[i];
            if (v <= 0) { continue; }
            const bh = Math.max(2, (v / maxW) * (pH - 2));
            const bx = padL + i * slotW + (slotW - bw) / 2;
            const by = padT + pH - bh;
            const wLbl = i === weekVals.length - 1 ? tBi('Now', '本周') : `W-${weekVals.length - 1 - i}`;
            rects += `<rect data-adaptive-week-bar="${i}" data-week-calls="${v}" x="${bx.toFixed(3)}" y="${by.toFixed(2)}" width="${bw.toFixed(3)}" height="${bh.toFixed(2)}" rx="1" fill="${fillAttr}" stroke="var(--c2)" stroke-width="${strokeW}"><title>${esc(`${wLbl}: ${v}`)}</title></rect>`;
        }
        chartHtml = `<div class="space-y-1">
            <div class="overflow-x-auto max-w-full"><svg viewBox="0 0 ${W} ${H}" data-weekly-bar-slots="${totalWeeks}" class="w-full h-auto block" role="img" aria-label="${esc(tBi('Span-adaptive weekly activity bar chart', '跨度自适应周聚合柱状图'))}">${rects}</svg></div>
            <div class="flex items-center justify-between text-xs tnum px-1" style="color:var(--ed-ink-muted);"><span>W-${totalWeeks - 1}</span><span>${esc(tBi('Now', '本周'))}</span></div>
        </div>`;
    }

    return `<div class="card-2 p-3 space-y-2" data-adaptive-activity-card="true" data-trend-mode="${trendMode}" data-span-days="${spanDays}">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex flex-wrap items-center gap-1.5"><span class="font-semibold">${esc(tBi('Span-Adaptive Activity Trend', '自适应跨度活跃趋势'))}</span><span class="px-1.5 py-0.5 rounded border tnum" style="background:var(--ed-surface);border-color:var(--ed-control-border);color:var(--ed-ink-secondary);">${esc(modeLabel)}</span></div>
            <div class="btn-seg" role="group" aria-label="${esc(tBi('Activity trend time span', '活跃趋势时间跨度'))}">
                <button type="button" data-sess-span="auto" aria-pressed="${spanOpt === 'auto'}">${esc(tBi('Auto', '自动'))}</button>
                <button type="button" data-sess-span="90d" aria-pressed="${spanOpt === '90d'}">${esc(tBi('<=100d', '<=100天'))}</button>
                <button type="button" data-sess-span="371d" aria-pressed="${spanOpt === '371d'}">${esc(tBi('101–371d', '101–371天'))}</button>
                <button type="button" data-sess-span="540d" aria-pressed="${spanOpt === '540d'}">${esc(tBi('>371d', '>371天'))}</button>
            </div>
        </div>
        ${chartHtml}
    </div>`;
}

export function buildSessionsActivityBentoHtml(
    sessions: readonly SessionTreeNode[],
    options: SessionsBentoRenderOptions = {},
): string {
    const currencyCfg = resolveCurrencyConfig(options.displayCurrency);
    const mask = Boolean(options.privacyMasked);
    const isTech = options.copyRegister === 'technical';
    const cbPatOn = Boolean(options.a11yPatternOverlay);
    const tex = Boolean(options.useTextures || cbPatOn);
    const includeCache = options.bentoIncludeCache !== false;
    const shapeMetric = options.histogramMetric ?? 'messages';
    const requests = options.requests ?? [];

    const actStats = computeSessionsActivityStats(sessions, requests);
    const toolMix = computeToolMixStats(sessions, requests);
    const histMap = computeSessionDepthHistogram(sessions, actStats, requests);
    const shapeData = histMap[shapeMetric];

    // Compute 6 canonical KPIs
    const sortedBilledTok = sessions
        .map(s => Math.max(0, Number(s?.billedTokensK) || 0) * 1000)
        .sort((a, b) => a - b);
    const medSessTok = computeMedianNumber(sortedBilledTok) ?? 0;
    const p90Idx = sortedBilledTok.length > 0
        ? Math.min(sortedBilledTok.length - 1, Math.max(0, Math.ceil(sortedBilledTok.length * 0.9) - 1))
        : 0;
    const p90SessTok = sortedBilledTok.length > 0 ? sortedBilledTok[p90Idx] : 0;

    let inNew = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    let outTok = 0;
    let effUsd = 0;
    let listUsd = 0;
    let hasPriced = false;
    let hasUnpriced = false;
    let eligPrompt = 0;
    let eligCr = 0;

    if (requests.length > 0) {
        for (const r of requests) {
            if (!r) { continue; }
            const rIn = Math.max(0, Math.floor(Number(r.inNew) || 0));
            const rCr = Math.max(0, Math.floor(Number(r.cacheRead) || 0));
            const rCw = Math.max(
                Math.max(0, Math.floor(Number(r.cacheWrite) || 0)),
                Math.max(0, Math.floor(Number(r.cacheWrite5m) || 0)) + Math.max(0, Math.floor(Number(r.cacheWrite1h) || 0)),
            );
            const rOut = Math.max(0, Math.floor(Number(r.out) || 0));
            inNew += rIn;
            cacheRead += rCr;
            cacheWrite += rCw;
            outTok += rOut;
            if (r.cacheEligible !== false) {
                eligPrompt += rIn + rCr + rCw;
                eligCr += rCr;
            }
            if (r.unpriced) {
                hasUnpriced = true;
            }
            if (typeof r.costUsd === 'number' && Number.isFinite(r.costUsd)) {
                hasPriced = true;
                effUsd += r.costUsd;
                listUsd += typeof r.listCostUsd === 'number' && Number.isFinite(r.listCostUsd) ? r.listCostUsd : r.costUsd;
            }
        }
    } else {
        for (const s of sessions) {
            if (!s) { continue; }
            const totTok = Math.max(0, (Number(s.billedTokensK) || 0) * 1000);
            const hitFrac = (s.cacheTelemetryAvailable !== false && typeof s.cacheHit === 'number' && Number.isFinite(s.cacheHit))
                ? Math.max(0, Math.min(1, s.cacheHit / 100))
                : 0;
            const crPart = Math.round(totTok * hitFrac);
            cacheRead += crPart;
            inNew += Math.max(0, totTok - crPart);
            if (s.cacheTelemetryAvailable !== false && typeof s.cacheHit === 'number' && Number.isFinite(s.cacheHit)) {
                eligPrompt += totTok;
                eligCr += crPart;
            }
            if ((s.unpricedCalls ?? 0) > 0) {
                hasUnpriced = true;
            }
            if (typeof s.selfCostUsd === 'number' && Number.isFinite(s.selfCostUsd)) {
                hasPriced = true;
                effUsd += s.selfCostUsd;
                listUsd += s.selfCostUsd * (hitFrac > 0 ? (1 + hitFrac * 0.45) : 1);
            }
        }
    }

    const inclCacheTok = inNew + cacheRead + cacheWrite + outTok;
    const exclCacheTok = inNew + cacheWrite + outTok;
    const shownTok = includeCache ? inclCacheTok : exclCacheTok;

    const isZeroSessions = sessions.length === 0 && requests.length === 0;
    const spendDisp = isZeroSessions
        ? formatCurrencyAmount(0, currencyCfg, { mode: 'standard' })
        : (!hasPriced && hasUnpriced)
            ? tBi('Unpriced', '未定价')
            : (!hasPriced ? '—' : `${formatCurrencyAmount(effUsd, currencyCfg, { mode: 'standard' })}${hasUnpriced ? '+' : ''}`);

    const isSurcharge = hasPriced && effUsd > listUsd + 1e-12 && listUsd > 0;
    const surchargePctStr = isSurcharge ? (((effUsd - listUsd) / listUsd) * 100).toFixed(1) : '0.0';
    const savedUsd = hasPriced && listUsd > effUsd + 1e-12 ? (listUsd - effUsd) : 0;
    const savedPctStr = hasPriced && listUsd > 0 && savedUsd > 1e-12 ? ((savedUsd / listUsd) * 100).toFixed(1) : '0.0';
    const savedLineText = isZeroSessions
        ? tBi(`Cache saved ${formatCurrencyAmount(0, currencyCfg)}`, `缓存净省 ${formatCurrencyAmount(0, currencyCfg)}`)
        : !hasPriced
            ? '—'
            : isSurcharge
                ? tBi(`Net cache write +${surchargePctStr}%`, `缓存写入净投入 +${surchargePctStr}%`)
                : tBi(`Cache saved ${formatCurrencyAmount(savedUsd, currencyCfg)} (${savedPctStr}%)`, `缓存净省 ${formatCurrencyAmount(savedUsd, currencyCfg)} (${savedPctStr}%)`);
    const savedLineTone = isSurcharge ? 'var(--ed-warn-text)' : (hasPriced ? 'var(--ed-good-text)' : 'var(--ed-ink-muted)');
    const reuseDisp = eligPrompt > 0 ? `${((eligCr / eligPrompt) * 100).toFixed(1)}%` : '—';

    const kpiGridHtml = `<div data-bento-kpi-grid="6" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 vp-grid-kpi text-xs tnum">
        <div data-bento-kpi="sessions" class="card-2 p-2.5"><div style="color:var(--ed-ink-muted);">${esc(tBi('Total Sessions', '会话总数'))}</div><strong class="text-base">${actStats.sessionCount}</strong><div style="color:var(--ed-ink-muted);">${esc(tBi(`Median ${formatCompactTokens(medSessTok)} · P90 ${formatCompactTokens(p90SessTok)}`, `中位 ${formatCompactTokens(medSessTok)} · P90 ${formatCompactTokens(p90SessTok)}`))}</div></div>
        <div data-bento-kpi="tokens" class="card-2 p-2.5"><div class="flex items-center justify-between gap-1" style="color:var(--ed-ink-muted);"><span>${esc(isTech ? tBi('Total Tokens', '总累计 Token') : tBi('Total Volume', '总累计词元'))}</span><button type="button" data-bento-cache-tog="true" class="underline cursor-pointer" style="color:var(--ed-ink-secondary);">${esc(includeCache ? tBi('Incl. cache', '含缓存') : tBi('Excl. cache', '不含缓存'))}</button></div><strong class="text-base">${esc(formatCompactTokens(shownTok))}</strong><div style="color:var(--ed-ink-muted);">${esc(includeCache ? tBi(`Excl. cache ${formatCompactTokens(exclCacheTok)}`, `不含缓存 ${formatCompactTokens(exclCacheTok)}`) : tBi(`Incl. cache ${formatCompactTokens(inclCacheTok)}`, `含缓存 ${formatCompactTokens(inclCacheTok)}`))}</div></div>
        <div data-bento-kpi="spend" class="card-2 p-2.5"><div style="color:var(--ed-ink-muted);">${esc(tBi('Total Est. Spend (1×)', '总参考花费 (1×)'))}</div><strong class="text-base">${esc(spendDisp)}</strong><div style="color:${savedLineTone};">${esc(savedLineText)}</div></div>
        <div data-bento-kpi="cache" class="card-2 p-2.5"><div style="color:var(--ed-ink-muted);">${esc(tBi('Overall Cache Reuse', '整体缓存复用率'))}</div><strong class="text-base" style="color:${reuseDisp === '—' ? 'var(--ed-ink-muted)' : 'var(--ed-good-text)'};">${esc(reuseDisp)}</strong><div style="color:var(--ed-ink-muted);">${esc(isZeroSessions ? tBi('No samples', '暂无样本') : tBi('Warm prefix reuse', '前缀缓存复用'))}</div></div>
        <div data-bento-kpi="focus" class="card-2 p-2.5"><div style="color:var(--ed-ink-muted);">${esc(tBi('Active Focus Time', '实际专注时长'))}</div><strong class="text-base">${esc(actStats.focusLabel)}</strong><div style="color:var(--ed-ink-muted);">${esc(tBi(`Med ${actStats.medTurns}t · gaps <5m`, `中位 ${actStats.medTurns} 轮 · 间隔<5m`))}</div></div>
        <div data-bento-kpi="workspaces" class="card-2 p-2.5"><div style="color:var(--ed-ink-muted);">${esc(tBi('Active Workspaces', '活跃工作区数'))}</div><strong class="text-base">${actStats.workspaceCount}</strong><div style="color:var(--ed-ink-muted);">${esc(tBi(`Helpers ${actStats.helperOffloadPct.toFixed(1)}%`, `子助手分担 ${actStats.helperOffloadPct.toFixed(1)}%`))}</div></div>
    </div>`;

    if (isZeroSessions) {
        return `<section class="sessions-bento space-y-3" data-sessions-bento="true">
            <div class="conclusion-bar flex flex-wrap items-center justify-between gap-2 text-xs">
                <span><strong>${esc(tBi('Takeaway: ', '结论：'))}</strong>${esc(tBi('No conversation history in 0-session empty state (all 6 headline metrics honestly show zero).', '当前暂无会话历史记录（下方 6 项核心指标均诚实归零）。'))}</span>
            </div>
            ${kpiGridHtml}
        </section>`;
    }

    // 7x24 Weekday x Local-Hour Matrix
    const matrixCounts: number[][] = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    let matrixMax = 0;
    let peakDow = 0;
    let peakHour = 0;
    for (const r of requests) {
        if (!r) { continue; }
        let dow = typeof r.weekday === 'number' && r.weekday >= 0 && r.weekday <= 6 ? r.weekday : null;
        let hr = typeof r.hour === 'number' && r.hour >= 0 && r.hour <= 23 ? r.hour : null;
        if (dow === null || hr === null) {
            const ts = parseTimestampMs(r);
            if (ts !== null) {
                const dt = new Date(ts);
                dow = (dt.getDay() + 6) % 7;
                hr = dt.getHours();
            }
        }
        if (dow !== null && hr !== null) {
            matrixCounts[dow][hr] += 1;
            if (matrixCounts[dow][hr] > matrixMax) {
                matrixMax = matrixCounts[dow][hr];
                peakDow = dow;
                peakHour = hr;
            }
        }
    }
    if (matrixMax === 0) {
        for (const s of sessions) {
            const ts = parseTimestampMs(s);
            if (ts !== null) {
                const dt = new Date(ts);
                const dow = (dt.getDay() + 6) % 7;
                const hr = dt.getHours();
                matrixCounts[dow][hr] += 1;
                if (matrixCounts[dow][hr] > matrixMax) {
                    matrixMax = matrixCounts[dow][hr];
                    peakDow = dow;
                    peakHour = hr;
                }
            }
        }
    }

    const lang = getLanguage();
    const isZh = lang === 'zh';
    const daysShort = isZh ? ['一', '二', '三', '四', '五', '六', '日'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const daysFull = isZh
        ? ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日']
        : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

    let heatCells = '';
    for (let r = 0; r < 7; r++) {
        heatCells += `<div class="text-xs tnum flex items-center" aria-label="${esc(daysFull[r])}" style="color:var(--ed-ink-muted);">${esc(daysShort[r])}</div>`;
        for (let c = 0; c < 24; c++) {
            const cnt = matrixCounts[r][c];
            const ratio = matrixMax > 0 ? cnt / matrixMax : 0;
            const lvl = cnt <= 0 ? 0 : ratio <= 0.25 ? 1 : ratio <= 0.50 ? 2 : ratio <= 0.75 ? 3 : 4;
            const patId = heatmapPatternIdForLevel(lvl);
            const bgStyle = (cbPatOn && lvl > 0) ? 'background:var(--ed-surface);' : `background:var(--h${lvl});`;
            const borderStyle = lvl > 0 ? 'border:1px solid var(--h-stroke);' : 'border:1px dashed var(--ed-control-border);';
            const innerHtml = (cbPatOn && lvl > 0)
                ? `<svg width="100%" height="100%" class="block w-full h-full pointer-events-none" aria-hidden="true"><rect width="100%" height="100%" fill="url(#${patId})"/></svg>`
                : '';
            const hrStr = `${String(c).padStart(2, '0')}:00`;
            heatCells += `<div class="h-3.5 rounded-[2px] flex items-center justify-center overflow-hidden" data-bento-heat-lvl="${lvl}" data-dow="${r}" data-hour="${c}" style="${bgStyle}${borderStyle}" role="img" aria-label="${esc(`${daysFull[r]} ${hrStr} — ${tBi('Activity level', '活跃等级')} ${lvl} (${cnt})`)}">${innerHtml}</div>`;
        }
    }

    const peakLabel = matrixMax > 0
        ? tBi(`Peak: ${daysFull[peakDow]} ${String(peakHour).padStart(2, '0')}:00`, `峰值：${daysFull[peakDow]} ${String(peakHour).padStart(2, '0')}:00`)
        : '—';

    // Session Depth Histogram HTML
    const sMax = Math.max(1, ...shapeData.vals);
    const histBarsHtml = shapeData.vals.map((v, i) => {
        const isPeak = i === shapeData.peak;
        const barPct = v > 0 ? Math.max(8, Math.round((v / sMax) * 74)) : 0;
        return `<div class="flex-1 flex flex-col items-center gap-1 h-full justify-end" data-hist-bin="${i}" data-hist-count="${v}">
            <span class="text-xs tnum" style="color:${isPeak ? 'var(--ed-ink)' : 'var(--ed-ink-muted)'};font-weight:${isPeak ? '700' : '400'};">${v}</span>
            <div class="w-full rounded-t" style="max-width:26px;height:${barPct}%;background:${isPeak ? 'var(--ed-chrome-fill)' : 'var(--ed-surface)'};border:1px solid var(--ed-control-border);"></div>
            <span class="text-xs tnum" style="color:var(--ed-ink-muted);">${esc(shapeData.labels[i])}</span>
        </div>`;
    }).join('');

    // 16-Week Tool Volume & Median Duration Evolution + Top Loaded Skills
    const wkVol = (options.weeklyToolVolume && options.weeklyToolVolume.length >= 2)
        ? [...options.weeklyToolVolume].slice(-16)
        : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, toolMix.totalCalls];
    const wkDur = (options.weeklyToolMedianMs && options.weeklyToolMedianMs.length >= 2)
        ? [...options.weeklyToolMedianMs].slice(-16)
        : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, toolMix.topCategory.medMs];
    const maxWkVol = Math.max(1, ...wkVol);
    const maxWkDur = Math.max(1, ...wkDur);
    const stepXVol = wkVol.length > 1 ? 300 / (wkVol.length - 1) : 0;
    const stepXDur = wkDur.length > 1 ? 300 / (wkDur.length - 1) : 0;
    const wkPts = wkVol.map((v, i) => ({ x: 28 + i * stepXVol, y: 92 - (Math.max(0, v) / maxWkVol) * 72 }));
    const durPts = wkDur.map((v, i) => ({ x: 28 + i * stepXDur, y: 92 - (Math.max(0, v) / maxWkDur) * 68 }));
    const wkFc = fritschCarlsonPath(wkPts, 92);
    const durFc = fritschCarlsonPath(durPts, 92);

    const dedupedSkills = dedupeLoadedSkills(options.loadedSkills ?? [], mask).slice(0, 5);
    const skillsHtml = dedupedSkills.length > 0
        ? dedupedSkills.map(sk => `<span class="px-2 py-0.5 rounded border mono" data-loaded-skill="${esc(sk.slug)}" style="background:var(--ed-surface);border-color:var(--ed-control-border);">${esc(sk.slug)} · <strong>${sk.calls}×</strong> (${sk.tokensK.toFixed(1)}K)</span>`).join('')
        : `<span style="color:var(--ed-ink-muted);">${esc(tBi('No on-demand skills recorded yet', '暂未记录按需技能加载'))}</span>`;

    // 9-Category Tool Mix SVG + Cumulative & Median Latency Cards
    const toolSegments = layoutGappedSvgSegments(
        toolMix.categories.map(tc => ({
            tc,
            weight: tc.calls > 0 ? tc.exactPct : 0,
            fill: tex ? `url(#${tc.patternId})` : tc.color,
            stroke: tc.color,
            strokeW: 0.6,
        })),
        300,
        1.6,
    );
    const toolBarRects = toolSegments.map(sg => {
        const tc = sg.tc;
        const lbl = isTech ? tBi(tc.techLabelEn, tc.techLabelZh) : tBi(tc.labelEn, tc.labelZh);
        const durTip = tc.measuredCount > 0
            ? `${tBi('Total', '累计')} ${formatToolDurationMs(tc.totalMs)} · ${tBi('Med', '中位')} ${formatToolDurationMs(tc.medMs)}`
            : '—';
        return `<rect x="${sg.x.toFixed(2)}" y="0" width="${sg.w.toFixed(2)}" height="11" fill="${sg.fill}" stroke="${sg.stroke}" stroke-width="${sg.strokeW}"><title>${esc(`${lbl} ${tc.pct}% (${durTip})`)}</title></rect>`;
    }).join('');

    const toolCardsHtml = toolMix.categories.map(tc => {
        const lbl = isTech ? tBi(tc.techLabelEn, tc.techLabelZh) : tBi(tc.labelEn, tc.labelZh);
        const durStr = (tc.calls === 0 || tc.measuredCount === 0)
            ? '—'
            : `${tBi('Total', '累计')} ${formatToolDurationMs(tc.totalMs)} · ${tBi('Med', '中位')} ${formatToolDurationMs(tc.medMs)}`;
        const isTop = tc.id === toolMix.topCategory.id && tc.calls > 0;
        return `<div data-tool-cat="${esc(tc.id)}" class="flex flex-wrap items-center justify-between gap-1 px-2 py-1 rounded border" style="background:var(--ed-surface);border-color:${isTop ? 'var(--ed-chrome-fill)' : 'var(--ed-control-border)'};"><span class="flex items-center gap-1.5 min-w-0"><span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${tc.color};"></span><span class="truncate">${esc(lbl)}</span></span><span class="shrink-0"><strong>${tc.pct}%</strong> <span style="color:var(--ed-ink-muted);">· ${esc(durStr)}</span></span></div>`;
    }).join('');

    return `<section class="sessions-bento space-y-3" data-sessions-bento="true">
        ${kpiGridHtml}
        ${buildSpanAdaptiveActivityTrendHtml(sessions, options)}
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 vp-grid-2">
            <div class="card-2 p-3 space-y-2" data-bento-7x24="true">
                <div class="flex items-center justify-between text-xs"><span class="font-semibold">${esc(tBi('7×24 Active Hours', '一周各时段活跃分布 (7×24)'))}</span><span class="tnum font-medium">${esc(peakLabel)}</span></div>
                <div class="grid gap-[2px]" style="grid-template-columns: 20px repeat(24, minmax(0, 1fr));">${heatCells}</div>
                <div class="flex justify-between text-xs tnum pl-5" style="color:var(--ed-ink-muted);"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
            </div>
            <div class="card-2 p-3 space-y-2" data-sess-histogram-card="true" data-hist-total="${shapeData.total}">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-semibold">${esc(tBi(`Session Depth Histogram (${shapeData.total} sessions)`, `会话深度分布直方图 (共 ${shapeData.total} 个会话)`))}</span>
                    <div class="btn-seg" role="group" aria-label="${esc(tBi('Session histogram dimension', '会话直方图维度'))}">
                        <button type="button" data-shape="messages" aria-pressed="${shapeMetric === 'messages'}">${esc(tBi('Turns', '轮次'))}</button>
                        <button type="button" data-shape="length" aria-pressed="${shapeMetric === 'length'}">${esc(tBi('Focus Time', '专注时长'))}</button>
                        <button type="button" data-shape="tools" aria-pressed="${shapeMetric === 'tools'}">${esc(tBi('Tools', '工具数'))}</button>
                    </div>
                </div>
                <div class="h-28 flex items-end gap-2 pt-3">${histBarsHtml}</div>
            </div>
            <div class="card-2 p-3 space-y-2" data-bento-16w-tools="true">
                <div class="flex items-center justify-between text-xs"><span class="font-semibold">${esc(tBi('16-Week Tool Volume & Median Latency', '16 周工具调用量与中位耗时趋势'))}</span></div>
                <svg viewBox="0 0 356 96" class="w-full h-auto block" role="img" aria-label="${esc(tBi('16-week tool volume and duration chart', '16 周工具调用与耗时双曲线'))}">
                    <line x1="24" y1="92" x2="336" y2="92" stroke="var(--ed-border)"></line>
                    ${wkFc.area ? `<path d="${wkFc.area}" fill="var(--c1)" fill-opacity="0.15"></path>` : ''}
                    ${wkFc.line ? `<path d="${wkFc.line}" fill="none" stroke="var(--c1)" stroke-width="2"></path>` : ''}
                    ${durFc.line ? `<path d="${durFc.line}" fill="none" stroke="var(--c3)" stroke-width="1.6" stroke-dasharray="4 2"></path>` : ''}
                </svg>
                <div class="flex items-center justify-between gap-2 text-xs tnum" style="color:var(--ed-ink-muted);">
                    <span>W-${wkVol.length - 1}</span>
                    <span class="text-center">${esc(tBi('Solid: Calls · Dashed: Median ms', '实线：调用量 · 虚线：中位毫秒'))}</span>
                    <span>${esc(tBi('Now', '本周'))}</span>
                </div>
                <div class="pt-2 border-t space-y-1 text-xs tnum" style="border-color:var(--ed-border);" data-top-loaded-skills="true">
                    <div class="flex items-center justify-between"><span class="font-semibold">${esc(tBi('Top On-Demand Loaded Skills', '高频按需加载技能排行'))}</span><span style="color:var(--ed-ink-muted);">${esc(isTech ? tBi('realpath dedup', 'realpath 软链去重') : tBi('Deduplicated paths', '按真实路径去重'))}</span></div>
                    <div class="flex flex-wrap gap-1.5">${skillsHtml}</div>
                </div>
            </div>
            <div class="card-2 p-3 space-y-2.5" data-bento-tool-mix="true">
                <div class="flex items-center justify-between text-xs"><span class="font-semibold">${esc(tBi('9-Category Tool Mix, Cumulative & Median Latency', '9 类工具调用构成与累计/中位耗时'))}</span><span class="tnum" style="color:var(--ed-ink-muted);">${toolMix.totalCalls.toLocaleString()} ${esc(tBi('calls', '次调用'))}</span></div>
                <svg viewBox="0 0 300 11" preserveAspectRatio="none" class="w-full block rounded-sm" style="height:11px;border:1px solid var(--ed-control-border);" role="img" aria-label="${esc(tBi('9-category tool mix bar', '9 类工具占比条'))}">${toolBarRects}</svg>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs tnum">${toolCardsHtml}</div>
            </div>
        </div>
    </section>`;
}

export function buildSessionsV2TreeHtml(
    sessions: readonly SessionTreeNode[],
    options: ChatHistoryRenderOptions = {},
): string {
    if (!Array.isArray(sessions) || sessions.length === 0) {
        return '';
    }
    const currencyCfg = resolveCurrencyConfig(options.displayCurrency);
    const mask = Boolean(options.privacyMasked);
    const isTech = options.copyRegister === 'technical';
    const rollupOn = options.rollup !== false;
    const expanded = options.treeExpanded !== false;
    const reqs = options.v2Requests ?? [];
    const nodeIds = new Set(sessions.map(s => s.id));
    const roots = sessions.filter(s => {
        const pid = resolveNodeParentId(s);
        return !pid || !nodeIds.has(pid);
    });
    const visited = new Set<string>();

    const renderNode = (node: SessionTreeNode, depth: number, idxHint: number): string => {
        if (!node || visited.has(node.id) || depth > MAX_SESSION_TREE_DEPTH) {
            return '';
        }
        visited.add(node.id);
        const kids = sessions.filter(c => !visited.has(c.id) && resolveNodeParentId(c) === node.id);
        const subRollup = rollupSessionSubtreeMetrics(node, sessions, reqs);
        const showRollup = subRollup.descendants.length > 0 && rollupOn;
        const selfCalls = Array.isArray(node.calls) ? node.calls.length : (Number(node.calls) || 0);
        const dispCalls = showRollup ? subRollup.calls : selfCalls;
        const dispBilledK = showRollup ? subRollup.billedTokensK : (Number(node.billedTokensK) || 0);
        const dispBilledStr = dispBilledK >= 1000 ? `${(dispBilledK / 1000).toFixed(2)}M` : `${dispBilledK.toFixed(0)}K`;
        const dispCost = showRollup
            ? `${formatCurrencyAmount(subRollup.costUsd, currencyCfg, { mode: 'standard' })}${subRollup.unpricedCalls > 0 ? '+' : ''}`
            : (typeof node.selfCostUsd === 'number' && Number.isFinite(node.selfCostUsd)
                ? `${formatCurrencyAmount(node.selfCostUsd, currencyCfg, { mode: 'standard' })}${(node.unpricedCalls ?? 0) > 0 ? '+' : ''}`
                : '—');
        // STRICT SINGLE-WINDOW INVARIANT: Window Fill % uses ONLY node.usedK / node.capK!
        const cap = Math.max(1, Number(node.capK) || 512);
        const usedK = Math.max(0, Number(node.usedK) || 0);
        const rawPct = (usedK / cap) * 100;
        const pctDisp = rawPct >= 100 ? rawPct.toFixed(1) : String(Math.round(rawPct));
        const pctTone = rawPct >= 85 ? 'var(--ed-danger-text)' : rawPct >= 65 ? 'var(--ed-warn-text)' : 'var(--ed-ink)';
        const safeTitle = mask ? redactPrivacyString(node.title, true, `Session #${idxHint + 1}`) : node.title;
        const optKey = `s:${idxHint + 1}`;
        const killed = isKilledWorkerNode(node);
        const stateChip = killed
            ? `<span class="text-xs px-1.5 py-0.5 rounded border" data-worker-state="killed" style="background:var(--ed-surface);border-color:var(--ed-control-border);color:var(--ed-ink-muted);">${esc(tBi('Killed · Billed kept', '已结束回收'))}</span>`
            : (node.workerState === 'waiting'
                ? `<span class="text-xs px-1.5 py-0.5 rounded" data-worker-state="waiting" style="background:var(--ed-surface);color:var(--ed-ink-secondary);">${esc(tBi('Waiting', '待命'))}</span>`
                : '');
        const partialBadge = (showRollup && subRollup.isPartialRollup)
            ? `<span class="text-xs px-1.5 py-0.5 rounded" data-partial-rollup="true" style="background:var(--ed-warn-soft);color:var(--ed-warn-text);">${esc(tBi('~Partial Roll-up', '~部分汇总'))}</span>`
            : '';
        const cacheStr = (node.cacheTelemetryAvailable !== false && typeof node.cacheHit === 'number' && Number.isFinite(node.cacheHit))
            ? `${node.cacheHit.toFixed(1)}%`
            : 'N/A';
        const indentCls = depth === 1 ? 'ml-3 sm:ml-6 pl-3 border-l' : depth >= 2 ? 'ml-6 sm:ml-12 pl-3 border-l border-dashed' : '';
        const sparkSvg = buildSessionStaircaseSparklineSvg(node, { sessionOptionKey: optKey, privacyMasked: mask });

        const rowHtml = `<div class="${indentCls}" data-session-tree-node="true" data-tree-depth="${depth}" style="border-color:var(--ed-control-border);">
            <div tabindex="0" role="button" data-open-sess="${esc(optKey)}" class="card-2 p-3 card-lift cursor-pointer flex flex-wrap items-center justify-between gap-3">
                <div class="min-w-[200px] flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${depth === 0 && subRollup.descendants.length > 0 ? `<button type="button" data-toggle-tree="true" class="btn-outline px-1.5 py-0 text-xs" aria-expanded="${expanded}">${expanded ? '▾' : '▸'} ${subRollup.descendants.length}</button>` : ''}
                        <span class="text-xs font-semibold">${esc(safeTitle)}</span>
                        ${stateChip}
                        ${partialBadge}
                        ${node.model ? `<span class="text-xs px-1.5 py-0.5 rounded mono" style="background:var(--ed-surface);border:1px solid var(--ed-border);color:var(--ed-ink-muted);">${esc(node.model)}</span>` : ''}
                        ${node.hasRewind ? `<span class="text-xs px-1.5 py-0.5 rounded font-medium" style="background:var(--ed-warn-soft);color:var(--ed-warn-text);">↺ ${esc(isTech ? tBi('Branch Rewind', 'Rewind 分支') : tBi('Rewound', '含回退记录'))}</span>` : ''}
                        ${node.hasCompaction ? `<span class="text-xs px-1.5 py-0.5 rounded font-medium" style="background:var(--ed-good-soft);color:var(--ed-good-text);">↓ ${esc(isTech ? tBi('Compacted', 'Checkpoint 压缩') : tBi('Auto-Compacted', '已自动精简'))}</span>` : ''}
                        ${rawPct >= 100 ? `<span class="hanko-alert">${esc(tBi(`Overflow ${rawPct.toFixed(1)}%`, `已超上限 ${rawPct.toFixed(1)}%`))}</span>` : ''}
                    </div>
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tnum" style="color:var(--ed-ink-muted);">
                        <span>${dispCalls} ${esc(tBi('calls', '次回复'))}</span>
                        <span>${esc(showRollup ? tBi('Subtree Billed ', '递归计费合计 ') : tBi('Billed Volume ', '累计计费用量 '))}<strong style="color:var(--ed-ink);">${esc(dispBilledStr)}</strong></span>
                        <span data-single-window-fill="${pctDisp}">${esc(tBi('Window Fill ', '单窗口占比 '))}<strong style="color:${pctTone};">${esc(pctDisp)}% (${usedK.toFixed(0)}K/${cap}K)</strong></span>
                        <span>${esc(tBi('Cache ', '复用 '))}${esc(cacheStr)}</span>
                        <span>${esc(showRollup ? tBi('Total Cost ', '合计花费 ') : tBi('Cost ', '花费 '))}<strong style="color:var(--ed-ink);">${esc(dispCost)}</strong></span>
                    </div>
                </div>
                <div class="flex items-center gap-2.5 shrink-0">
                    ${sparkSvg}
                    <span class="text-xs font-medium underline" style="color:var(--ed-ink);">${esc(tBi('Turns →', '逐轮回看 →'))}</span>
                </div>
            </div>
        </div>`;

        const kidsHtml = (depth > 0 || expanded)
            ? kids.map((k, ki) => renderNode(k, depth + 1, idxHint * 10 + ki + 1)).join('')
            : '';
        return rowHtml + kidsHtml;
    };

    const subview = options.subview ?? 'tree';
    const topRoot = roots[0] ?? sessions[0];
    const topRollup = rollupSessionSubtreeMetrics(topRoot, sessions, reqs);
    const highestFill = [...sessions].sort((a, b) => ((b.usedK || 0) / Math.max(1, b.capK || 512)) - ((a.usedK || 0) / Math.max(1, a.capK || 512)))[0] ?? topRoot;
    const highPct = (((highestFill.usedK || 0) / Math.max(1, highestFill.capK || 512)) * 100).toFixed(1);
    const safeHighTitle = mask ? 'Session #1' : highestFill.title;
    const topRollupCostFmt = `${formatCurrencyAmount(topRollup.costUsd, currencyCfg)}${topRollup.unpricedCalls > 0 ? '+' : ''}`;
    const takeawayMsg = tBi(
        `Main chat recursively rolled up ${topRollup.descendants.length} helpers: ${(topRollup.billedTokensK / 1000).toFixed(2)}M cumulative billed tokens (${topRollupCostFmt}); highest window fill is "${safeHighTitle}" (${highPct}%).`,
        `主对话递归汇总 ${topRollup.descendants.length} 个子助手累计计费用量 ${(topRollup.billedTokensK / 1000).toFixed(2)}M、合计花费 ${topRollupCostFmt}；当前窗口水位最高对话为「${safeHighTitle}」（${highPct}%）。`,
    );

    const controlsHtml = `<div class="conclusion-bar flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="flex items-center gap-2 min-w-[200px] flex-1"><span class="w-2 h-2 rounded-full shrink-0" style="background:var(--ed-good);"></span><span><strong>${esc(tBi('Takeaway: ', '结论：'))}</strong>${esc(takeawayMsg)}</span></span>
        <button type="button" id="sessInspectBusiestBtn" class="btn-outline font-semibold shrink-0">${esc(tBi('Inspect Highest-Fill Session →', '定位最高水位对话 →'))}</button>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="btn-seg" role="group" aria-label="${esc(tBi('Sessions subview', '会话页视图'))}">
            <button type="button" data-sv="tree" aria-pressed="${subview === 'tree'}">${esc(isTech ? tBi('Session Tree', '会话树 (Session Tree)') : tBi('Conversation Tree', '会话列表树'))}</button>
            <button type="button" data-sv="bento" aria-pressed="${subview === 'bento'}">${esc(isTech ? tBi('Activity Bento', '行为洞察 (Activity Bento)') : tBi('Usage Patterns', '习惯与工具洞察'))}</button>
        </div>
        <div class="btn-seg" role="group" aria-label="${esc(tBi('Aggregation scope', '汇总范围'))}">
            <button type="button" data-rollup="1" aria-pressed="${rollupOn}">${esc(isTech ? tBi('Recursive Roll-up', '递归子图汇总 (Roll-up)') : tBi('With Parallel Helpers', '含并行助手合计'))}</button>
            <button type="button" data-rollup="0" aria-pressed="${!rollupOn}">${esc(isTech ? tBi('Self Only', '仅自身 (Self)') : tBi('This Chat Only', '仅当前对话'))}</button>
        </div>
    </div>`;

    return `<section class="sessions-v2-tree space-y-3" data-sessions-v2-tree="true">
        ${controlsHtml}
        <div class="space-y-2">${roots.map((r, ri) => renderNode(r, 0, ri)).join('')}</div>
    </section>`;
}

function synthesizeV2SessionsFromTrajectories(
    entries: readonly HistoryEntry[],
    currentUsage: ContextUsage | null,
    options?: ChatHistoryRenderOptions,
): SessionTreeNode[] {
    const topo = options?.swarmTopology;
    const overviewById = new Map((options?.swarmOverview?.members ?? []).map(m => [m.cascadeId, m]));
    return entries.map(e => {
        const tNode = topo?.nodesById.get(e.cascadeId);
        const live = overviewById.get(e.cascadeId);
        const usedK = e.isCurrentSession && currentUsage
            ? Math.max(0, (currentUsage.contextUsed || 0) / 1000)
            : (typeof live?.contextPct === 'number' ? (live.contextPct * 5.12) : 0);
        return {
            id: e.cascadeId,
            title: e.title,
            workspace: e.workspaceLabel,
            workspacePath: e.workspacePath,
            parentId: tNode?.directParentId ?? null,
            killed: Boolean(tNode?.killed || live?.killed),
            workerState: (tNode?.killed || live?.killed) ? 'killed' : undefined,
            model: e.latestGMModel || e.modelLabel,
            usedK,
            capK: 512,
            calls: e.gmCalls || Math.max(0, e.stepCount),
            billedTokensK: usedK,
            selfCostUsd: live?.directCostUsd ?? null,
            unpricedCalls: live?.unpricedCalls ?? 0,
            turnCount: Math.max(0, e.stepCount || e.gmCalls),
            createdTime: e.createdTime,
            lastModifiedTime: e.lastModifiedTime,
        };
    });
}

export function buildChatHistoryTabContent(
    trajectories: TrajectorySummary[],
    currentUsage: ContextUsage | null,
    gmSummary: GMSummary | null,
    gmConversations?: Record<string, GMConversationData>,
    currentWorkspaceUri?: string,
    antigravityRootOverride?: string,
    options?: ChatHistoryRenderOptions,
): string {
    const header = `<header class="ed-pane-header"><h2 class="ed-pane-title">${tHtml('nav.sessions')}</h2></header>`;
    const subview = options?.subview ?? 'tree';
    const privacyMasked = Boolean(options?.privacyMasked);

    if (subview === 'bento') {
        const entriesForBento = trajectories && trajectories.length > 0
            ? buildEntries(trajectories, currentUsage, gmSummary, gmConversations, currentWorkspaceUri, antigravityRootOverride, privacyMasked)
            : [];
        const bentoSessions = options?.v2Sessions ?? synthesizeV2SessionsFromTrajectories(entriesForBento, currentUsage, options);
        const isTech = options?.copyRegister === 'technical';
        const subviewBar = `<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div class="btn-seg" role="group" aria-label="${esc(tBi('Sessions subview', '会话页视图'))}">
                <button type="button" data-sv="tree" aria-pressed="false">${esc(isTech ? tBi('Session Tree', '会话树 (Session Tree)') : tBi('Conversation Tree', '会话列表树'))}</button>
                <button type="button" data-sv="bento" aria-pressed="true">${esc(isTech ? tBi('Activity Bento', '行为洞察 (Activity Bento)') : tBi('Usage Patterns', '习惯与工具洞察'))}</button>
            </div>
        </div>`;
        return `${header}${subviewBar}${buildSessionsActivityBentoHtml(bentoSessions, {
            displayCurrency: options?.displayCurrency,
            privacyMasked,
            copyRegister: options?.copyRegister,
            a11yPatternOverlay: options?.a11yPatternOverlay,
            useTextures: options?.useTextures,
            bentoIncludeCache: options?.bentoIncludeCache,
            histogramMetric: options?.histogramMetric,
            activitySpan: options?.activitySpan,
            anchorDate: options?.anchorDate,
            requests: options?.v2Requests,
            loadedSkills: options?.loadedSkills,
            weeklyToolVolume: options?.weeklyToolVolume,
            weeklyToolMedianMs: options?.weeklyToolMedianMs,
        })}`;
    }

    const swarmTreeHtml = renderSwarmHierarchyTree(trajectories, options);
    const v2TreeHtml = options?.v2Sessions && options.v2Sessions.length > 0
        ? buildSessionsV2TreeHtml(options.v2Sessions, options)
        : '';
    if (!trajectories || trajectories.length === 0) {
        if (v2TreeHtml) {
            return `${header}${v2TreeHtml}${swarmTreeHtml}`;
        }
        return `${header}${swarmTreeHtml}<p class="empty-msg">${sesBiHtml(63)}</p>`;
    }

    const entries = buildEntries(
        trajectories,
        currentUsage,
        gmSummary,
        gmConversations,
        currentWorkspaceUri,
        antigravityRootOverride,
        privacyMasked,
    );
    const groups = buildGroups(entries);
    let offset = 0;
    const groupsHtml = groups.map((group, index) => {
        const html = renderGroup(group, index, offset);
        offset += group.entries.length;
        return html;
    }).join('');

    return `
        ${header}
        ${v2TreeHtml}
        ${swarmTreeHtml}
        ${renderShortcuts(entries, currentUsage)}
        ${renderToolbar()}
        <section class="ses-groups" id="historyGroups">
            ${groupsHtml}
        </section>`;
}
