/**
 * Lightweight browser- & Node-safe Drawer 3 (`Context Item Live-Disk Inspector`) HTML renderer.
 *
 * Kept free of heavy translation tables (`V2_GLOSSARY` / `DUAL_LAYER_TIPS` / full `ICON` map) so
 * `src/client/browser/context-treemap.ts` does not duplicate server-only catalogs inside
 * `WEBVIEW_CLIENT_BUNDLE`. Re-exported verbatim by `src/webview-context-tab.ts`.
 */

import type { ContextPartitionVisualKey } from './svg-print-patterns';
import { getCopyRegister, getLanguage, type CopyRegister } from '../i18n-core';
import { esc, tBiHtml } from '../webview-helpers';

export type ContentPartitionKey = Exclude<ContextPartitionVisualKey, 'free'>;

export interface GraphemeSafePage {
    readonly pageIndex: number;
    readonly totalPages: number;
    readonly text: string;
    readonly startOffset: number;
    readonly endOffset: number;
    readonly totalUnits: number;
}

export function paginateGraphemeSafe(
    text: string,
    pageIndex = 0,
    maxUnits = 20_000,
): GraphemeSafePage {
    if (!text) {
        return { pageIndex: 0, totalPages: 1, text: '', startOffset: 0, endOffset: 0, totalUnits: 0 };
    }
    const cap = Math.max(16, Math.floor(maxUnits));
    const segments: string[] = [];

    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        let buf = '';
        for (const item of seg.segment(text)) {
            const g = item.segment;
            if (buf.length > 0 && buf.length + g.length > cap) {
                segments.push(buf);
                buf = g;
            } else {
                buf += g;
            }
        }
        if (buf.length > 0) {
            segments.push(buf);
        }
    } else {
        let cursor = 0;
        while (cursor < text.length) {
            let end = Math.min(text.length, cursor + cap);
            if (end < text.length) {
                const hi = text.charCodeAt(end - 1);
                const lo = text.charCodeAt(end);
                if (hi >= 0xd800 && hi <= 0xdbff && lo >= 0xdc00 && lo <= 0xdfff) {
                    end -= 1;
                }
            }
            if (end <= cursor) {
                end = Math.min(text.length, cursor + 2);
            }
            segments.push(text.slice(cursor, end));
            cursor = end;
        }
    }

    const totalPages = Math.max(1, segments.length);
    const clampedIdx = Math.max(0, Math.min(totalPages - 1, Math.floor(pageIndex)));
    let startOffset = 0;
    for (let i = 0; i < clampedIdx; i += 1) {
        startOffset += segments[i].length;
    }
    const pageText = segments[clampedIdx] ?? '';
    return {
        pageIndex: clampedIdx,
        totalPages,
        text: pageText,
        startOffset,
        endOffset: startOffset + pageText.length,
        totalUnits: text.length,
    };
}

export interface McpConfigSafeMetadata {
    readonly serverCount: number;
    readonly enabledServerCount: number;
    readonly declaredToolCount: number;
    readonly rawBytes: number;
    readonly estSchemaTokens: number;
    readonly sourceKind: string;
}

export interface CtxInspectorDrawerData {
    readonly itemId: string;
    readonly title: string;
    readonly partitionKey: ContentPartitionKey;
    readonly tokens: number;
    readonly shareOfLimitPct: number | null;
    readonly categoryLabel?: string;
    readonly estimated?: boolean;
    readonly categoryTokens?: number;
    readonly categoryKey?: string;
    readonly diskBytes?: number | null;
    readonly stepIndex?: number | null;
    readonly redactedText?: string | null;
    readonly pageIndex?: number;
    readonly mcpMetadata?: McpConfigSafeMetadata | null;
    readonly transientImageDataUri?: string | null;
    readonly transientImageBytes?: number | null;
    readonly privacyMasked?: boolean;
    readonly copyRegister?: CopyRegister;
}

export const MAX_TRANSIENT_IMAGE_BYTES = 256 * 1024;

const PARTITION_LABELS: Readonly<
    Record<ContentPartitionKey, { plainEn: string; plainZh: string; techEn: string; techZh: string }>
> = {
    chat: { plainEn: 'Conversation', plainZh: '对话历史', techEn: 'Chat History', techZh: '对话消息流' },
    skills: { plainEn: 'Skills & MCP', plainZh: '技能与服务', techEn: 'Skills + MCP Schemas', techZh: '技能与 MCP 定义' },
    rules: { plainEn: 'Instructions', plainZh: '规则与指令', techEn: 'Rules & AGENTS.md', techZh: '全局与项目规则' },
    tool_results: { plainEn: 'Tool Outputs', plainZh: '工具返回结果', techEn: 'Tool Results', techZh: '工具调用输出' },
    tool_calls: { plainEn: 'Tool Requests', plainZh: '工具调用请求', techEn: 'Tool Call Args', techZh: '工具调用参数' },
    system: { plainEn: 'Base Prompt', plainZh: '系统基础开销', techEn: 'System Baseline', techZh: '系统提示基线' },
    thinking: { plainEn: 'Reasoning', plainZh: '思考过程', techEn: 'Thinking Blocks', techZh: '模型思考块' },
};

function fmtDiskKb(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) {
        return '—';
    }
    if (bytes < 1024) {
        return `${Math.round(bytes)} B`;
    }
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtCompactTok(tokens: number): string {
    if (!Number.isFinite(tokens) || tokens < 0) {
        return '—';
    }
    if (tokens >= 1_000_000) {
        return `${(tokens / 1_000_000).toFixed(2)}M`;
    }
    if (tokens >= 1_000) {
        return `${(tokens / 1_000).toFixed(tokens >= 100_000 ? 0 : 1)}K`;
    }
    return String(Math.round(tokens));
}

export function buildCtxInspectorDrawerHtml(data: CtxInspectorDrawerData): string {
    const reg: CopyRegister = data.copyRegister ?? getCopyRegister();
    const masked = Boolean(data.privacyMasked);
    const meta = PARTITION_LABELS[data.partitionKey] ?? PARTITION_LABELS.system;
    const partLabel = data.categoryLabel ? esc(data.categoryLabel) : reg === 'technical'
        ? tBiHtml(meta.techEn, meta.techZh)
        : tBiHtml(meta.plainEn, meta.plainZh);

    const hasPreview = !masked && Boolean(data.redactedText || data.mcpMetadata || data.transientImageDataUri);
    const badgeTextHtml = hasPreview
        ? tBiHtml('Local preview · not saved', '本地预览 · 不另存副本')
        : tBiHtml('Item counts only · original content omitted', '仅显示条目计数，未展示原文');
    const badgeHtml = `<div class="ctx-inspector-live-badge" data-zero-retention="true">${badgeTextHtml}</div>`;
    const share = typeof data.shareOfLimitPct === 'number' && Number.isFinite(data.shareOfLimitPct)
        ? ` · ${tBiHtml('of limit', '占上限')} ${data.shareOfLimitPct.toFixed(2)}%` : '';
    const measure = data.estimated ? tBiHtml('Estimated', '估算') : tBiHtml('Reported', '上报');
    const formattedTok = Number.isFinite(data.tokens) ? Math.round(data.tokens).toLocaleString('en-US') : '0';
    const tokUnit = getLanguage() === 'en' ? 'tokens' : tBiHtml('tokens', '词元');
    const statsHtml = `<div class="ctx-inspector-stats">
        <span class="ctx-inspector-chip">${partLabel}</span>
        <span class="ctx-inspector-chip">${measure} <strong>${esc(formattedTok)}</strong> ${tokUnit}${share}</span>
        ${data.categoryTokens ? `<span class="ctx-inspector-chip">${tBiHtml('Category total', '类别合计')} ${data.categoryTokens.toLocaleString('en-US')}</span>` : ''}
        ${typeof data.diskBytes === 'number' ? `<span class="ctx-inspector-chip">${esc(fmtDiskKb(data.diskBytes))}</span>` : ''}
        ${typeof data.stepIndex === 'number' ? `<span class="ctx-inspector-chip">${tBiHtml(`Step #${data.stepIndex}`, `步骤 ${data.stepIndex}`)}</span>` : ''}
    </div>`;

    let mcpBlockHtml = '';
    if (!masked && data.mcpMetadata) {
        const m = data.mcpMetadata;
        mcpBlockHtml = `<div class="ctx-mcp-meta-grid" data-mcp-safe-summary="true">
            <div><span>${tBiHtml('Configured Servers', '配置服务数')}</span><strong>${m.serverCount}</strong></div>
            <div><span>${tBiHtml('Enabled Servers', '启用服务数')}</span><strong>${m.enabledServerCount}</strong></div>
            <div><span>${tBiHtml('Declared Tools', '工具定义数')}</span><strong>${m.declaredToolCount}</strong></div>
            <div><span>${tBiHtml('Config File Size', '文件字节数')}</span><strong>${esc(fmtDiskKb(m.rawBytes))}</strong></div>
            <div><span>${tBiHtml('Est. Schema Footprint', '预估空间占用')}</span><strong>${esc(fmtCompactTok(m.estSchemaTokens))}</strong></div>
            <div><span>${tBiHtml('Source', '来源类型')}</span><strong>${esc(m.sourceKind)}</strong></div>
        </div>`;
    }

    let mediaBlockHtml = '';
    if (data.transientImageDataUri || typeof data.transientImageBytes === 'number') {
        const bytes = data.transientImageBytes ?? 0;
        if (masked) {
            mediaBlockHtml = `<div class="ctx-transient-media-placeholder" data-masked-image="true">${tBiHtml('[Masked Image]', '[已打码图片]')}</div>`;
        } else if (bytes > MAX_TRANSIENT_IMAGE_BYTES) {
            mediaBlockHtml = `<div class="ctx-transient-media-placeholder" data-oversize-image="true">${tBiHtml(
                `Image preview omitted (${fmtDiskKb(bytes)} exceeds 256 KB live preview cap).`,
                `图片体积（${fmtDiskKb(bytes)}）超过 256 KB 内存预览上限，已跳过加载。`,
            )}</div>`;
        } else if (data.transientImageDataUri) {
            mediaBlockHtml = `<figure class="ctx-transient-media-box">
                <img data-transient-media="true" src="${esc(data.transientImageDataUri)}" alt="${esc(data.title)}" />
            </figure>`;
        }
    }

    let textBlockHtml = '';
    if (!masked && typeof data.redactedText === 'string' && data.redactedText.length > 0) {
        const paged = paginateGraphemeSafe(data.redactedText, data.pageIndex ?? 0, 20_000);
        const pagerControls =
            paged.totalPages > 1
                ? `<div class="ctx-inspector-pager">
                    <button type="button" class="action-btn" data-action="ctxTextPrevPage" data-ctx-item-id="${esc(data.itemId)}" data-page="${Math.max(0, paged.pageIndex - 1)}"${paged.pageIndex === 0 ? ' disabled' : ''}>←</button>
                    <span>${paged.pageIndex + 1} / ${paged.totalPages}</span>
                    <button type="button" class="action-btn" data-action="ctxTextNextPage" data-ctx-item-id="${esc(data.itemId)}" data-page="${Math.min(paged.totalPages - 1, paged.pageIndex + 1)}"${paged.pageIndex + 1 >= paged.totalPages ? ' disabled' : ''}>→</button>
                </div>`
                : '';
        textBlockHtml = `${pagerControls}<pre class="ctx-inspector-pre" data-scroll-key="ctx-inspector-pre">${esc(paged.text)}</pre>`;
    }

    const actionsHtml = data.categoryKey ? `<div class="ctx-inspector-actions">
        <button type="button" class="action-btn" data-ctx-show-category="${esc(data.categoryKey)}">${tBiHtml('Show this category', '查看同类条目')}</button>
        ${data.categoryKey === 'rules' || data.categoryKey === 'rules_skills'
            ? `<button type="button" class="action-btn" data-navigate-tab="global-rules">${tBiHtml('Global rules →', '全局规则 →')}</button>` : ''}
    </div>` : '';
    return `<div class="ctx-inspector-drawer" data-ctx-inspector-item="${esc(data.itemId)}">
        ${badgeHtml}
        ${statsHtml}
        ${mcpBlockHtml}
        ${mediaBlockHtml}
        ${textBlockHtml}
        ${actionsHtml}
    </div>`;
}
