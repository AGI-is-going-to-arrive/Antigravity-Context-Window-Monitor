// ─── Static Context Sizer (Rules, Skill Frontmatter & MCP Tool Schemas) ──────
// Pure Node.js built-ins only (`node:fs`, `node:os`, `node:path`).
//
// Measures the fixed per-turn context baseline (`rules`, `skills`, `mcp_tools`)
// using the cross-platform byte-split formula (`ceil(ascii / 3.8 + nonAscii / 1.9)`),
// deduplicating skills by canonical `slug` FIRST and `realpathSync` `(dev, ino)` SECOND
// while sizing ONLY skill frontmatter (`name` + `description` + catalog entry framing)
// so full `SKILL.md` bodies read via `read_file` in `tool_results` are NEVER double-counted.

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { measureUtf8ByteSplit } from './transcript-scanner';

// ─── Constants ───────────────────────────────────────────────────────────────

export const MAX_SKILL_FILE_BYTES = 256 * 1024;   // 256 KiB cap for SKILL.md frontmatter reads
export const MAX_RULE_FILE_BYTES = 512 * 1024;    // 512 KiB cap for GEMINI.md / AGENTS.md reads
const SKILL_CATALOG_ENTRY_WRAPPER_ASCII_BYTES = 44; // `- <slug> (<path>): ` framing overhead
const DEFAULT_MCP_TOOL_SCHEMA_TOKENS = 180;
const DEFAULT_MCP_SERVER_FALLBACK_TOKENS = 420;
export const DEFAULT_SYSTEM_PREAMBLE_TOKENS = 1800;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SizedRuleFileItem {
    kind: 'global_rule' | 'workspace_rule';
    displayName: string;
    filePath: string;
    asciiBytes: number;
    nonAsciiUtf8Bytes: number;
    estimatedTokens: number;
}

export interface SizedSkillFrontmatterItem {
    slug: string;
    name: string;
    descriptionLength: number;
    filePath: string;
    realPath: string;
    asciiBytes: number;
    nonAsciiUtf8Bytes: number;
    estimatedTokens: number;
}

export interface SizedMcpServerSchemaItem {
    serverName: string;
    enabled: boolean;
    toolCount: number;
    estimatedTokens: number;
    source: 'measured_schema' | 'server_heuristic';
}

export interface StaticContextFootprint {
    rulesTokens: number;
    skillsTokens: number;
    mcpToolsTokens: number;
    systemPreambleTokens: number;
    totalFixedBaselineTokens: number;
    rulesItems: SizedRuleFileItem[];
    skillItems: SizedSkillFrontmatterItem[];
    deduplicatedSkillCount: number;
    mcpServers: SizedMcpServerSchemaItem[];
}

export interface StaticContextSizerOptions {
    /** Explicit active global rule file path (single file; auto-discovered if omitted and `discoverDefaults` is true). */
    globalRulePath?: string | null;
    /** Workspace directory roots to inspect for `AGENTS.md` / `GEMINI.md`. */
    workspaceRoots?: readonly string[];
    /** Explicit workspace rule file paths. */
    workspaceRulePaths?: readonly string[];
    /** Ordered skill discovery directories (priority order: earlier root wins slug deduplication). */
    skillRoots?: readonly string[];
    /** Explicit `SKILL.md` file paths (in priority order). */
    skillFilePaths?: readonly string[];
    /** Path to `mcp_config.json` (never retains raw `env` or secret arguments). */
    mcpConfigPath?: string | null;
    /** Optional parsed `mcp_config.json` object or live MCP tool schema declarations. */
    mcpConfigObject?: Record<string, unknown> | null;
    mcpToolSchemas?: ReadonlyArray<{ serverName?: string; name?: string; description?: string; inputSchema?: unknown }>;
    /** Base system prompt preamble estimate when not measured from Turn-1 promptSections. */
    systemPreambleTokens?: number;
    /** Set true to probe standard `~/.gemini` & `~/.agents` roots when explicit paths are omitted. */
    discoverDefaults?: boolean;
}

// ─── Frontmatter & Text Helpers ──────────────────────────────────────────────

function stripLeadingBom(text: string): string {
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function extractYamlFrontmatterSummary(markdown: string): {
    name: string | null;
    description: string;
    hasFrontmatter: boolean;
} {
    const clean = stripLeadingBom(markdown).replace(/\r\n/g, '\n');
    if (!clean.startsWith('---\n')) {
        // No YAML frontmatter: take at most first non-empty heading/paragraph line (bounded <= 320 chars), NEVER full body
        const firstLine = clean.split('\n').map(l => l.trim()).find(Boolean) ?? '';
        return {
            name: null,
            description: firstLine.replace(/^#+\s*/, '').slice(0, 320),
            hasFrontmatter: false,
        };
    }
    const endIdx = clean.indexOf('\n---', 4);
    const yamlBlock = endIdx !== -1 ? clean.slice(4, endIdx) : clean.slice(4, 2048);
    const lines = yamlBlock.split('\n');

    let name: string | null = null;
    let description = '';
    let inDescBlock: '|' | '>' | null = null;
    let descBlockIndent = 0;
    const descLines: string[] = [];

    for (const rawLine of lines) {
        if (inDescBlock) {
            const trimmed = rawLine.trim();
            const indent = rawLine.length - rawLine.trimStart().length;
            if (trimmed === '') {
                descLines.push('');
                continue;
            }
            if (indent > descBlockIndent) {
                descLines.push(trimmed);
                continue;
            }
            inDescBlock = null;
        }

        const nameMatch = /^name\s*:\s*(.+)$/.exec(rawLine);
        if (nameMatch && !name) {
            name = nameMatch[1].trim().replace(/^['"]|['"]$/g, '');
            continue;
        }

        const descMatch = /^description\s*:\s*(.*)$/.exec(rawLine);
        if (descMatch) {
            const rhs = descMatch[1].trim();
            if (rhs === '|' || rhs === '|-' || rhs === '|+' || rhs === '>' || rhs === '>-' || rhs === '>+') {
                inDescBlock = rhs.startsWith('|') ? '|' : '>';
                descBlockIndent = rawLine.length - rawLine.trimStart().length;
            } else {
                description = rhs.replace(/^['"]|['"]$/g, '');
            }
        }
    }

    if (descLines.length > 0 && !description) {
        description = descLines.join(' ').replace(/\s+/g, ' ').trim();
    }

    return {
        name: name && name.length > 0 ? name : null,
        description,
        hasFrontmatter: true,
    };
}

function canonicalizeSkillSlug(rawSlug: string): string {
    return rawSlug
        .trim()
        .toLowerCase()
        .replace(/[_\s]+/g, '-')
        .replace(/[^a-z0-9.-]/g, '');
}

function readBoundedUtf8File(filePath: string, maxBytes: number): { content: string; realPath: string; dev: number; ino: number } | null {
    try {
        const realPath = realpathSync(filePath);
        const st = statSync(realPath);
        if (!st.isFile() || st.size < 0 || st.size > maxBytes) {
            return null;
        }
        const content = stripLeadingBom(readFileSync(realPath, 'utf8'));
        return {
            content,
            realPath,
            dev: Number(st.dev),
            ino: Number(st.ino),
        };
    } catch {
        return null;
    }
}

// ─── Sizers ──────────────────────────────────────────────────────────────────

export function sizeStaticRulesContext(options: {
    globalRulePath?: string | null;
    workspaceRoots?: readonly string[];
    workspaceRulePaths?: readonly string[];
    discoverDefaults?: boolean;
}): { rulesTokens: number; rulesItems: SizedRuleFileItem[] } {
    const rulesItems: SizedRuleFileItem[] = [];
    const seenInodes = new Set<string>();

    // 1. Single active global rules file (Antigravity loads one active global GEMINI.md)
    let activeGlobalPath = options.globalRulePath ?? null;
    if (!activeGlobalPath && options.discoverDefaults) {
        const home = os.homedir();
        const globalCandidates = [
            path.join(home, '.gemini', 'GEMINI.md'),
            path.join(home, '.gemini', 'config', 'GEMINI.md'),
        ];
        activeGlobalPath = globalCandidates.find(p => existsSync(p)) ?? null;
    }
    if (activeGlobalPath) {
        const loaded = readBoundedUtf8File(activeGlobalPath, MAX_RULE_FILE_BYTES);
        if (loaded) {
            const inodeKey = `${loaded.dev}:${loaded.ino}`;
            seenInodes.add(inodeKey);
            const split = measureUtf8ByteSplit(loaded.content);
            rulesItems.push({
                kind: 'global_rule',
                displayName: path.basename(activeGlobalPath),
                filePath: activeGlobalPath,
                asciiBytes: split.asciiBytes,
                nonAsciiUtf8Bytes: split.nonAsciiUtf8Bytes,
                estimatedTokens: split.estimatedTokens,
            });
        }
    }

    // 2. Workspace rule files (`AGENTS.md` / `GEMINI.md`)
    const candidateWsFiles: string[] = [...(options.workspaceRulePaths ?? [])];
    for (const root of options.workspaceRoots ?? []) {
        for (const name of ['AGENTS.md', 'GEMINI.md', path.join('.gemini', 'GEMINI.md')]) {
            const p = path.join(root, name);
            if (existsSync(p)) {
                candidateWsFiles.push(p);
            }
        }
    }

    for (const wsPath of candidateWsFiles) {
        const loaded = readBoundedUtf8File(wsPath, MAX_RULE_FILE_BYTES);
        if (!loaded) { continue; }
        const inodeKey = `${loaded.dev}:${loaded.ino}`;
        if (seenInodes.has(inodeKey)) { continue; }
        seenInodes.add(inodeKey);
        const split = measureUtf8ByteSplit(loaded.content);
        rulesItems.push({
            kind: 'workspace_rule',
            displayName: path.basename(wsPath),
            filePath: wsPath,
            asciiBytes: split.asciiBytes,
            nonAsciiUtf8Bytes: split.nonAsciiUtf8Bytes,
            estimatedTokens: split.estimatedTokens,
        });
    }

    const rulesTokens = rulesItems.reduce((sum, item) => sum + item.estimatedTokens, 0);
    return { rulesTokens, rulesItems };
}

export function sizeStaticSkillsFrontmatter(options: {
    skillRoots?: readonly string[];
    skillFilePaths?: readonly string[];
    discoverDefaults?: boolean;
}): {
    skillsTokens: number;
    skillItems: SizedSkillFrontmatterItem[];
    deduplicatedSkillCount: number;
} {
    const orderedSkillFiles: Array<{ filePath: string; dirSlug: string }> = [];

    for (const explicitFile of options.skillFilePaths ?? []) {
        if (!explicitFile.toLowerCase().endsWith('.md')) { continue; }
        const parentDirName = path.basename(path.dirname(explicitFile));
        orderedSkillFiles.push({ filePath: explicitFile, dirSlug: parentDirName });
    }

    const roots: string[] = [...(options.skillRoots ?? [])];
    if (roots.length === 0 && (options.skillFilePaths?.length ?? 0) === 0 && options.discoverDefaults) {
        const home = os.homedir();
        roots.push(
            path.join(home, '.gemini', 'config', 'skills'),
            path.join(home, '.agents', 'skills'),
            path.join(home, '.gemini', 'antigravity', 'builtin', 'skills'),
        );
    }

    for (const root of roots) {
        if (!existsSync(root)) { continue; }
        let entries: string[];
        try {
            entries = readdirSync(root).sort();
        } catch {
            continue;
        }
        for (const entryName of entries) {
            if (entryName.startsWith('.')) { continue; }
            const skillMdPath = path.join(root, entryName, 'SKILL.md');
            if (existsSync(skillMdPath)) {
                orderedSkillFiles.push({ filePath: skillMdPath, dirSlug: entryName });
            }
        }
    }

    // Priority-ordered deduplication:
    // 1. Canonical skill slug FIRST (higher-priority root shadows lower-priority copy)
    // 2. Physical realpath (dev, ino) SECOND (aliased symlinks to same physical SKILL.md)
    const seenSlugs = new Set<string>();
    const seenRealInodes = new Set<string>();
    const skillItems: SizedSkillFrontmatterItem[] = [];
    let deduplicatedSkillCount = 0;

    for (const candidate of orderedSkillFiles) {
        if (!candidate.filePath.toLowerCase().endsWith('.md')) { continue; }
        const loaded = readBoundedUtf8File(candidate.filePath, MAX_SKILL_FILE_BYTES);
        if (!loaded) { continue; }

        const fm = extractYamlFrontmatterSummary(loaded.content);
        const slug = canonicalizeSkillSlug(fm.name || candidate.dirSlug || path.basename(candidate.filePath, '.md'));
        if (!slug) { continue; }

        const inodeKey = `${loaded.dev}:${loaded.ino}`;
        if (seenSlugs.has(slug) || seenRealInodes.has(inodeKey)) {
            deduplicatedSkillCount += 1;
            continue;
        }
        seenSlugs.add(slug);
        seenRealInodes.add(inodeKey);

        // Size ONLY the `<skills>` catalog summary line (`name` + `filePath` + `description`), NEVER the full SKILL.md body!
        const catalogLine = `- ${fm.name || slug} (${candidate.filePath}): ${fm.description}`;
        const split = measureUtf8ByteSplit(catalogLine);
        const asciiBytes = split.asciiBytes + SKILL_CATALOG_ENTRY_WRAPPER_ASCII_BYTES;
        const nonAsciiUtf8Bytes = split.nonAsciiUtf8Bytes;
        const estimatedTokens = Math.ceil(asciiBytes / 3.8 + nonAsciiUtf8Bytes / 1.9);

        skillItems.push({
            slug,
            name: fm.name || slug,
            descriptionLength: fm.description.length,
            filePath: candidate.filePath,
            realPath: loaded.realPath,
            asciiBytes,
            nonAsciiUtf8Bytes,
            estimatedTokens,
        });
    }

    const skillsTokens = skillItems.reduce((sum, item) => sum + item.estimatedTokens, 0);
    return { skillsTokens, skillItems, deduplicatedSkillCount };
}

export function sizeStaticMcpToolsContext(options: {
    mcpConfigPath?: string | null;
    mcpConfigObject?: Record<string, unknown> | null;
    mcpToolSchemas?: ReadonlyArray<{ serverName?: string; name?: string; description?: string; inputSchema?: unknown }>;
    discoverDefaults?: boolean;
}): { mcpToolsTokens: number; mcpServers: SizedMcpServerSchemaItem[] } {
    const mcpServers: SizedMcpServerSchemaItem[] = [];

    // Group any live measured tool schemas by serverName first
    const schemasByServer = new Map<string, Array<{ name?: string; description?: string; inputSchema?: unknown }>>();
    for (const schema of options.mcpToolSchemas ?? []) {
        const srv = (schema.serverName || 'default').trim() || 'default';
        let list = schemasByServer.get(srv);
        if (!list) {
            list = [];
            schemasByServer.set(srv, list);
        }
        list.push(schema);
    }

    let rawConfig = options.mcpConfigObject ?? null;
    if (!rawConfig) {
        let cfgPath = options.mcpConfigPath ?? null;
        if (!cfgPath && options.discoverDefaults) {
            const home = os.homedir();
            const candidates = [
                path.join(home, '.gemini', 'antigravity', 'mcp_config.json'),
                path.join(home, '.gemini', 'config', 'mcp_config.json'),
            ];
            cfgPath = candidates.find(p => existsSync(p)) ?? null;
        }
        if (cfgPath) {
            const loaded = readBoundedUtf8File(cfgPath, MAX_RULE_FILE_BYTES);
            if (loaded) {
                try {
                    const parsed = JSON.parse(loaded.content);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        rawConfig = parsed as Record<string, unknown>;
                    }
                } catch {
                    rawConfig = null;
                }
            }
        }
    }

    const serversMap = (rawConfig?.mcpServers ?? rawConfig?.servers) as Record<string, unknown> | undefined;
    const processedServers = new Set<string>();

    if (serversMap && typeof serversMap === 'object' && !Array.isArray(serversMap)) {
        for (const [serverName, rawDef] of Object.entries(serversMap)) {
            if (!rawDef || typeof rawDef !== 'object' || Array.isArray(rawDef)) { continue; }
            const def = rawDef as Record<string, unknown>;
            const enabled = def.disabled !== true && def.enabled !== false;
            processedServers.add(serverName);

            const liveSchemas = schemasByServer.get(serverName);
            if (!enabled) {
                mcpServers.push({
                    serverName,
                    enabled: false,
                    toolCount: liveSchemas?.length ?? 0,
                    estimatedTokens: 0,
                    source: liveSchemas ? 'measured_schema' : 'server_heuristic',
                });
                continue;
            }

            if (liveSchemas && liveSchemas.length > 0) {
                let est = 0;
                for (const s of liveSchemas) {
                    const serialized = JSON.stringify({
                        name: s.name ?? '',
                        description: s.description ?? '',
                        inputSchema: s.inputSchema ?? {},
                    });
                    est += measureUtf8ByteSplit(serialized).estimatedTokens;
                }
                mcpServers.push({
                    serverName,
                    enabled: true,
                    toolCount: liveSchemas.length,
                    estimatedTokens: est,
                    source: 'measured_schema',
                });
            } else {
                const declaredTools = Array.isArray(def.tools) ? def.tools.length : 0;
                const est = declaredTools > 0
                    ? declaredTools * DEFAULT_MCP_TOOL_SCHEMA_TOKENS
                    : DEFAULT_MCP_SERVER_FALLBACK_TOKENS;
                mcpServers.push({
                    serverName,
                    enabled: true,
                    toolCount: declaredTools,
                    estimatedTokens: est,
                    source: 'server_heuristic',
                });
            }
        }
    }

    for (const [serverName, liveSchemas] of schemasByServer.entries()) {
        if (processedServers.has(serverName)) { continue; }
        let est = 0;
        for (const s of liveSchemas) {
            const serialized = JSON.stringify({
                name: s.name ?? '',
                description: s.description ?? '',
                inputSchema: s.inputSchema ?? {},
            });
            est += measureUtf8ByteSplit(serialized).estimatedTokens;
        }
        mcpServers.push({
            serverName,
            enabled: true,
            toolCount: liveSchemas.length,
            estimatedTokens: est,
            source: 'measured_schema',
        });
    }

    const mcpToolsTokens = mcpServers.reduce((sum, s) => sum + (s.enabled ? s.estimatedTokens : 0), 0);
    return { mcpToolsTokens, mcpServers };
}

export function computeStaticContextFootprint(options: StaticContextSizerOptions = {}): StaticContextFootprint {
    const rules = sizeStaticRulesContext(options);
    const skills = sizeStaticSkillsFrontmatter(options);
    const mcp = sizeStaticMcpToolsContext(options);
    const systemPreambleTokens = typeof options.systemPreambleTokens === 'number'
        && Number.isFinite(options.systemPreambleTokens)
        && options.systemPreambleTokens >= 0
        ? Math.round(options.systemPreambleTokens)
        : DEFAULT_SYSTEM_PREAMBLE_TOKENS;

    return {
        rulesTokens: rules.rulesTokens,
        skillsTokens: skills.skillsTokens,
        mcpToolsTokens: mcp.mcpToolsTokens,
        systemPreambleTokens,
        totalFixedBaselineTokens: systemPreambleTokens + rules.rulesTokens + skills.skillsTokens + mcp.mcpToolsTokens,
        rulesItems: rules.rulesItems,
        skillItems: skills.skillItems,
        deduplicatedSkillCount: skills.deduplicatedSkillCount,
        mcpServers: mcp.mcpServers,
    };
}
