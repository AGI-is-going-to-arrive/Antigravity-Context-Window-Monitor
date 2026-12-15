import { readSqliteRows, sqliteSourceSignature, type ReadSqliteOptions, type SqliteReader } from './sqlite-readonly';

type SqlTable = 'conversation_parents' | 'conversation_summaries';
type JsonSource = 'swarm_json' | 'subagent_json' | 'sidecar_event_json' | 'historical_ledger';
type IndependentSource = 'rpc' | JsonSource;
export type IndependentEdge = Pick<ParentEdge, 'childId' | 'parentId' | 'status'> & { source: IndependentSource };
export interface ParentEdge {
    childId: string;
    parentId: string;
    source: SqlTable | IndependentSource;
    status?: string;
    agentName?: string;
    groupId?: string;
    nestingDepth?: number;
    workspaceUris?: readonly string[];
}

const tables = ['conversation_parents', 'conversation_summaries'] as const;
const columns = ['conversation_id', 'parent_conversation_id', 'status', 'agent_name', 'nesting_depth', 'killed', 'group_id', 'workspace_uris'] as const;
const keyOf = (edge: ParentEdge) => JSON.stringify([edge.childId, edge.parentId]);
const text = (value: unknown) => typeof value === 'string' && value.trim() && value.length <= 512 ? value : undefined;

function workspaces(value: unknown): string[] | undefined {
    if (typeof value !== 'string' || value.length > 8192) { return undefined; }
    try {
        const items: unknown = JSON.parse(value);
        if (Array.isArray(items)) { return items.filter(item => typeof item === 'string' && item.startsWith('file:')).slice(0, 16); }
    } catch { /* not a URI list */ }
    return undefined;
}

function projectSqliteEdges(db: SqliteReader): ParentEdge[] {
    const present = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?)").all(...tables).map(row => row.name));
    const edges = new Map<string, ParentEdge>();
    let validTables = 0;
    for (const table of tables) {
        if (!present.has(table)) { continue; }
        const names = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name));
        if (!names.has('conversation_id') || !names.has('parent_conversation_id')) { continue; }
        validTables++;
        const projection = columns.filter(column => names.has(column)).join(', ');
        const rows = db.prepare(`SELECT ${projection} FROM ${table} WHERE parent_conversation_id IS NOT NULL LIMIT 50001`).all();
        if (rows.length > 50000) { throw new Error('Lineage row limit'); }
        for (const row of rows) {
            const childId = text(row.conversation_id), parentId = text(row.parent_conversation_id);
            if (!childId || !parentId) { continue; }
            const edge: ParentEdge = { childId, parentId, source: table, status: row.killed === 1 ? 'killed' : text(row.status),
                agentName: text(row.agent_name), groupId: text(row.group_id), workspaceUris: workspaces(row.workspace_uris),
                nestingDepth: typeof row.nesting_depth === 'number' && Number.isSafeInteger(row.nesting_depth) ? row.nesting_depth : undefined };
            edges.set(keyOf(edge), edge);
        }
    }
    if (!validTables) { throw new Error('No supported lineage table'); }
    return [...edges.values()];
}

export function readTopologyEdges(source: string, options?: ReadSqliteOptions) {
    return readSqliteRows(source, projectSqliteEdges, options);
}

/** One metadata projection per registry and backend epoch. Never retain a database or raw rows. */
export interface TopologySqliteCache {
    entry?: { signature: string; projection: ReturnType<typeof readTopologyEdges> };
}

/** Inputs are metadata projections from already authorized sources, never file paths to discover or RPCs to request. */
export function fuseTopology(
    source: string | null,
    independent: readonly IndependentEdge[],
    options?: ReadSqliteOptions,
    cache?: TopologySqliteCache,
) {
    const signature = cache && source && options?.sqliteOpen === undefined
        && options?.maxBytes === undefined && options?.maxSnapshotBytes === undefined
        ? sqliteSourceSignature(source) : null;
    const cached = signature && cache?.entry?.signature === signature ? cache.entry.projection : undefined;
    const sqlite = source === null
        ? { sqliteLineageStatus: 'degraded_fallback' as const, rows: [] as ParentEdge[] }
        : cached ?? readTopologyEdges(source, options);
    if (cache && !cached) {
        // Only a sealed database would require another private copy. Query a live WAL afresh.
        cache.entry = signature && sqlite.sqliteLineageStatus === 'tier2_sealed_backup'
            ? { signature, projection: sqlite } : undefined;
    }
    const edges = new Map<string, ParentEdge>();
    const provenance = new Map<string, Set<ParentEdge['source']>>();
    const allowed = new Set<IndependentSource>(['rpc', 'swarm_json', 'subagent_json', 'sidecar_event_json', 'historical_ledger']);
    const projected: ParentEdge[] = independent.filter(edge => allowed.has(edge.source)).map(({ childId, parentId, source: evidence, status }) =>
        ({ childId, parentId, source: evidence, status: text(status) }));
    for (const edge of [...projected, ...sqlite.rows]) {
        if (!text(edge.childId) || !text(edge.parentId)) { continue; }
        const key = keyOf(edge);
        const sources = provenance.get(key) ?? new Set<ParentEdge['source']>();
        sources.add(edge.source);
        provenance.set(key, sources);
        const prior = edges.get(key);
        const next = { ...edge, ...(edge.workspaceUris ? { workspaceUris: [...edge.workspaceUris] } : {}) };
        if (prior?.status?.toLowerCase() === 'killed') { next.status = 'killed'; }
        edges.set(key, next);
    }
    return { sqliteLineageStatus: sqlite.sqliteLineageStatus, sqliteRows: sqlite.rows.length, edges, provenance };
}

export function projectSwarmMembers(coordinator: string, members: Readonly<Record<string, unknown>>): ParentEdge[] {
    const entries = Object.entries(members).filter((entry): entry is [string, Record<string, unknown>] =>
        !!entry[1] && typeof entry[1] === 'object' && !Array.isArray(entry[1]));
    const ids = new Set(entries.map(([, member]) => text(member.conversation_id)).filter(Boolean));
    const names = new Map(entries.map(([name, member]) => [name, text(member.conversation_id)]));
    const edges: ParentEdge[] = [];
    for (const [name, member] of entries) {
        const childId = text(member.conversation_id);
        if (!childId || childId === coordinator) { continue; }
        const addedBy = text(member.added_by);
        const parentId = addedBy ? ids.has(addedBy) ? addedBy : names.get(addedBy) ?? addedBy : coordinator;
        const phase = text(member.phase);
        const status = member.killed === true || phase?.toUpperCase() === 'KILLED' ? 'killed' : phase ?? text(member.wake_mode);
        edges.push({ childId, parentId, source: 'swarm_json', agentName: text(name), status });
    }
    return edges;
}

export interface BilledCall {
    fingerprint: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    costUsd: number | null;
}
export interface MemberHistory {
    calls: readonly BilledCall[];
    fork?: { parentId: string; initialInheritedSequence?: readonly string[] };
}

export function inheritedCallFingerprintCounts(parent: readonly BilledCall[], child: MemberHistory) {
    const prefix = child.fork?.initialInheritedSequence;
    if (!prefix || prefix.length > parent.length || prefix.length > child.calls.length) { return null; }
    const counts = new Map<string, number>();
    for (const [index, fingerprint] of prefix.entries()) {
        if (!fingerprint || parent[index].fingerprint !== fingerprint || child.calls[index].fingerprint !== fingerprint) { return null; }
        counts.set(fingerprint, (counts.get(fingerprint) ?? 0) + 1);
    }
    return counts;
}

export function rollUpTopology(root: string, edges: Iterable<ParentEdge>, histories: ReadonlyMap<string, MemberHistory>) {
    const children = new Map<string, Set<string>>();
    const parents = new Map<string, Set<string>>();
    for (const { childId, parentId } of edges) {
        const direct = children.get(parentId) ?? new Set<string>();
        direct.add(childId); children.set(parentId, direct);
        const incoming = parents.get(childId) ?? new Set<string>();
        incoming.add(parentId); parents.set(childId, incoming);
    }
    const totals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, costUsd: 0 as number | null };
    const visited = new Set<string>();
    let partial = false;
    function visit(id: string, depth: number, parentId?: string): void {
        if (depth > 16 || visited.has(id)) { partial = true; return; }
        visited.add(id);
        const history = histories.get(id);
        if (!history || (parents.get(id)?.size ?? 0) > 1) { partial = true; }
        let counts: Map<string, number> | null = null;
        if (history?.fork && parentId === undefined) { partial = true; }
        if (history?.fork && parentId !== undefined) {
            const parent = histories.get(parentId);
            if (parent && parents.get(id)?.size === 1 && history.fork.parentId === parentId) {
                counts = inheritedCallFingerprintCounts(parent.calls, history);
            }
            if (!counts) { partial = true; }
        }
        for (const call of history?.calls ?? []) {
            const inherited = counts?.get(call.fingerprint) ?? 0;
            if (counts && inherited > 0) { counts.set(call.fingerprint, inherited - 1); continue; }
            totals.calls++;
            totals.inputTokens += call.inputTokens;
            totals.outputTokens += call.outputTokens;
            totals.cacheReadTokens += call.cacheReadTokens;
            totals.cacheCreationTokens += call.cacheCreationTokens;
            totals.costUsd = totals.costUsd === null || typeof call.costUsd !== 'number' || !Number.isFinite(call.costUsd) || call.costUsd < 0 ? null : totals.costUsd + call.costUsd;
        }
        for (const child of children.get(id) ?? []) { visit(child, depth + 1, id); }
    }
    visit(root, 0);
    return { ...totals, costUsd: partial || !totals.calls ? null : totals.costUsd, lineageCompleteness: partial ? 'partial' as const : 'complete' as const, isPartialRollup: partial };
}
