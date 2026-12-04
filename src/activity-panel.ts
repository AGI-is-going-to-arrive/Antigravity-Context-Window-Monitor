// ─── GM Data Tab Content Builder ─────────────────────────────────────────────
// Provides HTML + CSS for the unified "GM Data" tab within the main monitor panel.
// Merges Activity tracking data with GM precision data into a single view.
// This module is a content-only builder — the panel itself is managed by webview-panel.ts.

import { tBi, t, tHtml, formatNumber, getLanguage } from './i18n-core';
import { ActivitySummary } from './activity-tracker';
import { esc, formatDateTimeParts, formatFullDateMinute, formatFullDateTime, formatShortTime as formatTime, tBiHtml } from './webview-helpers';
import { ICON } from './webview-icons';
import type { ContextUsage } from './tracker';
import type { GMSummary, GMModelStats, GMCallEntry, GMSystemContextItem } from './gm-tracker';
import { computeSuffixMinValidTimestamps } from './gm/tracker';
import { currentAICredits, formatCreditTypeLabel } from './account-credits';
import { localizePickerEffortLabel, normalizeModelDisplayName, resolveModelId } from './models';
import { findPricingWithCustom, findPricingForDate, resolvePricingDetail, costFromTokens, selectPricingModel, formatUsdCost, type ModelPricing } from './pricing-store';
import { formatCurrencyAmount, resolveCurrencyConfig, type CurrencyInput } from './core/currency';
import type { QuotaCapEstimator, QuotaCapPersistedState } from './core/quota-cap-estimator';
import { buildQuotaCapUiSummary, type QuotaCapUiSummary } from './monitor-overview';
import type { QuotaDirectionMode, QuotaWindowMode } from './quota-runway';
import { toLocalDateKey, type LedgerAccountBucket, type LedgerSettledEntry } from './daily-ledger';
import { formatResetCountdown, parseResetDate } from './reset-time';
import { getDaysUntilBillingDay } from './billing-day';
import {
    classifyGmCallAnomalies,
    computeMeasuredModelCallPhases,
    computeTelemetrySummary,
    computeTelemetryAggregateFromModelStats,
    computeStepSpeed,
    computeStepCacheHitRate,
    computeWeightedSpeedMetric,
    evaluateModelCallSpeed,
    evaluatePromptCacheTtl,
    evaluateSpeedSample,
    filterGmAnomalies,
    formatSpeed,
    formatLatency,
    formatCachePercent,
    type CacheMissCause,
    type GmAnomalyKind,
    type PromptCacheTtlEvaluation,
    type SessionTelemetrySummary,
    type SpeedMetricMode,
    type TelemetryAggregate,
    type CacheState,
    type WeightedSpeedMetricSummary,
} from './telemetry-metrics';
import {
    buildOrchestratorSplitCardHtml,
    classifyConversationCalls,
    computeOrchestratorSplit,
    renderCallRoleBadgeHtml,
    type AttributedGMCall,
} from './orchestrator-attribution';
import {
    analyzeTurnDiagnostics,
    classifyTurnStartKind,
    type TurnDiagnosticEntry,
    type TurnDiagnosticsSummary,
    type TurnStartKind,
} from './turn-diagnostics';

function fmtCompactTokens(n: number): string {
    if (n >= 1_000_000) { return `${(n / 1_000_000).toFixed(2)}M`; }
    if (n >= 1_000) { return `${(n / 1_000).toFixed(1)}k`; }
    return String(Math.round(n));
}

function formatSavingsMoney(amount: number): string {
    if (!Number.isFinite(amount) || amount <= 0) { return ''; }
    if (amount < 0.0001) { return '<$0.0001'; }
    const formatted = formatUsdCost(amount, { precision: 'standard' });
    return formatted === '—' ? '' : formatted;
}

function formatSpeedRange(minTokPerSec: number, maxTokPerSec: number): string {
    const minStr = formatSpeed(minTokPerSec).replace(/\s*tok\/s$/, '');
    const maxStr = formatSpeed(maxTokPerSec);
    return `${minStr}–${maxStr}`;
}

function dateKeyToStartOfDayMs(dateKey: string): number {
    const parts = dateKey.split('-');
    if (parts.length !== 3) { return 0; }
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) { return 0; }
    return new Date(y, m, d, 0, 0, 0, 0).getTime();
}

function estimatedContextDescription(): string {
    return actBi(0);
}

function richTipAttrs(
    key: string,
    title: string,
    body: string,
    meta?: string,
    htmlId?: string,
): string {
    const parts = [
        `data-popover-key="${esc(key)}"`,
        `data-tip-title="${esc(title)}"`,
    ];
    if (body) {
        parts.push(`data-tip-body="${esc(body)}"`);
    }
    if (meta) {
        parts.push(`data-tip-meta="${esc(meta)}"`);
    }
    if (htmlId) {
        parts.push(`data-tip-html-id="${esc(htmlId)}"`);
    }
    return parts.join(' ');
}

function toSafeTipKey(raw: string): string {
    return raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

const ACT_SVG_WRENCH = '<svg class="act-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>';
const ACT_SVG_BOOK = '<svg class="act-icon act-icon-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>';

const HTTP_ERROR_PATTERNS: readonly RegExp[] = [
    /\b429\b|rate limit|resource_exhausted|too many requests/i,
    /\b500\b|internal error|internal server/i,
    /\b503\b|unavailable|overloaded/i,
    /\b504\b|deadline|timeout|timed out/i,
    /\b40[13]\b|unauthorized|permission/i,
    /\b400\b|invalid argument|bad request/i,
];
const HTTP_ERROR_CATALOG = `HTTP 429 — Rate Limited\tHTTP 429 — 触发限流\tToo many requests or temporary quota throttling from the upstream model API; retries usually recover automatically.\t上游模型接口触发请求频率限制或临时配额限流，客户端通常会自动重试恢复。
HTTP 500 — Server Error\tHTTP 500 — 服务端内部错误\tTransient upstream server failure while processing this call; usually resolved on retry.\t上游推理服务器处理该请求时发生临时内部故障，重试后通常恢复。
HTTP 503 — Service Unavailable\tHTTP 503 — 服务暂时不可用\tThe upstream model backend is temporarily overloaded or undergoing capacity shedding.\t上游模型服务暂时过载或容量受限，稍后重试一般可恢复。
HTTP 504 — Gateway Timeout\tHTTP 504 — 网关超时\tThe upstream gateway timed out before the model finished responding.\t等待上游模型返回响应时超出网关时限。
Auth / Permission Error\t鉴权或权限错误\tUpstream API rejected credentials or account permissions for this request.\t上游接口拒绝了本次请求的身份凭据或账号权限。
HTTP 400 — Bad Request\tHTTP 400 — 请求参数异常\tThe request payload or parameters were rejected by the model API (e.g. context overflow or malformed tool output).\t请求内容或参数未被模型接口接受（如上下文超限或工具参数格式异常）。`;
const HTTP_ERROR_ROWS = HTTP_ERROR_CATALOG.split('\n').map(l => l.split('\t'));

function explainHttpError(codeOrMessage: string): { title: string; meaning: string } {
    const raw = (codeOrMessage || '').trim();
    for (let i = 0; i < HTTP_ERROR_PATTERNS.length; i++) {
        if (HTTP_ERROR_PATTERNS[i].test(raw)) {
            const [tEn, tZh, mEn, mZh] = HTTP_ERROR_ROWS[i];
            return { title: tBi(tEn, tZh), meaning: tBi(mEn, mZh) };
        }
    }
    return {
        title: raw ? actBi(326, raw.slice(0, 24)) : actBi(1),
        meaning: actBi(2),
    };
}

const TOOL_DESC_CATALOG = `view_file\tView file contents\t查看文件内容
view_file_outline\tInspect file symbols and outline structure\t查看文件大纲结构
view_code_item\tInspect a specific class or function definition\t查看代码符号定义
run_command\tExecute a terminal command\t执行终端命令
command_status\tCheck status and output of a running command\t检查命令执行状态
send_command_input\tSend stdin input to a running process\t向进程发送输入
read_terminal\tRead recent output from a terminal buffer\t读取终端输出
replace_file_content\tEdit a single contiguous block in a file\t编辑替换文件内容
multi_replace_file_content\tApply multiple non-adjacent edits to a file\t多处编辑替换文件
write_to_file\tCreate or overwrite a file\t创建新文件
find_by_name\tSearch files and directories by filename pattern\t按文件名搜索
grep_search\tSearch file contents by text or regex\t文件内容搜索
codebase_search\tSemantic search across the codebase\t语义代码搜索
list_dir\tList files and subdirectories in a folder\t列出目录内容
search_web\tSearch the live web for information\t网页搜索
read_url_content\tFetch and read content from a web URL\t读取网页内容
generate_image\tGenerate an image asset from a prompt\t生成图片
browser_subagent\tRun automated browser tasks via a subagent\t浏览器自动化
view_content_chunk\tRead a specific chunk of a large document\t查看文档分片`;

const TOOL_DESC_ENTRIES: Record<string, readonly [string, string]> = Object.fromEntries(
    TOOL_DESC_CATALOG.split('\n').map(line => {
        const [k, en, zh] = line.split('\t');
        return [k, [en, zh] as const];
    }),
);

const ACT_BI_CATALOG = `Context estimated before the request; it may differ from the token counts reported after the response.	请求前估算的上下文用量，可能与回复后报告的 Token 数不同。
Call Error	调用失败
The model call failed with an error returned by the upstream service.	本次模型调用因上游服务返回异常而失败。
Waiting for data... GM and Activity information will appear automatically.	正在等待数据... GM 和活动信息将自动显示。
Weighted generation speed	加权生成速度
Visible resp	可见输出
p50 median	p50 中位数
End-to-End	端到端
Average TTFT (valid timed samples)	平均首字延迟（仅有效计时样本）
Cached	命中缓存
Uncached	未命中
Formula: Cache Read ÷ (Fresh + Cache Read + Cache Write)	口径：缓存读取 ÷ (新增 + 缓存读取 + 缓存写入)
calls	调用
Speed	生成速度
Avg TTFT	平均首字
tokens wasted	浪费 tokens
retries	重试
API Errors & Retries	接口报错与重试
Total failed or auto-retried upstream model calls recorded in GM telemetry.	GM 数据记录到的上游模型接口失败或自动重试总次数。
Current Conversation Errors	当前对话报错数
Errors	报错
GM Model Calls	GM 模型调用次数
Total LLM API calls captured from Generator Metadata (GM) — Antigravity’s per-call model telemetry.	从生成器元数据（GM 数据）捕获的模型 API 调用总次数，每轮推理或工具循环均计为独立调用。
Scoped to the active account’s loaded conversations	范围：当前账号已加载对话的实测汇总
Cache Read Tokens	缓存读取 Token
Cumulative prompt tokens served directly from upstream prompt cache instead of re-prefilling.	累计直接从上游提示词缓存读取、无需重新计算的输入 Token 总量。
Lower latency and discounted API reference cost	可显著降低首字延迟并享受缓存折扣价
GM Call Credits	GM 调用积分
Internal per-call credit units reported by Generator Metadata across recorded calls (distinct from Account AI Credits balance).	由 GM 单次调用元数据上报的调用积分累计值（区别于账号侧栏的 Google AI 积分余额）。
Fresh Input Tokens	新增输入 Token
Cumulative non-cached input tokens sent to models across recorded GM conversations.	所有已记录 GM 对话中累计发送给模型的新增（非缓存读取）输入 Token。
Excludes Cache Read tokens shown separately	不含单独展示的缓存读取 Token
Output Tokens	输出 Token
Cumulative output tokens generated by models across recorded GM conversations (includes thinking tokens).	所有已记录 GM 对话中模型累计生成的输出 Token 总量（含思考 Token）。
Calls	调用
In	输入
Out	输出
Cache	缓存
Credits	积分
Input Tokens	输入 Token
Fresh (non-cached) input tokens sent to models across all loaded conversations.	全部已加载对话中累计发送给模型的新增（非缓存读取）输入 Token。
Cumulative input tokens consumed across tracked activity steps.	已追踪活动步骤累计消耗的输入 Token。
Source: GM Data (account-scoped)	来源：GM 数据（按当前账号过滤）
Source: Activity step telemetry	来源：活动步骤遥测
Total output tokens generated by models across all loaded conversations (including thinking tokens).	全部已加载对话中模型生成的输出 Token 总量（含思考 Token）。
Cumulative output tokens generated across tracked activity steps.	已追踪活动步骤累计生成的输出 Token。
Tool Output Tokens	工具输出 Token
Tokens returned by tool invocations (file reads, terminal output, searches) and fed back into the model context.	文件读取、终端执行、代码搜索等工具返回并注入模型上下文的 Token 总量。
Tool Out	工具输出
Thresholds: ≥70% Warm · 10%–70% Partial · <10% Cold (Cache Read ÷ [Fresh + Cache Read + Cache Write])	判定阈值：≥70% 热缓存 · 10%–70% 部分命中 · <10% 冷启动（缓存读取 ÷ [新增输入 + 缓存读取 + 缓存写入]）
Cold Start	冷启动
Reflects real server-side Prompt Cache reuse (<10% hit): almost the entire prefix had to be re-read fresh — normal on a first turn, after >5m idle expiry, or right after switching models.	反映服务端真实提示词缓存（Prompt Cache）复用率低于 10%：绝大部分历史前缀需从头重读——在首轮对话、静置超过 5 分钟缓存过期或刚切换模型时属正常现象。
Cold	冷启动
Partial Cache Hit	部分命中
Reflects real server-side Prompt Cache reuse (10%–70% hit): part of the history prefix was reused, while edits, new tool outputs, or compaction caused the rest to be re-prefilled.	反映服务端真实提示词缓存复用率在 10%–70% 之间：部分历史前缀成功复用，其余因新增内容、工具输出或上下文压缩而重新预填充。
Partial	部分
Partial Start	部分命中
Warm Start	热缓存启动
Reflects real server-side Prompt Cache reuse (≥70% hit): most of the conversation prefix was served directly from cache for faster first token and lower API reference cost.	反映服务端真实提示词缓存复用率 ≥70%：大部分历史前缀直接命中热缓存，首字响应更快、API 参考费用更低。
Warm	热缓存
Net Context Growth (+Δ)	上下文净增量 (+Δ)
Formula: current totalPrompt − previous totalPrompt	计算口径：本次总提示词 Token − 上次总提示词 Token
Context Compaction / Rewind	上下文显著下降（压缩或回退）
Highlighted when context drop exceeds compaction threshold	当单步降幅超过压缩阈值时高亮标出
Net Context Shrinkage (−Δ)	上下文净减少 (−Δ)
Confirmed	已实证
Token-Weighted Speed (Ratio of Sums)	按 Token 加权的平均速度（和之比）
Sums total output tokens divided by total measured duration across valid timed calls (model-call level, excluding tool execution).	用所有有效计时模型调用的总输出 Token 除以总实测耗时（模型调用级，不含工具执行）。
Weighted Avg	加权平均
Streaming decode speed excluding TTFT wait.	不含首字等待（TTFT）的纯流式解码速度。
Formula: totalOutputTokens ÷ (totalTTFT + totalStreamingSeconds)	计算公式：总输出 Token ÷（首字延迟 + 流式耗时）
Speed metric mode	速度口径切换
Streaming	流式
Latest Call Speed	最近一次速度
Decode speed of the most recent valid timed model call.	最近一次有效计时模型调用的流式生成速度。
Latest	最近
Median Speed (p50)	中位数速度 p50
50th-percentile speed: half of valid calls streamed faster than this value and half slower.	第 50 百分位速度：一半有效调用快于该值、一半慢于该值，比平均值更抗极端波动。
Median p50	中位数 p50
Speed Range	速度波动范围
Lowest and highest streaming speeds observed across valid timed calls.	所有有效计时调用中观测到的最低与最高流式生成速度。
Range	范围
Visible Response Speed	可见输出速度
Net rate of visible reply tokens delivered to you, excluding internal thinking tokens.	剔除模型内部思考 Token 后，实际呈现在回复正文中的可见输出速度。
Formula: (outputTokens − thinkingTokens) ÷ streamingSeconds	计算公式：(总输出 Token − 思考 Token) ÷ 流式耗时
No timed streaming samples yet.	暂无有效流式耗时样本。
Cached and uncached calls averaged the exact same time-to-first-token (TTFT).	命中缓存与未命中缓存的平均首字延迟相同。
Cached vs Uncached TTFT Delta	缓存首字延迟变化幅度
All timed calls cached	全部计时调用均已命中缓存
No cached TTFT samples yet	暂无命中缓存的首字延迟样本
No valid TTFT samples yet	暂无有效首字延迟样本
Median TTFT (p50)	首字延迟中位数 p50
50th percentile first-token latency: typical wait time for a normal call.	第 50 百分位首字延迟，代表大多数正常调用的典型等待时间。
95th Percentile TTFT (p95)	95 分位慢尾首字延迟 p95
95% of calls responded faster than this; reflects worst-case slow-tail wait times.	95% 的调用首字延迟低于该值，用于衡量偶发卡顿或长上下文预填充的慢尾耗时。
Average Stream Duration	平均流式耗时
Average time spent streaming output tokens after the first token arrives (excludes TTFT).	收到首个 Token 之后持续流式输出内容的平均耗时（不含首字延迟）。
Avg Stream	平均流耗时
Generation Speed & TTFT	生成速度与首字延迟
Cached vs Uncached TTFT	首字延迟缓存对比
Warm (Cached)	热缓存（命中）
Warming	预热中
No data	无数据
The latest call hit the upstream prompt cache, reusing previously prefilled context.	最近一次调用已命中上游提示词热缓存，直接复用了已预填充的历史上下文。
The latest call wrote new entries into the prompt cache (cache creation > 0) so upcoming turns can hit it.	最近一次调用正在写入新的提示词缓存（缓存写入 > 0），后续轮次即可开始命中。
Provider telemetry reported 0 cache read tokens (measured cache miss), distinct from the local 5m idle TTL timer.	服务端实测缓存读取为 0（实测缓存未命中），与本地 5 分钟空闲 TTL 计时预测区分显示。
No prompt cache telemetry has been recorded for recent calls yet.	最近调用暂未记录到提示词缓存相关数据。
Latest Prompt Cache State (Provider-Observed)	最新提示词缓存状态（服务端实测）
Warm = cacheRead > 0 · Warming = cacheWrite > 0 · Cold = measured cache miss	口径：热缓存（缓存读取 > 0）· 预热中（缓存写入 > 0）· 实测缓存未命中（均为 0）
Idle timer unknown	空闲计时未知
Local 5m idle timer (<180s warm, ≥180s cooling, ≥300s cold); separate from provider reuse %.	本地 5 分钟空闲计时推算（<180s 热、≥180s 即将过期、≥300s 冷启动），与服务端实测复用率区分。
Additive prompt semantics: Total Prompt = Fresh Input + Cache Read + Cache Write	累加提示词口径：总提示词 = 新增输入 + 缓存读取 + 缓存写入
Cache Read	缓存读取
Fresh Input	新增输入
Cache Write	缓存写入
Cache Reuse Ratio	缓存复用率
Share of cache read tokens relative to total cache activity (reads + writes).	缓存读取量占总缓存操作（读取 + 写入）的比例，越高代表写入后的缓存被多次复用。
Formula: Cache Read ÷ (Cache Read + Cache Write)	计算公式：缓存读取 ÷ (缓存读取 + 缓存写入)
Reuse	复用
Additive Prompt Total	提示词总 Token
Total prompt volume sent across calls (Fresh Input + Cache Read + Cache Write).	所有调用发送的提示词总规模（新增输入 + 缓存读取 + 缓存写入）。
prompt tokens	提示词 tokens
Token-weighted hit rate	按 Token 加权命中率
Last-Turn vs Session Cache	上轮 vs 会话缓存
Compares the cache hit rate of the latest turn against the cumulative session average so sudden cache drops stand out immediately.	将最近一轮的缓存命中率与整个会话累计均值对比，方便第一时间发现缓存突然失效。
Last-Turn / Session Cache	上轮 / 会话缓存
Session	会话
Prompt Cache Efficiency & Savings	首字延迟与提示词缓存
Call Hit Ratio	命中调用
Estimated Cache Savings	缓存预计节省
Tokens served from cache and their estimated USD reference discount compared to paying full input pricing.	由提示词缓存命中的 Token 数量，以及按公开 API 标价折算相比全价输入节省的参考费用。
USD shown only for priced models (never fabricated for unpriced models)	仅对已定价模型显示金额，未定价模型不伪造 $0.00
Est. Cache Savings	缓存节省
Model Calls (Generator Metadata)	模型调用（生成器元数据）
Per-call token, latency, prompt cache, and model execution records emitted directly by Antigravity’s local model runner.	由 Antigravity 模型执行层直接上报的逐次模型调用精确数据，包含真实 Token、首字延迟、生成速度与缓存命中明细。
More accurate than estimated step counts; scoped to the active account	比步骤估算更精确，仅统计当前登录账号
Speed & First-Token Cache	生成速度与首字延迟缓存
Actual model reported in Generator Metadata for this call.	本次调用在 GM 元数据中记录的实际执行模型。
Thinking Token Share	思考 Token 占比
Thinking is a subset of Output (excluded from visible reply)	思考 Token 属于总输出的子集（不含在可见正文中）
Think	思考
Estimated via Base Model	按底座估算
Switch between Mapped Base and Strict Mode in Usage & Cost tab	可在「用量与费用」页切换「按底座估算」或「严格模式」
Unpriced Call	未定价调用
No verified public API rate (or call timestamp for a dated cutover) matched this call, so no dollar figure is guessed.	该调用未匹配到核实公开单价（或缺少调价日期），因此诚实显示未定价而不伪造金额。
Add a custom price in the Usage & Cost tab to estimate this model	可在「用量与费用」页填写自定义价格后重新估算
Unpriced	未定价
Short Sample Suppressed	短样本保护（已隐藏瞬时速度）
OK	成功
Error	失败
Auto-Retried Call	自动重试后成功
Errors & Retries	错误与重试
Slow TTFT	高首字延迟
High Cost	高费用
High Context	高上下文
Non-200 & Truncated	非 200 / 截断
Filter model calls by anomaly	按异常类型筛选模型调用
Net Context Delta (Net Δ)	上下文净增量 (Net Δ)
Net change in total prompt tokens compared to the previous call in the same conversation.	相比同一对话上一次调用，总提示词上下文 Token 的净增减量。
Positive = grew · Large negative = compaction or rewind	正数表示上下文增长 · 大幅负数通常代表自动压缩或回退
Prompt Cache Hit Rate	提示词缓存命中率
Percentage of total prompt tokens served from cache on this call, with Warm/Partial/Cold start tag.	本次调用直接命中提示词缓存的比例，并附带热缓存 / 部分 / 冷启动状态标签。
Warm ≥70% · Partial 10%–70% · Cold <10%	阈值：热缓存 ≥70% · 部分 10%–70% · 冷启动 <10%
API Reference Cost	API 参考费用
Estimated single-call cost at public per-1M API rates (not subscription billing).	按公开 API 每百万 Token 单价折算的单次估算参考费用（非订阅实际扣费）。
Time to First Token (TTFT)	首字延迟 (TTFT)
Wait time from request dispatch until the first streamed output token arrives.	发出请求后等待模型吐出第一个 Token 的耗时。
Model-Call Latency (TTFT + Stream)	模型调用总耗时（首字延迟 + 流式）
Measured model-call duration combining TTFT plus streaming time (excludes tool execution).	实测模型调用耗时，由首字延迟与流式输出耗时组成（不含工具执行耗时）。
Recent model calls time scope	最近模型调用时间范围
Today / Active Cycle	今日 / 当前周期
Recent All (Cross-Day)	近期全部（含跨日）
Show Recent All →	查看近期全部 →
Recent Model Calls	最近模型调用明细
Recent model calls table	最近模型调用明细表
Time	时间
Actual Model	实际模型
Input	输入
Net Δ	净增量 Δ
Output	输出
Cache Hit	缓存命中率
Cost	费用
Total	总耗时
Speed	速度
Status	状态
Turn Diagnostics	轮次诊断
Last-Turn Cache	上轮缓存
Session Cache	会话缓存
Turn diagnostics table	轮次诊断表
Turn	轮次
Model	模型
Net prompt token change compared to the previous turn.	相比上一轮总提示词上下文的净增减量。
TTFT	首字耗时
Account Model Errors	该账号此模型报错数
Shown when the Errors toggle above is enabled	开启上方「报错」开关后显示
Visible Response Speed	可见正文速度
Net output speed excluding internal thinking tokens.	剔除思考 Token 后的可见正文输出速度。
resp	可见
cached	命中缓存
Cache Hit	缓存命中
Toggle Per-Account Error Counts	切换账号报错次数显示
Show or hide the red +N error/retry badges next to each account row inside Model Stats cards.	控制是否在下方各模型卡片的账号行右侧显示红色 +N 报错/重试次数徽章。
Click to toggle visibility	点击切换显示或隐藏
Model Stats	模型统计
Checkpoint-Only Model	仅含检查点记录
This model appeared only in saved conversation checkpoints, with no live reasoning or tool steps in the current timeline.	该模型目前仅出现在历史检查点快照中，在当前活动时间线里没有实时推理或工具步骤。
Checkpoint-only model	仅含检查点记录
Aggregated GM telemetry and per-account call counts for this model.	此模型的 GM 实测性能指标与按账号拆分的今日调用汇总。
Recent Activity	最近操作
No recent activity for the current conversation yet.	当前对话暂时还没有可显示的最近操作。
Timeline is scoped to the currently active conversation.	下方时间线仅展示当前选中对话的步骤记录。
Timeline Legend	时间线图例
Click to pin & scroll legend	点击可钉住并滚动查看完整图例
Step Basics	步骤基础
Token Metrics	Token 指标
cache	缓存
Cache read	缓存读取
in	输入
Input tokens	输入 tokens
out	输出
Output tokens	输出 tokens
Estimated context 142k	估算上下文 142k
credits	积分
GM call credits	GM 调用积分
Performance	性能
TTFT	首字延迟
Stream	流式
Estimated Context	估算上下文
Estimated context	估算上下文
Model recorded for this timeline step.	此时间线步骤记录的执行模型。
AI actions (no user anchor)	AI 动作（缺少用户锚点）
AI Actions Without User Anchor	缺少用户锚点的 AI 动作
These AI reasoning or tool steps occurred before the oldest user message still retained in the recent-steps buffer, or were triggered autonomously without a direct user message.	这些推理或工具步骤早于最近操作缓存中保留的最早一条用户消息，或由后台/定时任务自主触发而没有对应的用户提问锚点。
Grouping fallback when no preceding USER_INPUT step is present	当步骤窗口前部缺少用户输入步骤时的自动分组
Estimated Context Growth	估算上下文增长趋势
Estimated context growth	估算上下文增长
Per-Call	每次调用
Conversations	对话分布
Active Account Share	当前账号贡献积分
Tool invoked by the agent across recorded conversations.	智能体在已记录对话中调用的工具。
Current Conversation Calls	当前对话调用次数
Tool discovered in the agent prompt catalog (built-in or MCP tool).	在智能体提示词工具目录中发现的内置或 MCP 工具。
Available in prompt tool catalog (not yet called)	已注册到工具目录（尚未调用）
Tool Catalog	工具目录
Clear Catalog	清空目录
Tool Call Ranking	工具调用排行
Unique Tools	工具种类
Total	合计
this session	本对话
Error Types	错误种类
Error Log	报错日志
credits used	积分消耗
calls with retries	含重试调用
types	种
entries	条
Copy all errors	复制全部错误
Error Details	错误详情
Original User Prompt	原始用户提示词
System Prompt Structure	系统提示词结构
Temperature	采样温度
Controls output randomness: 0 is deterministic, higher values increase variation.	控制输出随机性：0 更确定稳定，越高则越具多样性。
temperature	温度
firstTemperature	初始温度
Top-K Sampling	Top-K 采样
Restricts each token step to the K highest-probability candidates.	限制每一步只从概率最高的 K 个候选词中采样。
topK	Top K
Top-P (Nucleus) Sampling	Top-P 核采样
Samples from the smallest token set whose cumulative probability reaches P.	从累计概率达到 P 的最小候选集合中采样。
topP	Top P
maxOutputTokens	最大输出 tokens
stopPatterns	停止词
estimated usage	估算用量
estimated peak	估算峰值
Sampling temperature sent to the model: 0 is focused/deterministic, 1.0+ is more varied.	发送给模型的采样温度参数：0 更聚焦确定，1.0 及以上更具创造性与变化。
Generation Config	生成配置
Token Composition	Token 组成
total	总计
Latest estimated context token distribution	最新估算上下文 Token 分布
Context Intelligence	上下文情报
Waiting for AI response — context data will populate automatically after the first model call in this session.	等待 AI 回复中 — 上下文数据将在本次会话的首次模型调用后自动填充。
Model DNA	模型 DNA
Observed runtime profile of active models: prompt sections, sampling parameters (temperature/topK/topP), and estimated token composition.	当前活跃模型的运行时特征画像：包含系统提示词结构、采样参数（温度 / topK / topP）及估算 Token 分布。
expired	已过期
Unknown	未知
Quota Pool Reset Time	配额池重置时间
Today's Ledger	今日累计
Real-time incremental recording. Data is preserved even if the IDE clears conversation history.	实时增量记录。即使 IDE 清除对话历史，数据也不会丢失。
Settled (Quota Reset)	已结算（配额重置）
Usage windows automatically snapshotted when a 5-hour quota pool reset today, kept separate from the active cycle until midnight Calendar archival.	今日配额重置时自动冻结保存的用量窗口，与当前新周期分开统计，并在午夜统一归档到日历。
Settled Quota Cycles	已结算周期数
Merged into Calendar history at midnight rollover	跨日午夜自动归档进日历历史
Settled by quota reset. Will be archived to the calendar at midnight.	已在配额重置后结算，将于午夜归档到日历。
Model sharing this quota reset pool.	共享同一配额重置窗口的模型。
Pool Remaining Quota	配额池剩余比例
Remaining quota percentage has not been reported for this pool yet.	本地服务尚未上报此配额池的剩余百分比。
Idle Pool	未使用
No quota has been consumed in this pool yet (100% remaining), so no countdown timer is running.	此配额池尚未产生消耗（剩余 100%），暂未触发重置倒计时。
Trigger: all models in pool report remainingFraction = 1.0	口径：池内所有模型剩余配额均为 100%
Idle	未使用
Quota Ready	已就绪
The previous quota reset timestamp has elapsed — this pool is refreshed and ready to use.	上一轮配额重置时间已到，该配额池已恢复满额可随时使用。
Trigger: resetTime ≤ now on a previously used pool	口径：曾有消耗的配额池已过重置时刻
Ready	已就绪
Cached Snapshot	已缓存快照
Saved locally from when this account was last signed in; live quota updates resume when you switch back to it.	该账号当前未登录，此处显示的是上次在线时保存在本地的快照信息。
Cached	已缓存
Active Account	当前在线账号
Currently signed-in Antigravity account being polled live.	当前已登录且正在实时轮询配额与数据的 Antigravity 账号。
Active	在线
Cached Account	已缓存账号
Previously signed-in account cached locally so you can track its reset timers while using another account.	此前登录过并缓存在本地的账号快照，方便切号期间继续查看其重置倒计时。
Remove Cached Account	移除缓存账号
Deletes only the local cached snapshot for this inactive account; it does not sign out or affect your Google account.	仅从本地缓存列表中移除此非活跃账号快照，不会退出登录或影响账号本身。
Remove	移除
Not reported	未上报
Estimated Subscription Renewal	订阅到期倒计时
Edit billing day in the Account tab	可在「账号」页修改每月账单日
Expires today	今日到期
Account Status	账号状态
Token-weighted output generation speed across valid timed streaming calls.	所有有效流式耗时样本按 Token 加权计算的模型生成速度。
No timed streaming samples yet	暂无有效流式耗时样本
Generation Speed	生成速度
Average time to first token (TTFT) from sending a request until the first streamed token arrives.	发送请求后到收到首个返回 Token 的平均等待时间（首字延迟 TTFT）。
Average TTFT	平均首字延迟
Share of total prompt tokens served from prompt cache instead of fresh prefill.	全部提示词 Token 中由缓存读取直接命中、无需重新计算的比例。
No prompt token data yet	暂无提示词 Token 数据
Call Error ({0})	调用错误（{0}）
{0} of the total errors occurred inside the currently active conversation.	全部报错中有 {0} 次发生在当前选中的对话内。
Total prompt grew by {0} tokens compared with the previous call in this conversation.	相比本对话上一次调用，总提示词上下文净增加了 {0} tokens。
Total prompt shrank by {0} tokens — usually triggered by automatic context compaction, checkpoint summarization, or conversation rewind.	总提示词上下文大幅减少 {0} tokens，通常由自动压缩、检查点摘要或对话回退触发。
Total prompt decreased by {0} tokens compared with the previous call.	相比上一次调用，总提示词上下文减少了 {0} tokens。
{0}/{1} calls with valid timing	{0}/{1} 次调用含有效计时样本
Measured model-call phases only: TTFT {0} ({1}%) + Streaming {2} ({3}%). Tool execution is excluded.	仅展示实测模型调用阶段：首字延迟 {0}（{1}%）+ 流式生成 {2}（{3}%），不含工具执行耗时。
Cached calls had {0}% lower time-to-first-token (TTFT) than uncached calls.	命中提示词缓存时，首字延迟（TTFT）比未命中缓存时快 {0}%。
Cached calls averaged {0}% slower TTFT than uncached calls in this sample (often caused by larger prompts or upstream jitter).	当前样本中命中缓存的平均首字延迟比未命中慢 {0}%（通常因上下文更长或服务端抖动导致）。
Cached {0} vs Uncached {1} · Formula: (cached − uncached) ÷ uncached	命中 {0} vs 未命中 {1} · 口径：(命中 − 未命中) ÷ 未命中
{0} tokens ({1}%) served from upstream prompt cache.	共 {0} tokens（占 {1}%）直接从提示词缓存读取。
{0} tokens ({1}%) sent as uncached fresh prompt input.	共 {0} tokens（占 {1}%）作为未缓存的新增输入发送。
{0} tokens ({1}%) written to initialize or refresh prompt cache.	共 {0} tokens（占 {1}%）写入以创建或刷新提示词缓存。
Local: {0} · UTC: {1}	本地时间：{0} · UTC：{1}
Session: {0}	所属会话：{0}
Requested {0} · Responded by {1}	请求模型：{0} · 实际响应：{1}
Responded by {0}	实际响应模型：{0}
{0} of {1} output tokens ({2}%) were internal reasoning tokens.	本次 {1} 个输出 Token 中，有 {0} 个（{2}%）用于内部思考。
Estimated via base model: {0} public API reference rates.	按底座模型估算：{0} 的公开 API 参考单价。
Output was too short (<16 tokens or <0.3s stream) for a reliable tok/s reading. Raw estimate: {0}.	本次输出过短（<16 tokens 或 <0.3s 流式耗时），直接换算 tok/s 易产生失真尖峰。原始估算：{0}。
Noise gate: requires ≥16 output tokens and ≥0.3s stream · Observed {0} tok in {1}	过滤门槛：需 ≥16 输出 Token 且流式耗时 ≥0.3s · 本次实测 {0} tok / {1}
Retry ×{0}	重试 ×{0}
This request succeeded after {0} automatic {1} following transient upstream errors.	请求遇到临时上游异常，经客户端自动重试 {0} 次后成功完成。
No model calls recorded today yet ({0} cross-day {1} hidden).	今日暂无模型调用记录（已隐藏 {0} 条跨日历史调用）。
{0} {1} recorded today for {2} on {3}.	账号 {2} 今日在 {3} 上共记录到 {0} 次报错或重试。
{0}×	{0} 次
{0} checkpoint {1}	共 {0} 个检查点快照
{0} {1}	{0} 次报错
Turn {0}	第 {0} 轮
{0} calls · {1} → {2}	共 {0} 次调用 · {1} → {2}
{0} of the {1} GM credits in this conversation belong to the currently active account.	本对话共 {1} 积分，其中 {0} 积分归属于当前活跃账号。
{0} recorded GM {1} in this conversation.	此对话共包含 {0} 次已记录的 GM 模型调用。
{0} total {1}	累计调用 {0} 次
{0} of the {1} total calls to {2} happened in the currently active conversation.	工具 {2} 的 {1} 次总调用中，有 {0} 次来自当前选中的对话。
{0} conversations	{0} 个对话
Called {0} {1}	已调用 {0} 次
{0} {1}	{0} 次调用
{0} total ({1} in current conversation)	总计 {0} 次（其中当前对话 {1} 次）
{0} occurrences recorded	累计发生 {0} 次
Checkpoint {0}	检查点 {0}
Step {0}	步骤 {0}
Temperature (T={0})	采样温度（T={0}）
topK={0} · topP={1} · maxOut={2}	topK={0} · topP={1} · 最大输出={2}
{0} profile {1} inside	内含 {0} 张特征卡片
Time remaining until this model’s active quota pool resets ({0}).	距离此模型所属配额池下次重置的剩余时间（{0}）。
Each cycle represents one completed quota-reset window finalized today ({0} total).	每个周期对应今日一次配额重置前完成结算的用量分段（共 {0} 个）。
{0} models in pool	该配额池共 {0} 个模型
{0} More Models in Pool	此配额池另外 {0} 个模型
Total {0} models share this reset timer	共 {0} 个模型共享此配额窗口
{0}% Remaining	剩余配额 {0}%
Lowest remaining quota across the {0} models sharing this pool.	该配额池内 {0} 个共享模型中当前的最低剩余配额。
Resets at {0} · ≥50% green / 21–49% amber / ≤20% red	重置时间：{0} · ≥50% 充裕 / 21–49% 偏低 / ≤20% 紧缺
Last seen: {0}	上次同步：{0}
Calculated locally from your saved monthly billing day (day {0} of each month) — not fetched from Google billing.	根据你在本地设置的每月账单日（每月 {0} 日）推算，并非从 Google 账单服务器读取。
{0}d until expiry	{0} 天后到期`;
const ACT_BI_ROWS = ACT_BI_CATALOG.split("\n").map(line => line.split("\t"));
const fmt_actBi = (s: string, a: Array<string | number | undefined>): string => a.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(a[Number(i)] ?? '')) : s;
const actBi = (idx: number, ...a: Array<string | number | undefined>): string => tBi(fmt_actBi(ACT_BI_ROWS[idx][0], a), fmt_actBi(ACT_BI_ROWS[idx][1], a));
const actBiHtml = (idx: number, ...a: Array<string | number | undefined>): string => tBiHtml(fmt_actBi(ACT_BI_ROWS[idx][0], a), fmt_actBi(ACT_BI_ROWS[idx][1], a));

const ACT_TPL_CATALOG = "<p class=\"empty-msg\">\u001f</p>\u001e<div class=\"act-col\">\u001f</div>\u001e<span class=\"act-stat-sub\">\u001f/\u001f</span>\u001e <span class=\"err-delta\" \u001f>+\u001f</span>\u001e<div class=\"act-summary-bar\">\u001f \u001f \u001f \u001f \u001f \u001f \u001f</div>\u001e<div class=\"act-summary-bar\">\u001f \u001f \u001f \u001f \u001f \u001f \u001f \u001f</div>\u001e<span class=\"turn-start-pill is-\u001f\u001f\" data-turn-start=\"\u001f\" \u001f>\u001f</span>\u001e<span class=\"rc-delta rc-delta-pos\" data-delta-tokens=\"\u001f\" \u001f>+\u001f</span>\u001e<span class=\"\u001f\" data-delta-tokens=\"\u001f\" \u001f>−\u001f</span>\u001e<span class=\"telemetry-miss-chip\u001f\" data-cache-miss-cause=\"\u001f\" data-cause-confidence=\"\u001f\">\u001f\u001f</span>\u001e<span class=\"telemetry-pill\" data-speed-coverage=\"\u001f/\u001f\" \u001f tabindex=\"0\"><span>\u001f: \u001f/\u001f \u001f</span></span>\u001e<span class=\"telemetry-pill\" data-speed-coverage=\"0/\u001f\" \u001f tabindex=\"0\"><span>\u001f</span></span>\u001e<span class=\"telemetry-hero-meta\" \u001f tabindex=\"0\"><span>\u001f \u001f</span></span>\u001e<div class=\"telemetry-speed-switch\" role=\"group\" aria-label=\"\u001f\" data-setting-switch=\"speedMetricMode\" data-speed-metric-mode=\"\u001f\"> <button type=\"button\" class=\"telemetry-mode-btn\u001f\" data-action=\"setOverviewSetting\" data-setting-key=\"speedMetricMode\" data-setting-value=\"decode\" aria-pressed=\"\u001f\">\u001f</button> <button type=\"button\" class=\"telemetry-mode-btn\u001f\" data-action=\"setOverviewSetting\" data-setting-key=\"speedMetricMode\" data-setting-value=\"e2e\" aria-pressed=\"\u001f\">\u001f</button></div><p class=\"telemetry-scope-hint\" data-speed-scope=\"model_call\">\u001f</p>\u001e<div class=\"phase-bar-wrap\" data-phase-source=\"\u001f\" data-phase-scope=\"\u001f\" \u001f tabindex=\"0\"><div class=\"phase-bar-head\"><span>\u001f</span><span>\u001f \u001f% · \u001f \u001f%</span></div><div class=\"phase-bar-track\"><span class=\"phase-seg-ttft\" style=\"width:\u001f%\"></span><span class=\"phase-seg-stream\" style=\"width:\u001f%\"></span></div></div>\u001e<div class=\"telemetry-subitem\" \u001f><span class=\"telemetry-sub-label\">\u001f</span><span class=\"telemetry-sub-val\">\u001f</span></div>\u001e<div class=\"telemetry-subitem\" \u001f tabindex=\"0\"><span class=\"telemetry-sub-label\">\u001f</span><span class=\"telemetry-sub-val\">\u001f</span></div>\u001e<div class=\"telemetry-subgrid\">\u001f</div>\u001e<p class=\"telemetry-empty-note\">\u001f</p>\u001e<span class=\"telemetry-delta-pill \u001f\" \u001f tabindex=\"0\">\u001f\u001f%</span>\u001e<div class=\"telemetry-ttft-row\"><div class=\"telemetry-ttft-row-head\"><span class=\"telemetry-ttft-label\">\u001f</span><span class=\"telemetry-ttft-val\">\u001f<span class=\"telemetry-sample-n\">(n=\u001f)</span></span></div><div class=\"telemetry-bar-track\"><span class=\"telemetry-bar-fill \u001f\" style=\"width:\u001f%\"></span></div></div>\u001e<div class=\"telemetry-ttft-rows\">\u001f\u001f</div>\u001e<div class=\"telemetry-ttft-rows\">\u001f<p class=\"telemetry-single-note\">\u001f</p></div>\u001e<p class=\"telemetry-single-note\"><span>\u001f \u001f–\u001f</span></p>\u001e<p class=\"telemetry-single-note\">\u001f</p>\u001e<p class=\"telemetry-ttft-foot\">\u001f</p>\u001e<div class=\"telemetry-ledger-card telemetry-card-speed\" data-speed-mode=\"\u001f\"><div class=\"telemetry-card-head\"><span class=\"telemetry-card-title-wrap\">\u001f<h3 class=\"telemetry-card-title\">\u001f</h3></span> \u001f</div><div class=\"telemetry-hero-row\"\u001f> <span class=\"telemetry-hero-val\u001f\">\u001f</span> \u001f</div>\u001f \u001f \u001f<div class=\"telemetry-ttft-block\"><div class=\"telemetry-subhead\"><span class=\"telemetry-subhead-title\">\u001f</span> \u001f</div>\u001f \u001f</div></div>\u001e<span class=\"telemetry-warmth-badge is-\u001f\" data-cache-source=\"provider_measured\" \u001f tabindex=\"0\"><span>\u001f</span></span>\u001e<div class=\"telemetry-ledger-row\"><span class=\"telemetry-ledger-key\">\u001f</span><span class=\"telemetry-ledger-val-group\">\u001f</span></div>\u001e<span class=\"telemetry-cache-seg telemetry-cache-seg-read\" style=\"width:\u001f%\" \u001f tabindex=\"0\"></span>\u001e<span class=\"telemetry-cache-seg telemetry-cache-seg-fresh\" style=\"width:\u001f%\" \u001f tabindex=\"0\"></span>\u001e<span class=\"telemetry-cache-seg telemetry-cache-seg-write\" style=\"width:\u001f%\" \u001f tabindex=\"0\"></span>\u001e<span class=\"telemetry-ledger-sub\" \u001f><span>· \u001f \u001f</span></span>\u001e<span class=\"telemetry-savings-usd\">· \u001f</span>\u001e<span class=\"telemetry-hero-meta\" \u001f><span>\u001f \u001f</span></span>\u001e<span class=\"telemetry-hero-meta\"><span>\u001f</span></span>\u001e<div class=\"telemetry-ledger-row\" data-turn-cache-comparison=\"true\"><span class=\"telemetry-ledger-key\" \u001f>\u001f</span> <span class=\"telemetry-ledger-val-group\"><b>\u001f</b> \u001f<span class=\"telemetry-ledger-sub\">· \u001f \u001f</span></span></div>\u001e<div class=\"telemetry-ledger-card telemetry-card-cache\"><div class=\"telemetry-card-head\"><span class=\"telemetry-card-title-wrap\">\u001f<h3 class=\"telemetry-card-title\">\u001f</h3></span> \u001f</div><div class=\"telemetry-hero-row\"><span class=\"telemetry-hero-val\u001f\" data-cache-source=\"provider_measured\">\u001f</span> \u001f</div><div class=\"telemetry-cache-bar-wrap\"><div class=\"telemetry-cache-bar-track\">\u001f\u001f\u001f</div><div class=\"telemetry-cache-legend\"><span class=\"telemetry-legend-item\"><span class=\"telemetry-legend-dot telemetry-legend-dot-read\"></span><span>\u001f</span></span> <span class=\"telemetry-legend-item\"><span class=\"telemetry-legend-dot telemetry-legend-dot-fresh\"></span><span>\u001f</span></span> \u001f</div></div><div class=\"telemetry-ledger-rows\">\u001f \u001f<div class=\"telemetry-ledger-row\"><span class=\"telemetry-ledger-key\">\u001f</span> <span class=\"telemetry-ledger-val-group\"><b>\u001f</b><span class=\"telemetry-ledger-sub\"><span>\u001f \u001f</span>\u001f</span></span></div><div class=\"telemetry-ledger-row\"><span class=\"telemetry-ledger-key\">\u001f</span> <span class=\"telemetry-ledger-val-group\"><span><b>\u001f / \u001f</b> \u001f</span>\u001f</span></div><div class=\"telemetry-ledger-row\"><span class=\"telemetry-ledger-key\" \u001f>\u001f</span> <span class=\"telemetry-ledger-val-group\">\u001f</span></div></div></div>\u001e<section class=\"telemetry-ledger-section\" id=\"telemetryLedgerSection\"><h2 class=\"act-section-title\">\u001f<span>\u001f</span> <span class=\"act-badge\" \u001f tabindex=\"0\">\u001f</span></h2><div class=\"telemetry-ledger-grid\">\u001f \u001f</div></section>\u001e<time class=\"rc-time\" datetime=\"\u001f\"><span class=\"rc-date\">\u001f</span> <span class=\"rc-hms\">\u001f</span></time>\u001e<span class=\"rc-role-wrap\"><span>\u001f</span>\u001f</span>\u001e\u001f<span class=\"rc-sub\" \u001f>(\u001f \u001f%)</span>\u001e<span class=\"rc-cost-val\"\u001f>\u001f</span>\u001e<span class=\"rc-unpriced\" \u001f tabindex=\"0\">\u001f</span>\u001e<span class=\"phase-bar-inline\" data-phase-source=\"\u001f\" data-phase-scope=\"\u001f\"><span class=\"phase-seg-ttft\" style=\"width:\u001f%\"></span><span class=\"phase-seg-stream\" style=\"width:\u001f%\"></span></span>\u001e<span class=\"rc-muted\" data-speed-state=\"waiting\">\u001f</span>\u001e<span class=\"rc-short-sample\" data-short-sample=\"true\" \u001f tabindex=\"0\">\u001f</span>\u001e<tr data-gm-anomalies=\"\u001f\" data-has-anomaly=\"\u001f\" data-rc-scope-row=\"\u001f\"\u001f><td class=\"rc-muted rc-time-cell\"\u001f>\u001f</td><td class=\"rc-model-cell\" \u001f>\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td class=\"rc-num\">\u001f</td><td><span class=\"rc-status \u001f\"\u001f><span class=\"rc-status-dot\" aria-hidden=\"true\"></span><span>\u001f</span></span></td></tr>\u001e<button type=\"button\" class=\"gm-anomaly-pill\u001f\u001f\" data-action=\"gmFilterAnomaly\" data-anomaly-kind=\"\u001f\" aria-pressed=\"\u001f\"><span>\u001f</span><span class=\"gm-anomaly-count\">\u001f</span></button>\u001e<div class=\"rc-scope-bar\" data-rc-scope-bar=\"true\" role=\"group\" aria-label=\"\u001f\"> <label for=\"rcScopeTodayRadio\" class=\"rc-scope-pill\u001f\" data-action=\"toggleRecentCallsScope\" data-rc-scope-value=\"today\"> <span>\u001f</span> <span class=\"rc-scope-pill-count\">\u001f</span> </label> <label for=\"rcScopeAllRadio\" class=\"rc-scope-pill\u001f\" data-action=\"toggleRecentCallsScope\" data-rc-scope-value=\"all\"> <span>\u001f</span> <span class=\"rc-scope-pill-count\">\u001f</span> </label></div>\u001e<details class=\"recent-calls-card\" id=\"recentCallsLedger\" data-rc-scope=\"\u001f\" data-rc-today-count=\"\u001f\" data-rc-all-count=\"\u001f\" open><summary class=\"recent-calls-summary\"><span class=\"recent-calls-title\">\u001f<span>\u001f</span></span> <span class=\"recent-calls-count\">\u001f</span></summary><input type=\"radio\" name=\"rcScopeMode\" id=\"rcScopeTodayRadio\" class=\"sr-only rc-scope-radio\" value=\"today\"\u001f> <input type=\"radio\" name=\"rcScopeMode\" id=\"rcScopeAllRadio\" class=\"sr-only rc-scope-radio\" value=\"all\"\u001f> \u001f \u001f<div class=\"recent-calls-table-wrap\" tabindex=\"0\" role=\"region\" aria-label=\"\u001f\"><table class=\"recent-calls-table\"><thead><tr><th>\u001f</th><th>\u001f</th><th class=\"rc-num\">\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th class=\"rc-num\">\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th>\u001f</th></tr></thead><tbody>\u001f</tbody></table></div>\u001f</details>\u001e<details class=\"recent-calls-card\" id=\"turnDiagnosticsLedger\" open><summary class=\"recent-calls-summary\"><span class=\"recent-calls-title\"><span>\u001f</span> \u001f</span> <span class=\"recent-calls-count\">\u001f \u001f · \u001f \u001f</span></summary><div class=\"recent-calls-table-wrap\" tabindex=\"0\" role=\"region\" aria-label=\"\u001f\"><table class=\"recent-calls-table\"><thead><tr><th>\u001f</th><th>\u001f</th><th class=\"rc-num\">\u001f</th><th class=\"rc-num\" \u001f>\u001f</th><th class=\"rc-num\">\u001f</th><th class=\"rc-num\">\u001f</th><th class=\"rc-num\">\u001f</th><th class=\"rc-num\">\u001f</th></tr></thead><tbody>\u001f</tbody></table></div></details>\u001e<div class=\"act-card-row act-card-row-cost\"><span>\u001f <span>\u001f</span></span><span class=\"val val-cost\">\u001f</span></div>\u001e<span class=\"gm-account-err\" \u001f>+\u001f</span>\u001e<div class=\"gm-account-row\u001f\"><span class=\"gm-account-label\">\u001f \u001f</span><span class=\"gm-account-count\">\u001f\u001f</span></div>\u001e<span class=\"val val-speed act-card-val-stack\"><span>\u001f</span>\u001f</span>\u001e<span class=\"val val-speed\">\u001f</span>\u001e<span class=\"act-card-sub\"><span>\u001f \u001f</span></span>\u001e<span class=\"val val-time act-card-val-stack\"><span>\u001f</span>\u001f</span>\u001e<span class=\"val val-time\">\u001f</span>\u001e<div class=\"act-card-row\"><span>\u001f <span>\u001f</span></span><span class=\"val val-time\">\u001f</span></div>\u001e<div class=\"act-card-row\"><span>\u001f <span>\u001f</span></span><span class=\"val val-out\">\u001f</span></div>\u001e<div class=\"act-card-row\"><span>\u001f <span>\u001f</span></span><span class=\"val val-cache\">\u001f</span></div>\u001e<div class=\"act-card-row\"><span>\u001f <span>\u001f</span></span><span class=\"val val-cache-write\">\u001f</span></div>\u001e<div class=\"act-card-row\"><span>\u001f <span>\u001f</span></span><span class=\"val val-credits\">\u001f <span class=\"act-credit-calls\"><span>(\u001f)</span></span></span></div>\u001e<div class=\"act-card-row\"><span>\u001f <span>\u001f</span></span><span class=\"val val-hit\"><span>\u001f</span><span class=\"act-credit-calls\">· \u001f/\u001f</span></span></div>\u001e<button type=\"button\" class=\"model-stats-err-toggle is-off\" id=\"modelStatsErrToggle\" \u001f>\u001f <span>\u001f</span></button>\u001e<h2 id=\"gm-recent-activity\" class=\"act-section-title\">\u001f<span>\u001f</span></h2><p class=\"empty-msg\">\u001f</p>\u001e<div class=\"act-tl-help-group-label\">\u001f</div>\u001e<div class=\"act-tl-help-row\"><div class=\"act-tl-help-sample\">\u001f</div><div class=\"act-tl-help-desc\">\u001f</div></div>\u001e<span class=\"act-tl-gm-tag act-tl-gm-cache\"><span>176k \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-in\"><span>1.3k \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-out\"><span>117 \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-ctx\"><span>\u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-credit\"><span>9 \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-ttft\"><span>\u001f 1.20s</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-stream\"><span>\u001f 2.50s</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-cache-hit\"><span>\u001f 82.0%</span></span>\u001e<h2 id=\"gm-recent-activity\" class=\"act-section-title\"><svg class=\"act-icon act-icon-good\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><polyline points=\"12 6 12 12 16 14\"/></svg><span>\u001f</span>\u001f\u001f</h2>\u001f<div class=\"act-timeline\" tabindex=\"0\">\u001e<span class=\"act-tl-dur\">\u001f</span>\u001e<span class=\"act-tl-user\">\"\u001f\"</span>\u001e<span class=\"act-tl-tool-name\">\u001f</span><span class=\"act-tl-detail\">\u001f</span>\u001e<span class=\"act-tl-tool-name\">\u001f</span>\u001e<span class=\"act-tl-ai-preview\">\u001f</span>\u001e<span class=\"act-tl-detail\">\u001f</span>\u001e<span class=\"act-tl-step-idx\">#\u001f</span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-cost\">\u001f$\u001f</span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-cache\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-cache-hit\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-in\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-out\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-ctx\" \u001f>\u001f \u001f</span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-retry\"><span>\u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-credit\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-tool\">\u001f<span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-speed\">\u001f</span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-ttft\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-tag act-tl-gm-stream\"><span>\u001f \u001f</span></span>\u001e<span class=\"act-tl-gm-status\">\u001f</span>\u001e\u001f<span class=\"act-tl-gm\">\u001f</span>\u001e<span class=\"seg-chip seg-chip-retry\"><span>\u001f</span></span>\u001e<span class=\"seg-chip seg-chip-credits\"><span>\u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-tools\">\u001f<span>\u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-tools\">\u001f<span>\u001f</span></span>\u001e<span class=\"seg-chip seg-chip-calls\"><span>\u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-speed\">\u001f</span>\u001e<span class=\"seg-chip seg-chip-ttft\"><span>\u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-cost\">$\u001f</span>\u001e<span class=\"seg-chip seg-chip-cache-hit\"><span>\u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-cache\"><span>\u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-tok\"><span>\u001f \u001f · \u001f \u001f</span></span>\u001e<span class=\"seg-chip seg-chip-ctx\" \u001f>\u001f \u001f</span>\u001e<span class=\"seg-chips\">\u001f</span>\u001e<details class=\"act-tl-turn\" id=\"turn-\u001f\"\u001f>\u001e<span class=\"act-tl-turn-text\"\u001f>\u001f</span>\u001e<line class=\"act-trend-grid\" x1=\"\u001f\" y1=\"\u001f\" x2=\"\u001f\" y2=\"\u001f\" />\u001e<h2 class=\"act-section-title\">\u001f <span class=\"act-badge\">\u001f</span></h2><div class=\"act-trend-container\" \u001f tabindex=\"0\"><svg class=\"act-trend-svg\" viewBox=\"0 0 \u001f \u001f\" preserveAspectRatio=\"none\">\u001f<polygon class=\"act-trend-area\" points=\"\u001f\"/><polyline class=\"act-trend-line\" points=\"\u001f\" fill=\"none\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></svg><div class=\"act-trend-labels\"><span>\u001f</span><span>\u001f \u001f</span><span>\u001f</span></div></div>\u001e<h2 class=\"act-section-title\"><span>\u001f</span></h2><div class=\"act-conv-list\" tabindex=\"0\">\u001e<span class=\"act-conv-meta-chip act-conv-credits\"><b>\u001f</b> <span>\u001f</span>\u001f</span>\u001e<div class=\"act-conv-item\" \u001f> <span class=\"act-conv-title-chip\">\u001f</span><div class=\"act-conv-meta\"><span class=\"act-conv-meta-chip\">\u001f <b>\u001f</b></span> \u001f \u001f</div></div>\u001e<li class=\"tool-rank-row\"><span class=\"tool-rank-idx\">\u001f</span> <span class=\"tool-rank-name\" \u001f>\u001f</span> <span class=\"tool-rank-bar-wrap\"><span class=\"tool-rank-bar\" style=\"width:\u001f%\"></span></span> <span class=\"tool-rank-count\">\u001f\u001f</span></li>\u001e<span class=\"tool-cat-chip\" \u001f tabindex=\"0\"><span class=\"tool-cat-chip-text\">\u001f</span></span>\u001e<details class=\"tool-cat-section\" id=\"toolCatSection\"><summary class=\"tool-cat-header\">\u001f <span>\u001f</span> <span class=\"act-badge\">\u001f</span></summary><div class=\"tool-cat-chips\">\u001f</div><div class=\"tool-cat-footer\"><button class=\"tool-cat-clear-btn\" id=\"clearToolCatalogBtn\"> \u001f <span>\u001f</span> </button></div></details>\u001e<div class=\"tool-rank-section\"><h3 class=\"act-section-title\">\u001f <span>\u001f</span> <span class=\"act-badge\"><span>\u001f</span></span></h3><ul class=\"tool-rank-list\">\u001f<li class=\"tool-rank-summary\"><span>\u001f: <b>\u001f</b></span> <span>\u001f: <b>\u001f</b></span> \u001f</li></ul>\u001f</div>\u001e<span class=\"err-delta\"> +\u001f</span>\u001e<span class=\"gm-err-tag \u001f\" \u001f tabindex=\"0\">\u001f ×\u001f\u001f</span>\u001e <span class=\"err-delta\">+\u001f \u001f</span>\u001e<span class=\"gm-ue-time\">\u001f</span>\u001e<details class=\"gm-err-expand gm-ue-row\" id=\"\u001f-\u001f\"><summary class=\"gm-ue-summary\"><span class=\"gm-ue-idx\">#\u001f</span> <span class=\"gm-err-tag \u001f gm-ue-code\">\u001f</span> \u001f <span class=\"gm-ue-msg-preview\">\u001f</span></summary><div class=\"gm-err-msg gm-err-msg-full gm-ue-full\">\u001f</div></details>\u001e<details class=\"gm-ue-section\" id=\"ue-catalog\"><summary class=\"gm-ue-header\">\u001f <span>\u001f</span> <span class=\"act-badge\"><span>\u001f \u001f</span></span></summary><div class=\"gm-ue-list\">\u001f</div></details>\u001e<details class=\"gm-ue-section\" id=\"err-log\" open><summary class=\"gm-ue-header\">\u001f <span>\u001f</span> <span class=\"act-badge\"><span>\u001f \u001f</span></span></summary><div class=\"gm-ue-list\">\u001f</div></details>\u001e<div class=\"gm-ue-section\"><div class=\"gm-ue-list\">\u001f</div></div>\u001e<div class=\"gm-err-overhead\">\u001f</div>\u001e<button type=\"button\" class=\"gm-ue-copy-btn\" id=\"copyAllErrors\" aria-label=\"\u001f\"><span class=\"gm-ue-tooltip\" aria-hidden=\"true\">\u001f</span>\u001f</button>\u001e<div class=\"gm-err-codes\">\u001f</div>\u001e<div class=\"ci-raw-header\">\u001f</div><div class=\"ci-raw-content\">\u001f</div>\u001e<div class=\"ci-raw-content\">\u001f</div>\u001e<span class=\"cp-card-num \u001f\">#\u001f</span>\u001e<span class=\"ci-icon \u001f\">\u001f</span>\u001e<span class=\"cp-card-chip cp-card-chip-step\">\u001f</span>\u001e<span class=\"cp-card-chip cp-card-chip-tok\">\u001f tokens</span>\u001e<span class=\"ci-dna-chip\">\u001f</span>\u001e<span class=\"cp-card-chip cp-card-chip-step\"><span>\u001f \u001f</span></span>\u001e<div class=\"ci-cfg-row\"><span class=\"ci-cfg-label\">\u001f</span><span class=\"ci-cfg-val\">\u001f</span></div>\u001e<div class=\"ci-cap-box\"><div class=\"ci-cfg-row\"><span class=\"ci-cfg-label\" \u001f>\u001f</span> <span class=\"ci-cfg-val\">\u001f / \u001f</span></div><div class=\"ci-cap-track\"><div class=\"ci-cap-fill\" style=\"width:\u001f%;background:\u001f\"></div></div><div class=\"ci-cap-meta\">\u001f% \u001f · \u001f \u001f</div></div>\u001e<span class=\"cp-card-chip cp-card-chip-step\" \u001f>\u001f \u001f</span>\u001e<span class=\"ci-dna-chip\">\u001f <b>\u001f</b></span>\u001e<div class=\"ci-dna-chips ci-bd-children\">\u001f</div>\u001e<div class=\"ci-bd-item\"><div class=\"ci-cfg-row\"><span class=\"ci-bd-label-wrap\"><span class=\"ci-bd-dot\" style=\"background:\u001f\"></span><span class=\"ci-cfg-label\">\u001f</span></span> <span class=\"ci-cfg-val\">\u001f (\u001f%)</span></div><div class=\"ci-bd-track\"><div class=\"ci-bd-fill\" style=\"width:\u001f%;background:\u001f\"></div></div>\u001f</div>\u001e<details class=\"cp-card\" id=\"ciDna-tb\" data-ci-type=\"dna_tokens\"><summary class=\"cp-card-header\"><span class=\"ci-icon ci-tone-accent\">\u001f</span> <span class=\"ci-title-label\">\u001f</span> <span class=\"cp-card-chip cp-card-chip-tok\"><span>\u001f \u001f</span></span></summary><div class=\"cp-card-body is-structured\"><div class=\"ci-model-sub\">\u001f</div>\u001f</div></details>\u001e<details class=\"ci-section\" id=\"ciSection\"><summary class=\"ci-section-header\">\u001f<span>\u001f</span></summary><div class=\"cp-viewer\"><div class=\"ci-empty\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4M12 8h.01\"/></svg>\u001f</div></div></details>\u001e<details class=\"ci-section\" id=\"ciSection\"><summary class=\"ci-section-header\">\u001f<span>\u001f</span> <span class=\"ci-badges\">\u001f</span></summary><div class=\"cp-viewer\" tabindex=\"0\">\u001f</div></details>\u001e<span class=\"pending-model-chip ledger-model-chip\">\u001f <b>\u001f</b>\u001f</span>\u001e<span class=\"ledger-acct-email\">\u001f</span>\u001e<span class=\"pending-stat\">\u001f <b>\u001f</b></span>\u001e<span class=\"pending-stat pending-stat-cost\">\u001f <b>$\u001f</b></span>\u001e<div class=\"pending-archive-panel today-ledger-panel\"><div class=\"pending-archive-header today-ledger-header\">\u001f <span>\u001f</span> <span class=\"pending-archive-count\">\u001f \u001f</span></div>\u001f<div class=\"ledger-acct-cards\">\u001f</div><div class=\"pending-archive-note\">\u001f</div></div>\u001e<span class=\"pending-model-chip settled-model-chip\">\u001f <b>\u001f</b></span>\u001e<span class=\"acct-quota-wrap\" \u001f tabindex=\"0\"><span class=\"acct-quota-bar\"></span><span class=\"acct-quota-pct is-unknown\">—</span></span>\u001e<span class=\"acct-quota-wrap\" \u001f tabindex=\"0\"><span class=\"acct-quota-bar\"><span class=\"acct-quota-fill \u001f\" style=\"width:\u001f%\"></span></span><span class=\"acct-quota-pct\u001f\">\u001f%</span></span>\u001e<div class=\"acct-pool-row acct-pool-idle\"><div class=\"acct-pool-models\">\u001f\u001f</div><span class=\"acct-reset-countdown acct-reset-idle\" \u001f tabindex=\"0\">\u001f</span></div>\u001e<div class=\"acct-pool-row\"><div class=\"acct-pool-models\">\u001f\u001f</div><span class=\"acct-reset-countdown acct-reset-countdown-expired\" \u001f tabindex=\"0\">\u001f</span></div>\u001e<div class=\"acct-pool-row\"><div class=\"acct-pool-models\">\u001f\u001f</div><span class=\"acct-reset-countdown\u001f\">\u001f</span> \u001f</div>\u001e<div class=\"acct-pools\">\u001f</div>\u001e<div class=\"acct-reset\"><span class=\"acct-tag-cached\" \u001f tabindex=\"0\">\u001f</span></div>\u001e<span class=\"acct-credit-unknown\">\u001f</span>\u001e<span class=\"acct-credit-chip\"><span>\u001f</span> \u001f</span>\u001e<div class=\"acct-credits\">\u001f</div>\u001e<span class=\"acct-credit-chip acct-expiry-chip is-today\" \u001f tabindex=\"0\"><span>\u001f</span></span>\u001e<span class=\"acct-credit-chip acct-expiry-chip\" \u001f tabindex=\"0\"><span>\u001f</span></span>\u001e<div class=\"acct-panel\"><div class=\"acct-panel-header\">\u001f <span>\u001f</span> <span class=\"acct-panel-count\">(\u001f)</span></div>\u001f</div>";
const ACT_TPL_ROWS = ACT_TPL_CATALOG.split("\x1e").map(r => r.split("\x1f"));
const actTpl = (idx: number, ...v: unknown[]): string => {
    const p = ACT_TPL_ROWS[idx];
    let out = p[0];
    for (let i = 0; i < v.length; i++) { out += `${v[i]}` + p[i + 1]; }
    return out;
};

function getLocalizedToolDesc(toolName: string): string {
    const entry = Object.hasOwn(TOOL_DESC_ENTRIES, toolName) ? TOOL_DESC_ENTRIES[toolName] : undefined;
    return entry ? tBi(entry[0], entry[1]) : '';
}

// ─── Account Snapshot Type ───────────────────────────────────────────────────

/** A quota reset pool — models sharing the same reset time. */
export interface ResetPool {
    /** ISO timestamp when this pool resets */
    resetTime: string;
    /** Model labels in this pool (e.g. ["Claude 3.5 Sonnet", "GPT-4o"]) */
    modelLabels: string[];
    /** Model IDs in this pool (for stable language-independent matching) */
    modelIds: string[];
    /** Whether at least one model in this pool has consumed quota (remainingFraction < 1.0) */
    hasUsage?: boolean;
    /** Minimum remaining quota percentage across all models in this pool (0–100). undefined = unknown */
    remainingPercent?: number;
    /** Optional canonical pool key (`'gemini' | 'premium'`). */
    pool?: string;
    /** Optional preformatted implied `$` value text for this pool. */
    impliedQuotaValueText?: string;
}

/** Snapshot of an account's key status, cached per-email for multi-account display. */
export interface AccountSnapshot {
    /** Account email — natural unique key (redacted when privacy mask is ON) */
    email: string;
    /** Opaque per-session account handle used in DOM attributes & actions instead of plaintext email */
    accountHandle?: string;
    /** Display name */
    name: string;
    /** Plan tier name (e.g. "Pro", "Free") */
    planName: string;
    /** Tier display name */
    tierName: string;
    /** Earliest quota reset time ISO across all models (the soonest expiring pool) */
    earliestResetTime: string;
    /** All distinct reset times across model pools (for multi-pool visibility) */
    allResetTimes: string[];
    /** Per-pool breakdown: each pool has a resetTime and the model labels sharing it */
    resetPools: ResetPool[];
    /** Whether this is the currently active (logged-in) account */
    isActive: boolean;
    /** Last time this snapshot was updated (ISO timestamp) */
    lastSeen: string;
    /** Available credit balances (e.g. Google One AI credits) */
    credits?: { creditType: string; creditAmount: number | null }[];
    /** Optional per-pool implied quota value summary keyed by pool (`gemini`, `premium`). */
    quotaCapsByPool?: Record<string, string>;
}

export interface AccountStatusPanelOptions {
    /** When true, mask account names/emails, use opaque popover keys, and never emit plaintext `data-email`. */
    privacyMasked?: boolean;
    /** v1.18.4: Optional pre-projected implied quota cap summary for the active account. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** v1.18.4: Optional raw `QuotaCapEstimator` or persisted state for per-account pool cap lookup. */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    displayCurrency?: CurrencyInput;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
}

export type GmAnomalyFilterSelection = 'all' | 'any' | GmAnomalyKind;

export interface GMDataTabOptions {
    /** When true, redact account names/emails in GM model cards and today's ledger panel. */
    privacyMasked?: boolean;
    /** Active GM anomaly filter for Recent Calls Ledger (`'all' | 'any' | GmAnomalyKind`). Default: `'all'`. */
    anomalyFilter?: GmAnomalyFilterSelection;
    /** Optional pre-evaluated Prompt Cache 5m Idle TTL state (derived from latest call when omitted). */
    cacheTtl?: PromptCacheTtlEvaluation | null;
    /** Active model-call speed mode (`'decode'` default or `'e2e'`). */
    speedMetricMode?: SpeedMetricMode;
    /** Optional 10-currency display configuration for per-call costs (default `'USD'`). */
    currency?: CurrencyInput;
    /** Deterministic clock override (ms) for Prompt Cache 5m Idle TTL heuristic and Today scope filter. */
    nowMs?: number;
    /** Active Recent Model Calls time scope (`'today'` default for Today/Active Cycle, or `'all'` for Recent All Cross-Day). */
    recentCallsScope?: 'today' | 'all';
}

function maskActivityEmail(email: string): string {
    const trimmed = (email || '').trim();
    if (!trimmed) { return '***'; }
    const atIdx = trimmed.indexOf('@');
    if (atIdx < 0) { return trimmed.startsWith('acct_') || /^Account\s+#\d+$/i.test(trimmed) ? trimmed : '***'; }
    const local = trimmed.slice(0, atIdx);
    const domain = trimmed.slice(atIdx);
    if (/^\*+$/.test(local)) { return `${local}${domain}`; }
    return '****@redacted';
}

function maskActivityName(name: string, fallbackIndex: number): string {
    const trimmed = (name || '').trim();
    if (!trimmed) { return `Account #${fallbackIndex + 1}`; }
    if (/^\*+$/.test(trimmed) || /^Account\s+#\d+$/i.test(trimmed)) {
        return trimmed;
    }
    return `${trimmed.charAt(0)}***`;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Build the complete HTML content for the unified GM Data tab.
 * Merges Activity tracking (timeline, tools, distribution) with GM precision data
 * (performance, cache efficiency, context growth, conversations).
 */
export function buildGMDataTabContent(
    summary: ActivitySummary | null,
    gmSummary: GMSummary | null,
    currentUsage?: ContextUsage | null,
    accountSnapshots?: AccountSnapshot[],
    todayLedgerActive?: LedgerAccountBucket[],
    ledgerSettled?: LedgerSettledEntry[],
    customPricing: Record<string, ModelPricing> = {},
    turnDiagnostics?: TurnDiagnosticsSummary | null,
    options?: GMDataTabOptions,
): string {
    const hasTurnDiagnostics = Boolean(turnDiagnostics && turnDiagnostics.turns.length > 0);
    if (!summary && (!gmSummary || gmSummary.totalCalls === 0) && !hasTurnDiagnostics) {
        return actTpl(0, actBiHtml(3));
    }

    const parts: string[] = [];
    const telemetry = computeTelemetrySummary(gmSummary, {
        activeCascadeId: currentUsage?.cascadeId,
        customPricing,
    });
    const effectiveTurnDiagnostics = resolveEffectiveTurnDiagnostics(gmSummary, currentUsage?.cascadeId, turnDiagnostics);

    // ── Summary Bar (merged activity + account-filtered GM telemetry)
    if (summary || (gmSummary && gmSummary.totalCalls > 0)) {
        parts.push(buildSummaryBar(summary, gmSummary, currentUsage?.cascadeId, telemetry));
    }

    // ── Dedicated Editorial Telemetry Ledger (Speed, Cached vs Uncached TTFT, Prompt Cache)
    if (gmSummary && telemetry.overall.totalCalls > 0) {
        const allGmCalls = gmSummary.conversations.flatMap(c => c.calls);
        const resolvedCacheTtl = options?.cacheTtl !== undefined
            ? options.cacheTtl
            : derivePromptCacheTtlFromSummary(gmSummary, currentUsage, options?.nowMs);
        parts.push(buildTelemetryLedgerSection(telemetry, effectiveTurnDiagnostics, {
            speedMetricMode: options?.speedMetricMode ?? 'decode',
            cacheTtl: resolvedCacheTtl,
            calls: allGmCalls,
        }));
    }

    // ── Orchestrator vs Executor Split Card (auto-hidden for single-model conversations)
    if (gmSummary && gmSummary.conversations.some(c => c.calls.length > 0)) {
        const activeConv = currentUsage?.cascadeId
            ? gmSummary.conversations.find(c => c.cascadeId === currentUsage.cascadeId && c.calls.length > 0)
            : undefined;
        const splitCalls = currentUsage?.cascadeId ? (activeConv?.calls ?? []) : gmSummary.conversations.flatMap(c => c.calls);
        const orchSplit = computeOrchestratorSplit(
            splitCalls,
            {
                orchestratorConfig: currentUsage?.orchestratorConfig,
                orchestratorHistory: currentUsage?.orchestratorHistory,
            },
            customPricing,
        );
        const splitHtml = buildOrchestratorSplitCardHtml(orchSplit);
        if (splitHtml) {
            parts.push(splitHtml);
        }
    }

    // ── Recent Calls Ledger Table (latest 20 account-filtered calls + Anomaly Filter Bar)
    if (gmSummary && gmSummary.conversations.some(c => c.calls.length > 0)) {
        parts.push(buildRecentCallsLedger(gmSummary, customPricing, currentUsage, options));
    } else if (hasTurnDiagnostics && turnDiagnostics) {
        parts.push(buildTurnDiagnosticsFallbackCard(turnDiagnostics));
    }

    // ── Recent Timeline (activity)
    if (summary) { parts.push(buildTimeline(summary, currentUsage, gmSummary, customPricing)); }

    // ── Model Cards (merged activity counts + GM precision + telemetry)
    const privacyMasked = Boolean(options?.privacyMasked);
    const activeSnap = accountSnapshots?.find(s => s.isActive);
    const activeEmail = activeSnap?.email || '';
    parts.push(buildModelCards(summary, gmSummary, activeEmail, customPricing, telemetry, privacyMasked));

    // ── Today's Ledger Panel (real-time incremental accumulation)
    if (todayLedgerActive && todayLedgerActive.some(b => b.totalCalls > 0)) {
        parts.push(buildTodayLedgerPanel(todayLedgerActive, accountSnapshots || [], customPricing, privacyMasked));
    }
    if (ledgerSettled && ledgerSettled.length > 0) {
        parts.push(buildLedgerSettledPanel(ledgerSettled));
    }

    // ── Tool Call Ranking (from GM messagePrompts SYSTEM toolCalls)
    if (gmSummary && Object.keys(gmSummary.toolCallCounts || {}).length > 0) {
        parts.push(buildToolCallRanking(gmSummary, currentUsage?.cascadeId));
    }

    // ── Checkpoint Viewer is now embedded inside the Timeline section



    // ── Context Growth + Conversations (GM)
    if (gmSummary && gmSummary.totalCalls > 0) {
        const ctx = buildContextGrowth(gmSummary);
        const conv = buildConversations(gmSummary);
        if (ctx || conv) {
            parts.push(`<div class="act-two-col">
                ${ctx ? actTpl(1, ctx) : ''}
                ${conv ? actTpl(1, conv) : ''}
            </div>`);
        }
    }
    // ── Error Details (GM)
    if (gmSummary && gmSummary.totalCalls > 0) {
        const errorDetails = buildErrorDetailsSection(gmSummary, currentUsage?.cascadeId);
        if (errorDetails) {
            parts.push(errorDetails);
        }
    }

    return parts.join('');
}

/**
 * Return CSS styles specific to the Activity tab.
 * Merged into the main panel's <style> block by webview-panel.ts.
 */
export function getGMDataTabStyles(): string {
    return `
    /* ─── Account Status Panel / Popover ─── */
    .acct-panel {
        margin-bottom: 16px;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        overflow: hidden;
    }
    .acct-panel-header {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 14px;
        background: var(--ed-surface-well);
        border-bottom: 1px solid var(--ed-border);
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--ed-ink);
    }
    .acct-panel-header svg {
        width: 14px;
        height: 14px;
        color: var(--ed-accent);
        flex-shrink: 0;
    }
    .acct-panel-count {
        font-weight: 500;
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .acct-card {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 10px 14px;
        border-bottom: 1px solid var(--ed-border);
        font-size: 0.8125rem;
        transition: background var(--ed-dur-fast) var(--ed-ease);
        min-width: 0;
    }
    .acct-card:last-child { border-bottom: none; }
    @media (hover: hover) {

        .acct-card:hover { background: var(--ed-surface-hover); }
    

        .acct-delete-link:hover {
            background: var(--ed-danger-tint);
            text-decoration: underline;
        }
    

        .act-model-card:hover {
            border-color: var(--ed-border-strong);
        }
    

        .act-card-row:hover {
            background: var(--ed-surface-hover);
            border-radius: var(--ed-radius-xs);
        }
    

        .model-stats-err-toggle:hover {
            border-color: var(--ed-danger);
        }
        .model-stats-err-toggle.is-off:hover {
            background: var(--ed-surface-hover);
            border-color: var(--ed-border-strong);
            color: var(--ed-ink);
        }
    

        .act-tl-item:hover { background: var(--ed-surface-hover); }
    

        .act-tl-turn-header:hover { background: var(--ed-surface-hover); }
    

        .act-tl-help-btn:hover {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent);
        }
    

        .act-conv-item:hover {
            background: var(--ed-surface-hover);
        }
    

        .gm-ue-copy-btn:hover {
            background: var(--ed-surface-hover);
            border-color: var(--ed-ink-muted);
            color: var(--ed-ink);
        }
        .gm-ue-copy-btn:hover .gm-ue-tooltip { opacity: 1; }
    

        .ci-section-header:hover { background: var(--ed-surface-hover); }
    

        .cp-card-header:hover { background: var(--ed-surface-hover); }
    

        .ci-dna-chip:hover {
            background: var(--ed-surface-hover);
            border-color: var(--ed-border-strong);
        }
    

        .tool-cat-header:hover { background: var(--ed-surface-hover); }
    

        .tool-cat-chip:hover {
            background: var(--ed-surface-hover);
            border-color: var(--ed-border-strong);
            color: var(--ed-ink);
        }
    

        .tool-cat-clear-btn:hover {
            background: var(--ed-danger-tint);
            border-color: var(--ed-danger);
        }
    

        .recent-calls-table tbody tr:hover td {
            background: var(--ed-surface-hover);
        }
    
}
    .acct-indicator {
        width: 8px;
        height: 8px;
        border-radius: var(--ed-radius-pill);
        flex-shrink: 0;
        margin-top: 5px;
    }
    .acct-indicator-active {
        background: var(--ed-good-fill);
    }
    .acct-indicator-cached {
        background: var(--ed-ink-muted);
        opacity: 0.5;
    }
    .acct-identity {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        flex: 1;
    }
    .acct-name {
        font-weight: 600;
        color: var(--ed-ink);
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        min-width: 0;
    }
    .acct-email {
        font-family: var(--ed-mono);
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .acct-plan {
        display: inline-flex;
        align-items: center;
        padding: 1px 8px;
        border-radius: var(--ed-radius-pill);
        font-size: 0.6875rem;
        font-weight: 600;
        line-height: 1.45;
        align-self: flex-start;
        width: fit-content;
        border: 1px solid var(--ed-border);
    }
    .acct-plan-pro,
    .acct-plan-ultra {
        background: var(--ed-accent-tint);
        color: var(--ed-accent);
        border-color: var(--ed-accent-border);
    }
    .acct-plan-free {
        background: var(--ed-surface-well);
        color: var(--ed-ink-muted);
        border-color: var(--ed-border);
    }
    .acct-plan-team {
        background: var(--ed-good-tint);
        color: var(--ed-good);
        border-color: var(--ed-good-border);
    }
    .acct-reset {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
        min-width: 88px;
    }
    .acct-reset-countdown {
        font-weight: 600;
        font-size: 0.78125rem;
        font-variant-numeric: tabular-nums lining-nums;
        color: var(--ed-ink);
        min-width: 4.5em;
        text-align: right;
        flex-shrink: 0;
    }
    .acct-reset-countdown-warn { color: var(--ed-warn); }
    .acct-reset-countdown-expired { color: var(--ed-good); font-weight: 650; }
    .acct-pools {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        gap: 5px;
        min-width: 0;
    }
    .acct-pool-row {
        display: flex;
        align-items: center;
        gap: 8px;
        justify-content: flex-end;
    }
    .acct-pool-models {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
        justify-content: flex-end;
    }
    .acct-pool-model {
        display: inline-block;
        padding: 1px 6px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.6875rem;
        line-height: 1.5;
        white-space: nowrap;
        background: var(--ed-surface-well);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
        max-width: 150px;
        overflow: hidden;
        text-overflow: ellipsis;
        vertical-align: bottom;
    }
    .acct-pool-more {
        display: inline-block;
        padding: 0 4px;
        font-size: 0.6875rem;
        color: var(--ed-ink-muted);
    }
    .acct-tag-active {
        font-size: 0.6875rem;
        color: var(--ed-good);
        font-weight: 600;
    }
    .acct-tag-cached {
        font-size: 0.6875rem;
        color: var(--ed-ink-muted);
        font-weight: 500;
    }
    .acct-pool-idle { opacity: 0.65; }
    .acct-reset-idle {
        font-size: 0.75rem;
        font-weight: 450;
        color: var(--ed-ink-muted);
        min-width: 4.5em;
        text-align: right;
        flex-shrink: 0;
    }
    .acct-quota-bar {
        width: 54px;
        height: 6px;
        border-radius: var(--ed-radius-pill);
        background: var(--ed-track);
        flex-shrink: 0;
        overflow: hidden;
        position: relative;
    }
    .acct-quota-fill {
        position: absolute;
        top: 0;
        left: 0;
        height: 100%;
        border-radius: var(--ed-radius-pill);
        transition: width 260ms var(--ed-ease);
    }
    .acct-quota-ok { background: var(--ed-good-fill); }
    .acct-quota-warn { background: var(--ed-warn-fill); }
    .acct-quota-danger { background: var(--ed-danger-fill); }
    .acct-quota-wrap {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
    }
    .acct-quota-pct {
        font-size: 0.6875rem;
        font-weight: 600;
        color: var(--ed-ink-secondary);
        font-variant-numeric: tabular-nums lining-nums;
        min-width: 2.6em;
        text-align: right;
    }
    .acct-quota-pct.is-warn { color: var(--ed-warn); }
    .acct-quota-pct.is-danger { color: var(--ed-danger); }
    .acct-quota-pct.is-unknown { color: var(--ed-ink-muted); font-weight: 500; }
    .acct-delete-link {
        font-size: 0.6875rem;
        font-weight: 550;
        color: var(--ed-danger);
        cursor: pointer;
        border: none;
        background: none;
        padding: 0 4px;
        border-radius: var(--ed-radius-xs);
        white-space: nowrap;
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    
    .acct-credits {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 2px;
    }
    .acct-credit-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.6875rem;
        line-height: 1.45;
        white-space: nowrap;
        background: var(--ed-surface-well);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
    }
    .acct-credit-chip b {
        color: var(--ed-ink);
        font-weight: 650;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .acct-credit-unknown {
        color: var(--ed-ink-muted);
        font-weight: 500;
    }
    .acct-expiry-chip.is-today {
        background: var(--ed-danger-tint);
        color: var(--ed-danger);
        border-color: var(--ed-danger-border);
        font-weight: 600;
    }

    /* ─── Today & Settled Ledger Panels (L1 cards + L2 inset wells) ─── */
    .pending-archive-panel {
        margin: 0 0 20px;
        padding: 16px 18px;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
    }
    .pending-archive-header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        font-weight: 600;
        font-size: 0.9375rem;
        color: var(--ed-ink);
        margin-bottom: 12px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--ed-border);
    }
    .pending-archive-header svg {
        width: 15px;
        height: 15px;
        color: var(--ed-accent);
        flex-shrink: 0;
    }
    .settled-header svg {
        color: var(--ed-good);
    }
    .pending-archive-count {
        font-weight: 550;
        font-size: 0.72rem;
        color: var(--ed-ink-muted);
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-pill);
        padding: 1px 8px;
        margin-left: auto;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .pending-archive-stats {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 16px;
        margin-bottom: 10px;
    }
    .pending-stat {
        font-size: 0.78125rem;
        color: var(--ed-ink-muted);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .pending-stat b {
        color: var(--ed-ink);
        font-weight: 600;
        margin-left: 4px;
    }
    .pending-stat-cost b {
        color: var(--ed-good);
    }
    .pending-archive-models {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 8px;
    }
    .pending-model-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        font-size: 0.75rem;
        color: var(--ed-ink-secondary);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .pending-model-chip b {
        color: var(--ed-ink);
        font-weight: 650;
    }
    .ledger-reset-time {
        font-size: 0.72rem;
        margin-left: 2px;
        padding-left: 6px;
        border-left: 1px solid var(--ed-border);
        color: var(--ed-ink-muted);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .pending-archive-note {
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        margin-top: 8px;
        line-height: 1.5;
    }
    .ledger-acct-cards {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-bottom: 6px;
    }
    .ledger-acct-card {
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-sm);
        padding: 10px 12px;
    }
    .ledger-acct-header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 7px;
        margin-bottom: 8px;
        font-size: 0.8125rem;
    }
    .ledger-acct-dot {
        width: 7px;
        height: 7px;
        border-radius: var(--ed-radius-pill);
        flex-shrink: 0;
    }
    .ledger-acct-active { background: var(--ed-good-fill); }
    .ledger-acct-cached { background: var(--ed-ink-muted); opacity: 0.5; }
    .ledger-acct-name {
        font-weight: 600;
        color: var(--ed-ink);
    }
    .ledger-acct-email {
        font-family: var(--ed-mono);
        color: var(--ed-ink-muted);
        font-size: 0.75rem;
    }
    .ledger-acct-stats {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 14px;
        margin-bottom: 8px;
    }

    /* ─── Top KPI Strip (L1 Card with Hairline Dividers) ─── */
    .act-summary-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 0;
        margin-bottom: 20px;
        padding: 12px 16px;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
    }
    .act-stat {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 14px;
        border-right: 1px solid var(--ed-border);
        position: relative;
        cursor: default;
        white-space: nowrap;
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    .act-stat:first-child { padding-left: 2px; }
    .act-stat:last-child { border-right: none; }
    .act-stat-warn {
        margin-left: 8px;
        padding: 4px 10px;
        border-right: none;
        border-radius: var(--ed-radius-sm);
        background: var(--ed-danger-tint);
        border: 1px solid var(--ed-danger-border);
        color: var(--ed-danger);
    }
    .act-stat-warn .act-stat-icon,
    .act-stat-warn .act-stat-val,
    .act-stat-warn .act-stat-label {
        color: var(--ed-danger);
    }
    .act-stat-icon {
        display: inline-flex;
        align-items: center;
        color: var(--ed-ink-muted);
    }
    .act-stat-icon svg { display: block; }
    .act-icon {
        width: 14px;
        height: 14px;
        display: inline-block;
        vertical-align: -2px;
        margin-right: 4px;
        color: var(--ed-ink-muted);
        flex-shrink: 0;
    }
    .act-icon-accent { color: var(--ed-accent); }
    .act-icon-good { color: var(--ed-good); }
    .act-stat-val {
        font-weight: 650;
        font-size: 0.9375rem;
        line-height: 1.1;
        color: var(--ed-ink);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .act-stat-sub {
        font-size: 0.72rem;
        font-weight: 500;
        color: var(--ed-ink-muted);
        margin-left: 4px;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .act-stat-label {
        color: var(--ed-ink-muted);
        font-size: 0.75rem;
        font-weight: 500;
    }

    /* ─── Speed & First-Token Cache Telemetry Ledger (L1 2-Column Editorial Section) ─── */
    .telemetry-ledger-section {
        margin-bottom: 24px;
        min-width: 0;
    }
    .telemetry-ledger-section > .act-section-title {
        margin-top: 0;
    }
    .telemetry-ledger-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
        align-items: stretch;
    }
    .telemetry-ledger-card {
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        padding: 16px 18px;
        display: flex;
        flex-direction: column;
        min-width: 0;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .telemetry-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px 10px;
        margin-bottom: 12px;
        min-width: 0;
    }
    .telemetry-card-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
    }
    .telemetry-card-title-wrap svg {
        width: 14px;
        height: 14px;
        color: var(--ed-accent);
        flex-shrink: 0;
    }
    .telemetry-card-title {
        margin: 0;
        font-size: 0.875rem;
        font-weight: 600;
        line-height: 1.35;
        letter-spacing: -0.008em;
        color: var(--ed-ink);
        overflow-wrap: anywhere;
    }
    .telemetry-pill,
    .telemetry-warmth-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: var(--ed-radius-pill);
        font-size: 0.6875rem;
        font-weight: 600;
        line-height: 1.45;
        background: var(--ed-surface);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
        white-space: nowrap;
        max-width: 100%;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .telemetry-warmth-badge::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: var(--ed-radius-pill);
        background: currentColor;
        flex-shrink: 0;
    }
    .telemetry-warmth-badge.is-warm {
        background: var(--ed-surface);
        color: var(--ed-good);
        border-color: var(--ed-good-border);
    }
    .telemetry-warmth-badge.is-warming {
        background: var(--ed-surface);
        color: var(--ed-warn);
        border-color: var(--ed-warn-border);
    }
    .telemetry-warmth-badge.is-cold {
        background: var(--ed-surface);
        color: var(--ed-ink-secondary);
        border-color: var(--ed-border-strong);
    }
    .telemetry-warmth-badge.is-unknown {
        background: var(--ed-surface);
        color: var(--ed-ink-muted);
        border-color: var(--ed-border);
    }
    .telemetry-hero-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px 12px;
        margin-bottom: 10px;
        min-width: 0;
    }
    .telemetry-hero-val {
        font-family: var(--ed-sans);
        font-size: 1.625rem;
        font-weight: 650;
        line-height: 1.15;
        letter-spacing: -0.025em;
        color: var(--ed-ink);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .telemetry-hero-val.is-cache {
        color: var(--ed-chart-cache);
    }
    .telemetry-hero-val.is-empty {
        color: var(--ed-ink-muted);
        font-weight: 550;
    }
    .telemetry-hero-meta {
        font-size: 0.75rem;
        font-weight: 500;
        color: var(--ed-ink-muted);
        font-variant-numeric: tabular-nums lining-nums;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .telemetry-subgrid {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 14px;
        padding: 8px 10px;
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-sm);
        min-width: 0;
    }
    .telemetry-subitem {
        display: inline-flex;
        align-items: baseline;
        gap: 5px;
        font-size: 0.75rem;
        min-width: 0;
        max-width: 100%;
    }
    .telemetry-sub-label {
        color: var(--ed-ink-muted);
        font-weight: 500;
    }
    .telemetry-sub-val {
        color: var(--ed-ink);
        font-weight: 600;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .telemetry-ttft-block {
        margin-top: 12px;
        padding-top: 12px;
        border-top: 1px solid var(--ed-border);
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
    }
    .telemetry-subhead {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px 8px;
        min-width: 0;
    }
    .telemetry-subhead-title {
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--ed-ink-secondary);
    }
    .telemetry-delta-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: var(--ed-radius-pill);
        font-size: 0.6875rem;
        font-weight: 650;
        line-height: 1.45;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border-strong);
        color: var(--ed-ink-secondary);
        font-variant-numeric: tabular-nums lining-nums;
        white-space: nowrap;
    }
    .telemetry-delta-pill.is-faster {
        background: var(--ed-surface);
        color: var(--ed-good);
        border-color: var(--ed-good-border);
    }
    .telemetry-delta-pill.is-neutral {
        background: var(--ed-surface);
        color: var(--ed-ink-secondary);
        border-color: var(--ed-border-strong);
    }
    .telemetry-ttft-rows {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
    }
    .telemetry-ttft-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
    }
    .telemetry-ttft-row-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 4px 8px;
        font-size: 0.75rem;
        min-width: 0;
    }
    .telemetry-ttft-label {
        color: var(--ed-ink-secondary);
        font-weight: 500;
        min-width: 0;
    }
    .telemetry-ttft-val {
        color: var(--ed-ink);
        font-weight: 600;
        font-variant-numeric: tabular-nums lining-nums;
        white-space: nowrap;
        flex-shrink: 0;
    }
    .telemetry-sample-n {
        color: var(--ed-ink-muted);
        font-weight: 450;
        font-size: 0.72rem;
        margin-left: 3px;
    }
    .telemetry-bar-track {
        height: 6px;
        border-radius: var(--ed-radius-pill);
        background: var(--ed-track);
        overflow: hidden;
        width: 100%;
    }
    .telemetry-bar-fill {
        display: block;
        height: 100%;
        border-radius: var(--ed-radius-pill);
        transition: width 260ms var(--ed-ease);
        min-width: 4px;
    }
    .telemetry-bar-fill-cache { background: var(--ed-chart-cache); }
    .telemetry-bar-fill-uncached { background: var(--ed-chart-input); }
    .telemetry-bar-fill-avg { background: var(--ed-accent); }
    .telemetry-single-note,
    .telemetry-empty-note,
    .telemetry-ttft-foot {
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        margin: 0;
        line-height: 1.45;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .telemetry-cache-bar-wrap {
        display: flex;
        flex-direction: column;
        gap: 7px;
        margin: 2px 0 12px;
        min-width: 0;
    }
    .telemetry-cache-bar-track {
        height: 8px;
        border-radius: var(--ed-radius-pill);
        background: var(--ed-track);
        overflow: hidden;
        display: flex;
        width: 100%;
    }
    .telemetry-cache-seg {
        display: block;
        height: 100%;
        transition: width 260ms var(--ed-ease);
    }
    .telemetry-cache-seg-read { background: var(--ed-chart-cache); }
    .telemetry-cache-seg-fresh { background: var(--ed-chart-input); }
    .telemetry-cache-seg-write { background: var(--ed-warn-fill); }
    .telemetry-cache-legend {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        font-size: 0.72rem;
        color: var(--ed-ink-secondary);
    }
    .telemetry-legend-item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
    }
    .telemetry-legend-dot {
        width: 8px;
        height: 8px;
        border-radius: var(--ed-radius-pill);
        flex-shrink: 0;
    }
    .telemetry-legend-dot-read { background: var(--ed-chart-cache); }
    .telemetry-legend-dot-fresh { background: var(--ed-chart-input); }
    .telemetry-legend-dot-write { background: var(--ed-warn-fill); }
    .telemetry-ledger-rows {
        display: flex;
        flex-direction: column;
        margin-top: auto;
        border-top: 1px solid var(--ed-border);
    }
    .telemetry-ledger-row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 6px 12px;
        padding: 7px 0;
        border-bottom: 1px solid var(--ed-border);
        font-size: 0.78125rem;
        min-width: 0;
    }
    .telemetry-ledger-row:last-child {
        border-bottom: none;
        padding-bottom: 0;
    }
    .telemetry-ledger-key {
        color: var(--ed-ink-secondary);
        font-weight: 500;
        flex-shrink: 0;
    }
    .telemetry-ledger-val-group {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        align-items: baseline;
        gap: 2px 6px;
        text-align: right;
        color: var(--ed-ink);
        font-variant-numeric: tabular-nums lining-nums;
        min-width: 0;
        flex: 1 1 auto;
    }
    .telemetry-ledger-val-group b {
        font-weight: 650;
        color: var(--ed-ink);
    }
    .telemetry-ledger-sub {
        color: var(--ed-ink-muted);
        font-size: 0.72rem;
        font-weight: 450;
    }
    .telemetry-ledger-muted {
        color: var(--ed-ink-muted);
        font-weight: 500;
    }
    .telemetry-savings-usd {
        color: var(--ed-good);
        font-weight: 650;
    }
    body:is(.vscode-high-contrast, .vscode-high-contrast-light,
        [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
        [data-acm-theme="hc"], [data-acm-theme="hc-light"])
        :is(.telemetry-bar-track, .telemetry-cache-bar-track) {
        outline: 1px solid var(--ed-border);
    }

    /* ─── Layout Grids & Section Titles ─── */
    .act-two-col {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
        gap: 16px;
        margin-bottom: 24px;
        align-items: stretch;
    }
    .act-col {
        display: flex;
        flex-direction: column;
        min-width: 0;
        height: 100%;
    }
    .act-col > .act-section-title { margin-top: 0; }
    .act-col > div,
    .act-col > ul {
        margin-bottom: 0;
        flex: 1;
    }
    .act-section-title {
        font-size: 0.9375rem;
        font-weight: 600;
        line-height: 1.35;
        letter-spacing: -0.012em;
        margin: 24px 0 10px;
        color: var(--ed-ink);
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
    }
    .act-section-title > .act-icon {
        width: 15px;
        height: 15px;
        margin-right: 0;
    }
    .act-badge {
        display: inline-flex;
        align-items: center;
        font-size: 0.72rem;
        font-weight: 550;
        color: var(--ed-ink-secondary);
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        padding: 1px 8px;
        border-radius: var(--ed-radius-pill);
        font-variant-numeric: tabular-nums lining-nums;
    }

    /* ─── Model Stats Grid (L1 Cards + L2 Recessed Header) ─── */
    .act-cards-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
        gap: 14px;
        margin-bottom: 24px;
    }
    .act-model-card {
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        overflow: hidden;
        transition: border-color var(--ed-dur-fast) var(--ed-ease);
        min-width: 0;
    }
    
    .act-card-header {
        padding: 10px 14px;
        font-weight: 600;
        font-size: 0.875rem;
        line-height: 1.35;
        color: var(--ed-ink);
        background: var(--ed-surface-well);
        border-bottom: 1px solid var(--ed-border);
        word-break: break-word;
        overflow-wrap: anywhere;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
    }
    .act-card-body {
        padding: 6px 14px 10px;
    }
    .act-card-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 5px 4px;
        font-size: 0.8125rem;
        color: var(--ed-ink-secondary);
        border-bottom: 1px solid var(--ed-border);
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    .act-card-row:last-child { border-bottom: none; }
    
    .act-card-row > span:first-child {
        display: inline-flex;
        align-items: center;
        min-width: 0;
    }
    .act-card-row .val {
        font-weight: 600;
        color: var(--ed-ink);
        font-variant-numeric: tabular-nums lining-nums;
        flex-shrink: 0;
    }
    .act-card-val-stack {
        display: inline-flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 1px;
        text-align: right;
    }
    .act-card-sub {
        font-size: 0.6875rem;
        font-weight: 450;
        color: var(--ed-ink-muted);
        line-height: 1.3;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .act-card-row .val-cost,
    .act-card-row-cost .val { color: var(--ed-good); }
    .act-card-row .val-hit { color: var(--ed-accent); }
    .act-card-row .val-credits { color: var(--ed-warn); }
    .act-card-divider {
        border-top: 1px solid var(--ed-border);
        margin: 6px 0;
    }
    .act-credit-calls {
        font-size: 0.75rem;
        font-weight: 450;
        color: var(--ed-ink-muted);
        margin-left: 3px;
    }
    .gm-account-section {
        padding-top: 4px;
        display: flex;
        flex-direction: column;
        gap: 3px;
    }
    .gm-account-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 4px 6px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.75rem;
    }
    .gm-account-row .gm-account-label {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: var(--ed-ink-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }
    .gm-account-row .gm-account-label svg {
        width: 12px;
        height: 12px;
        flex-shrink: 0;
    }
    .gm-account-row .gm-account-count {
        font-weight: 600;
        font-variant-numeric: tabular-nums lining-nums;
        color: var(--ed-ink);
        flex-shrink: 0;
    }
    .gm-account-row.gm-account-active {
        background: var(--ed-good-tint);
    }
    .gm-account-row.gm-account-active .gm-account-label {
        color: var(--ed-ink);
        font-weight: 550;
    }
    .gm-account-row.gm-account-active .gm-account-label svg,
    .gm-account-row.gm-account-active .gm-account-count {
        color: var(--ed-good);
    }
    .gm-account-err {
        color: var(--ed-danger);
        font-weight: 600;
        font-size: 0.72rem;
        font-variant-numeric: tabular-nums lining-nums;
        margin-left: 5px;
        white-space: nowrap;
        padding: 1px 5px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface);
        border: 1px solid var(--ed-danger-border);
        display: none;
    }
    .model-stats-show-errors .gm-account-err { display: inline; }
    .model-stats-err-toggle {
        appearance: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 24px;
        padding: 0 9px;
        border-radius: var(--ed-radius-pill);
        border: 1px solid var(--ed-danger-border);
        background: var(--ed-surface);
        color: var(--ed-danger);
        font-family: inherit;
        font-size: 0.72rem;
        font-weight: 600;
        cursor: pointer;
        user-select: none;
        transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
        flex-shrink: 0;
    }
    .model-stats-err-toggle svg {
        width: 11px;
        height: 11px;
        flex-shrink: 0;
    }
    .model-stats-err-toggle:focus-visible {
        outline: 2px solid var(--ed-accent);
        outline-offset: 2px;
    }
    .model-stats-err-toggle.is-off {
        background: var(--ed-surface-well);
        border-color: var(--ed-border);
        color: var(--ed-ink-muted);
    }
    

    /* ─── Recent Activity Timeline ─── */
    .act-timeline {
        max-height: 480px;
        overflow-y: auto;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        padding: 10px;
        margin-bottom: 24px;
    }
    .act-tl-item {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px 6px;
        padding: 6px 8px;
        min-height: 28px;
        font-size: 0.78125rem;
        border-bottom: 1px solid var(--ed-border);
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    
    .act-tl-item:last-child { border-bottom: none; }
    .act-tl-time {
        color: var(--ed-ink-muted);
        flex-shrink: 0;
        width: auto;
        font-family: var(--ed-mono);
        font-size: 0.72rem;
        font-variant-numeric: tabular-nums lining-nums;
        white-space: nowrap;
        padding: 1px 6px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        text-align: center;
    }
    .act-tl-icon {
        flex-shrink: 0;
        width: 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }
    .act-tl-icon .act-icon { margin-right: 0; }
    .act-tl-content {
        flex: 1 1 180px;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        overflow: hidden;
    }
    .act-tl-model {
        color: var(--ed-accent);
        font-weight: 550;
        flex: 0 1 auto;
        min-width: 0;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .act-tl-detail {
        color: var(--ed-ink-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }
    .act-tl-user {
        color: var(--ed-good);
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        cursor: default;
    }
    .act-tl-ai-preview {
        color: var(--ed-ink-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
        cursor: default;
    }
    .act-tl-meta {
        margin-left: auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        flex-shrink: 1;
        max-width: 100%;
    }
    .act-tl-meta.act-tl-meta-gm {
        flex: 1 0 100%;
        margin-left: 0;
        justify-content: flex-start;
    }
    .act-tl-dur {
        color: var(--ed-ink-muted);
        flex-shrink: 0;
        padding: 1px 5px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        font-family: var(--ed-mono);
        font-size: 0.72rem;
        font-variant-numeric: tabular-nums lining-nums;
        white-space: nowrap;
    }
    .act-tl-tool .act-tl-icon .act-icon { color: var(--ed-ink-muted); }
    .act-tl-tool-name {
        font-family: var(--ed-mono);
        color: var(--ed-ink);
        font-weight: 500;
        flex-shrink: 0;
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        padding: 1px 6px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.75rem;
    }
    .act-tl-step-idx {
        color: var(--ed-ink-muted);
        font-family: var(--ed-mono);
        font-size: 0.72rem;
        flex-shrink: 0;
        min-width: 30px;
        text-align: center;
        padding: 1px 4px;
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-xs);
        font-variant-numeric: tabular-nums lining-nums;
        font-weight: 500;
    }
    .act-tl-gm {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        margin-left: 0;
        flex-shrink: 1;
        max-width: 100%;
        font-size: 0.72rem;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .act-tl-gm-status {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        flex-shrink: 1;
        max-width: 100%;
        font-size: 0.72rem;
        justify-content: flex-start;
    }
    .act-tl-gm-tag {
        display: inline-flex;
        align-items: center;
        padding: 1px 6px;
        border-radius: var(--ed-radius-xs);
        white-space: nowrap;
        border: 1px solid var(--ed-border);
        background: var(--ed-surface-well);
        color: var(--ed-ink-secondary);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .act-tl-gm-tag svg { margin-right: 3px; }
    .act-tl-gm-in { background: var(--ed-surface); color: var(--ed-accent); border-color: var(--ed-accent-border); }
    .act-tl-gm-out { background: var(--ed-surface); color: var(--ed-good); border-color: var(--ed-good-border); }
    .act-tl-gm-speed { background: var(--ed-surface); color: var(--ed-accent); border-color: var(--ed-accent-border); font-weight: 600; }
    .act-tl-gm-ttft { background: var(--ed-surface); color: var(--ed-warn); border-color: var(--ed-warn-border); }
    .act-tl-gm-stream { background: var(--ed-surface); color: var(--ed-ink-secondary); border-color: var(--ed-border); }
    .act-tl-gm-cache { background: var(--ed-surface); color: var(--ed-chart-cache); border-color: var(--ed-border-strong); }
    .act-tl-gm-cache-hit { background: var(--ed-surface); color: var(--ed-chart-cache); border-color: var(--ed-border-strong); font-weight: 550; }
    .act-tl-gm-cost { background: var(--ed-surface); color: var(--ed-good); border-color: var(--ed-good-border); font-weight: 600; }
    .act-tl-gm-cost svg { width: 10px; height: 10px; flex-shrink: 0; }
    .act-tl-gm-credit { background: var(--ed-surface); color: var(--ed-warn); border-color: var(--ed-warn-border); }
    .act-tl-gm-retry { background: var(--ed-surface); color: var(--ed-danger); border-color: var(--ed-danger-border); font-weight: 600; }
    .act-tl-gm-tool { background: var(--ed-surface-well); color: var(--ed-ink-secondary); border-color: var(--ed-border); }
    .act-tl-gm-tool .act-icon { width: 11px; height: 11px; margin-right: 1px; }
    .act-tl-gm-ctx { background: var(--ed-surface); color: var(--ed-warn); border-color: var(--ed-warn-border); }

    /* ─── Turn Groups (Collapsible Disclosures) ─── */
    .act-tl-turn {
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-sm);
        background: var(--ed-surface);
        overflow: hidden;
        margin-bottom: 8px;
        transition: border-color var(--ed-dur-fast) var(--ed-ease);
    }
    .act-tl-turn:last-child { margin-bottom: 0; }
    .act-tl-turn[open] { border-color: var(--ed-border-strong); }
    .act-tl-turn-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 8px;
        padding: 8px 12px;
        cursor: pointer;
        user-select: none;
        font-size: 0.8125rem;
        font-weight: 550;
        color: var(--ed-ink);
        background: var(--ed-surface-well);
        list-style: none;
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    .act-tl-turn-header::-webkit-details-marker { display: none; }
    .act-tl-turn-header::before {
        content: '';
        width: 0;
        height: 0;
        border-left: 5px solid var(--ed-ink-muted);
        border-top: 4px solid transparent;
        border-bottom: 4px solid transparent;
        transition: transform 160ms var(--ed-ease);
        flex-shrink: 0;
    }
    .act-tl-turn[open] > .act-tl-turn-header::before {
        transform: rotate(90deg);
        border-left-color: var(--ed-ink);
    }
    
    .act-tl-turn-icon {
        flex-shrink: 0;
        color: var(--ed-accent);
        display: inline-flex;
        align-items: center;
    }
    .act-tl-turn-icon .act-icon { width: 14px; height: 14px; margin-right: 0; color: inherit; }
    .act-tl-turn-text {
        flex: 1 1 110px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }
    .seg-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
        flex-shrink: 1;
        max-width: 100%;
    }
    .seg-chip {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.6875rem;
        line-height: 1.5;
        white-space: nowrap;
        border: 1px solid var(--ed-border);
        background: var(--ed-surface);
        color: var(--ed-ink-secondary);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .seg-chip .act-icon { width: 11px; height: 11px; margin-right: 3px; color: inherit; }
    .seg-chip-calls { border-color: var(--ed-accent-border); background: var(--ed-surface); color: var(--ed-accent); }
    .seg-chip-speed { border-color: var(--ed-accent-border); background: var(--ed-surface); color: var(--ed-accent); font-weight: 600; }
    .seg-chip-ttft { border-color: var(--ed-warn-border); background: var(--ed-surface); color: var(--ed-warn); }
    .seg-chip-tools { border-color: var(--ed-border); background: var(--ed-surface); color: var(--ed-ink-secondary); }
    .seg-chip-tok { border-color: var(--ed-border); background: var(--ed-surface); color: var(--ed-ink); }
    .seg-chip-cache { border-color: var(--ed-border-strong); background: var(--ed-surface); color: var(--ed-chart-cache); }
    .seg-chip-cache-hit { border-color: var(--ed-border-strong); background: var(--ed-surface); color: var(--ed-chart-cache); font-weight: 550; }
    .seg-chip-credits { border-color: var(--ed-warn-border); background: var(--ed-surface); color: var(--ed-warn); }
    .seg-chip-cost { border-color: var(--ed-good-border); background: var(--ed-surface); color: var(--ed-good); font-weight: 600; }
    .seg-chip-ctx { border-color: var(--ed-warn-border); background: var(--ed-surface); color: var(--ed-warn); }
    .seg-chip-retry { border-color: var(--ed-danger-border); background: var(--ed-surface); color: var(--ed-danger); font-weight: 600; }
    .act-tl-segment-user {
        background: var(--ed-good-tint);
    }
    .act-tl-segment-body {
        display: flex;
        flex-direction: column;
        border-top: 1px solid var(--ed-border);
    }
    .act-checkpoint-model { opacity: 0.9; }

    /* ─── Timeline Legend Help Trigger & Template Rows (#acmRichTipPopover) ─── */
    .act-tl-help-wrap {
        position: relative;
        display: inline-flex;
        margin-left: auto;
    }
    .act-tl-help-btn {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        padding: 0;
        border-radius: var(--ed-radius-pill);
        border: 1px solid var(--ed-control-border);
        background: var(--ed-surface);
        color: var(--ed-ink-muted);
        font-family: inherit;
        font-size: 0.72rem;
        font-weight: 650;
        cursor: pointer;
        user-select: none;
        flex-shrink: 0;
        transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
    }
    .act-tl-help-btn:focus-visible {
        outline: 2px solid var(--ed-accent);
        outline-offset: 2px;
    }
    
    .act-tl-help-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 2px 0;
    }
    .act-tl-help-sample {
        flex-shrink: 0;
        min-width: 86px;
        display: flex;
        align-items: center;
    }
    .act-tl-help-desc {
        flex: 1;
        min-width: 0;
    }
    .act-tl-help-divider {
        height: 1px;
        background: var(--ed-border);
        margin: 6px 0;
    }
    .act-tl-help-group-label {
        font-size: 0.72rem;
        font-weight: 600;
        color: var(--ed-ink);
        margin-bottom: 4px;
    }

    /* ─── Context Trend Chart (Studio Cobalt Line + Soft Fill) ─── */
    .act-trend-container {
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        padding: 14px 16px;
        margin-bottom: 24px;
        height: 230px;
        display: flex;
        flex-direction: column;
    }
    .act-trend-svg { width: 100%; flex: 1; display: block; }
    .act-trend-grid { stroke: var(--ed-border); stroke-width: 1; }
    .act-trend-area { fill: var(--ed-accent-tint); }
    .act-trend-line { stroke: var(--ed-accent); stroke-width: 2; }
    .act-trend-labels {
        display: flex;
        justify-content: space-between;
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        margin-top: 8px;
        padding-top: 6px;
        border-top: 1px solid var(--ed-border);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .err-delta { color: var(--ed-danger); font-weight: 600; font-size: 0.78rem; }

    /* ─── Conversation Breakdown (L1 Card with Hairline Rows) ─── */
    .act-conv-list {
        display: flex;
        flex-direction: column;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        margin-bottom: 24px;
        max-height: 280px;
        overflow-y: auto;
    }
    .act-conv-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 14px;
        border-bottom: 1px solid var(--ed-border);
        transition: background var(--ed-dur-fast) var(--ed-ease);
        min-width: 0;
    }
    .act-conv-item:last-child { border-bottom: none; }
    
    .act-conv-title-chip {
        flex: 1;
        min-width: 0;
        color: var(--ed-ink);
        font-weight: 550;
        font-size: 0.8125rem;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .act-conv-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
    }
    .act-conv-meta-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 7px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        white-space: nowrap;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .act-conv-meta-chip b { color: var(--ed-ink); font-weight: 600; }
    .act-conv-meta-chip svg { width: 11px; height: 11px; flex-shrink: 0; color: var(--ed-ink-muted); }
    .act-conv-credits { color: var(--ed-warn); border-color: var(--ed-warn-border); background: var(--ed-warn-tint); }
    .act-conv-credits b { color: var(--ed-warn); }
    .act-conv-date { color: var(--ed-ink-muted); }

    /* ─── Error Details Section ─── */
    .gm-err-card {
        background: var(--ed-surface);
        border: 1px solid var(--ed-danger-border);
        border-radius: var(--ed-radius-md);
        padding: 14px 16px;
        margin-bottom: 24px;
    }
    .gm-err-codes {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 10px;
    }
    .gm-err-tag {
        display: inline-flex;
        align-items: center;
        font-size: 0.72rem;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: var(--ed-radius-xs);
        border: 1px solid var(--ed-border);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .gm-err-tag-ratelimit { background: var(--ed-warn-tint); color: var(--ed-warn); border-color: var(--ed-warn-border); }
    .gm-err-tag-server { background: var(--ed-danger-tint); color: var(--ed-danger); border-color: var(--ed-danger-border); }
    .gm-err-tag-other { background: var(--ed-surface-well); color: var(--ed-ink-secondary); border-color: var(--ed-border); }
    .gm-err-expand .gm-err-tag { background: var(--ed-surface); }
    .gm-err-overhead {
        font-size: 0.75rem;
        color: var(--ed-ink-secondary);
        padding: 8px 0;
        border-top: 1px solid var(--ed-border);
        margin-top: 6px;
    }
    .gm-err-msg {
        font-size: 0.75rem;
        font-family: var(--ed-mono);
        color: var(--ed-danger);
        padding: 6px 10px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-danger-tint);
        line-height: 1.55;
    }
    .gm-err-expand {
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface-well);
        overflow: hidden;
        transition: border-color var(--ed-dur-fast) var(--ed-ease);
    }
    .gm-err-expand[open] { border-color: var(--ed-danger-border); }
    .gm-err-msg-summary {
        display: block;
        min-width: 0;
        cursor: pointer;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        list-style: none;
        user-select: none;
    }
    .gm-err-msg-summary::-webkit-details-marker { display: none; }
    .gm-err-expand.no-overflow > .gm-err-msg-summary { cursor: default; pointer-events: none; }
    .gm-err-expand[open] > .gm-err-msg-summary {
        height: 0;
        padding: 0;
        margin: 0;
        overflow: hidden;
        border: none;
        pointer-events: none;
    }
    .gm-err-msg-full {
        font-size: 0.75rem;
        font-family: var(--ed-mono);
        color: var(--ed-ink);
        background: var(--ed-surface);
        white-space: pre-wrap;
        word-break: break-word;
        line-height: 1.55;
        padding: 8px 12px;
        border-top: 1px solid var(--ed-border);
        cursor: pointer;
    }
    .gm-ue-section {
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--ed-border);
    }
    .gm-ue-header {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--ed-ink);
        cursor: pointer;
        list-style: none;
        user-select: none;
        padding: 4px 2px;
    }
    .gm-ue-header::-webkit-details-marker { display: none; }
    .gm-ue-header::before {
        content: '';
        width: 0;
        height: 0;
        border-left: 5px solid var(--ed-ink-muted);
        border-top: 4px solid transparent;
        border-bottom: 4px solid transparent;
        transition: transform 160ms var(--ed-ease);
        flex-shrink: 0;
    }
    .gm-ue-section[open] > .gm-ue-header::before {
        transform: rotate(90deg);
        border-left-color: var(--ed-danger);
    }
    .gm-ue-header .act-icon {
        width: 14px;
        height: 14px;
        margin-right: 0;
        color: var(--ed-danger);
    }
    .gm-ue-copy-btn {
        margin-left: auto;
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        height: 28px;
        padding: 0 9px;
        background: var(--ed-surface);
        border: 1px solid var(--ed-control-border);
        border-radius: var(--ed-radius-sm);
        color: var(--ed-ink-secondary);
        cursor: pointer;
        font-size: 0.75rem;
        transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
    }
    
    .gm-ue-copy-btn:focus-visible {
        outline: 2px solid var(--ed-accent);
        outline-offset: 2px;
    }
    .gm-ue-copy-btn.copied {
        border-color: var(--ed-good-border);
        background: var(--ed-good-tint);
        color: var(--ed-good);
    }
    .gm-ue-copy-btn.copied .gm-ue-tooltip { opacity: 0; }
    .gm-ue-tooltip {
        position: absolute;
        bottom: calc(100% + 6px);
        right: 0;
        background: var(--ed-surface-overlay);
        color: var(--ed-ink);
        font-size: 0.72rem;
        font-weight: 500;
        padding: 4px 8px;
        border-radius: var(--ed-radius-sm);
        white-space: nowrap;
        pointer-events: none;
        opacity: 0;
        transition: opacity var(--ed-dur-fast) var(--ed-ease);
        border: 1px solid var(--ed-border-strong);
        box-shadow: var(--ed-shadow-tooltip);
        z-index: 10;
    }
    .gm-ue-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 8px;
    }
    .gm-ue-summary {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        cursor: pointer;
        padding: 6px 10px;
        font-size: 0.75rem;
        list-style: none;
        user-select: none;
        overflow: hidden;
    }
    .gm-ue-summary::-webkit-details-marker { display: none; }
    .gm-ue-summary::before {
        content: '';
        width: 0;
        height: 0;
        border-left: 4px solid var(--ed-ink-muted);
        border-top: 3.5px solid transparent;
        border-bottom: 3.5px solid transparent;
        transition: transform 160ms var(--ed-ease);
        flex-shrink: 0;
    }
    .gm-ue-row[open] > .gm-ue-summary::before { transform: rotate(90deg); }
    .gm-ue-idx {
        color: var(--ed-ink-muted);
        font-weight: 600;
        font-family: var(--ed-mono);
        font-size: 0.72rem;
        min-width: 1.6em;
        flex-shrink: 0;
    }
    .gm-ue-code { flex-shrink: 0; }
    .gm-ue-time {
        font-size: 0.72rem;
        color: var(--ed-ink-muted);
        white-space: nowrap;
        flex-shrink: 0;
        font-family: var(--ed-mono);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .gm-ue-msg-preview {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: var(--ed-mono);
        color: var(--ed-danger);
    }

    /* ─── Context Intelligence Section (Unified Disclosure Grammar) ─── */
    .ci-section {
        margin-bottom: 14px;
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        background: var(--ed-surface);
        overflow: hidden;
    }
    .ci-section-header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        padding: 10px 14px;
        cursor: pointer;
        user-select: none;
        list-style: none;
        font-size: 0.875rem;
        font-weight: 600;
        color: var(--ed-ink);
        background: var(--ed-surface-well);
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    .ci-section-header::-webkit-details-marker { display: none; }
    .ci-section-header::before {
        content: '';
        width: 0;
        height: 0;
        border-left: 5px solid var(--ed-ink-muted);
        border-top: 4px solid transparent;
        border-bottom: 4px solid transparent;
        transition: transform 160ms var(--ed-ease);
        flex-shrink: 0;
    }
    .ci-section[open] > .ci-section-header::before {
        transform: rotate(90deg);
        border-left-color: var(--ed-ink);
    }
    
    .ci-badges {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-left: auto;
    }
    .ci-section[open] > .cp-viewer {
        border-top: 1px solid var(--ed-border);
    }
    .cp-viewer {
        max-height: 420px;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 12px 14px;
        background: var(--ed-surface);
    }
    .ci-empty {
        text-align: center;
        padding: 20px 16px;
        color: var(--ed-ink-muted);
        font-size: 0.8125rem;
    }
    .ci-empty svg {
        width: 24px;
        height: 24px;
        margin: 0 auto 8px;
        display: block;
        color: var(--ed-ink-muted);
    }
    .cp-card {
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-sm);
        background: var(--ed-surface-well);
        margin-bottom: 8px;
        overflow: hidden;
        transition: border-color var(--ed-dur-fast) var(--ed-ease);
    }
    .cp-card:last-child { margin-bottom: 0; }
    .cp-card[open] { border-color: var(--ed-border-strong); }
    .cp-card-header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 12px;
        cursor: pointer;
        user-select: none;
        list-style: none;
        font-size: 0.8125rem;
        color: var(--ed-ink);
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    .cp-card-header::-webkit-details-marker { display: none; }
    .cp-card-header::before {
        content: '';
        width: 0;
        height: 0;
        border-left: 4.5px solid var(--ed-ink-muted);
        border-top: 3.5px solid transparent;
        border-bottom: 3.5px solid transparent;
        transition: transform 160ms var(--ed-ease);
        flex-shrink: 0;
    }
    .cp-card[open] > .cp-card-header::before { transform: rotate(90deg); }
    
    .ci-icon {
        width: 14px;
        height: 14px;
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
    }
    .ci-title-label { font-weight: 600; color: var(--ed-ink); }
    .cp-card-num {
        font-weight: 650;
        font-family: var(--ed-mono);
        font-size: 0.75rem;
        color: var(--ed-accent);
        flex-shrink: 0;
    }
    .cp-card-chip {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.72rem;
        font-weight: 550;
        white-space: nowrap;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .cp-card-chip-step {
        background: var(--ed-surface);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
    }
    .cp-card-chip-tok {
        background: var(--ed-surface);
        color: var(--ed-accent);
        border: 1px solid var(--ed-accent-border);
    }
    .cp-card-body {
        border-top: 1px solid var(--ed-border);
        padding: 12px 14px;
        font-size: 0.78125rem;
        line-height: 1.6;
        color: var(--ed-ink);
        background: var(--ed-surface);
        max-height: 280px;
        overflow-y: auto;
        overscroll-behavior: contain;
        white-space: pre-wrap;
        word-break: break-word;
    }
    .cp-card-body.is-structured { white-space: normal; }
    .ci-raw-header {
        margin-bottom: 8px;
        padding-bottom: 6px;
        border-bottom: 1px solid var(--ed-border);
        font-weight: 600;
        font-size: 0.75rem;
        color: var(--ed-ink-secondary);
    }
    .ci-raw-content {
        white-space: pre-wrap;
        word-break: break-word;
        font-family: var(--ed-mono);
        font-size: 0.75rem;
        color: var(--ed-ink-secondary);
        line-height: 1.55;
    }
    .ci-model-sub {
        margin-bottom: 8px;
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
    }
    .ci-cap-box {
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px solid var(--ed-border);
    }
    .ci-cap-track {
        height: 6px;
        background: var(--ed-track);
        border-radius: var(--ed-radius-pill);
        overflow: hidden;
        margin-top: 4px;
    }
    .ci-cap-fill {
        height: 100%;
        border-radius: var(--ed-radius-pill);
        transition: width 260ms var(--ed-ease);
    }
    .ci-cap-meta {
        font-size: 0.72rem;
        color: var(--ed-ink-muted);
        margin-top: 4px;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .ci-bd-item { margin-bottom: 8px; }
    .ci-bd-item:last-child { margin-bottom: 0; }
    .ci-bd-label-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
    }
    .ci-bd-dot {
        width: 8px;
        height: 8px;
        border-radius: var(--ed-radius-pill);
        flex-shrink: 0;
    }
    .ci-bd-track {
        height: 6px;
        background: var(--ed-track);
        border-radius: var(--ed-radius-pill);
        overflow: hidden;
        margin-top: 3px;
    }
    .ci-bd-fill {
        height: 100%;
        border-radius: var(--ed-radius-pill);
    }
    .ci-bd-children {
        margin-top: 5px;
        padding-left: 14px;
    }

    /* Semantic Tone Tokens for Context Intelligence badges & icons */
    .ci-tone-accent { color: var(--ed-accent); }
    .ci-tone-good { color: var(--ed-good); }
    .ci-tone-warn { color: var(--ed-warn); }
    .ci-tone-cache { color: var(--ed-chart-cache); }
    .ci-tone-thinking { color: var(--ed-chart-thinking); }
    .ci-tone-neutral { color: var(--ed-ink-secondary); }

    .ci-badge.ci-tone-accent { background: var(--ed-surface); border-color: var(--ed-accent-border); color: var(--ed-accent); }
    .ci-badge.ci-tone-good { background: var(--ed-surface); border-color: var(--ed-good-border); color: var(--ed-good); }
    .ci-badge.ci-tone-warn { background: var(--ed-surface); border-color: var(--ed-warn-border); color: var(--ed-warn); }
    .ci-badge.ci-tone-cache { background: var(--ed-surface); border-color: var(--ed-border-strong); color: var(--ed-chart-cache); }
    .ci-badge.ci-tone-thinking { background: var(--ed-surface); border-color: var(--ed-border-strong); color: var(--ed-chart-thinking); }
    .ci-badge.ci-tone-neutral { background: var(--ed-surface); border-color: var(--ed-border); color: var(--ed-ink-secondary); }
    body .tab-pane :is(
        .model-stats-err-toggle:not(.is-off),
        .act-tl-gm-in,
        .act-tl-gm-out,
        .act-tl-gm-speed,
        .act-tl-gm-ttft,
        .act-tl-gm-stream,
        .act-tl-gm-cache,
        .act-tl-gm-cache-hit,
        .act-tl-gm-cost,
        .act-tl-gm-credit,
        .act-tl-gm-retry,
        .act-tl-gm-ctx,
        .seg-chip-calls,
        .seg-chip-speed,
        .seg-chip-ttft,
        .seg-chip-cache,
        .seg-chip-cache-hit,
        .seg-chip-credits,
        .seg-chip-cost,
        .seg-chip-ctx,
        .seg-chip-retry,
        .telemetry-warmth-badge.is-warm,
        .telemetry-warmth-badge.is-warming,
        .telemetry-delta-pill.is-faster,
        .act-conv-credits,
        .cp-card-chip-tok,
        .ci-badge.ci-tone-accent,
        .ci-badge.ci-tone-good,
        .ci-badge.ci-tone-warn,
        .ci-badge.ci-tone-cache,
        .ci-badge.ci-tone-thinking,
        .err-delta
    ) :is(.bi-sep, .bi-zh) {
        color: inherit;
    }

    .ci-dna-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }
    .ci-dna-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 9px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.72rem;
        font-family: var(--ed-mono);
        background: var(--ed-surface-well);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
        white-space: nowrap;
        transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease);
    }
    .ci-dna-chip b { color: var(--ed-ink); font-weight: 600; }
    
    .ci-cfg-grid {
        display: flex;
        flex-direction: column;
        gap: 5px;
    }
    .ci-cfg-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        font-size: 0.78125rem;
    }
    .ci-cfg-label {
        font-family: var(--ed-mono);
        color: var(--ed-ink-muted);
        font-size: 0.75rem;
    }
    .ci-cfg-val {
        font-family: var(--ed-mono);
        font-weight: 600;
        color: var(--ed-ink);
        font-variant-numeric: tabular-nums lining-nums;
    }

    /* ─── Tool Call Ranking (L1 Card + 8px Studio Cobalt Capsule Bars) ─── */
    .tool-rank-section { margin-bottom: 24px; }
    .tool-rank-list {
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        padding: 12px 16px;
        list-style: none;
        margin: 0;
    }
    .tool-rank-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 0;
        font-size: 0.8125rem;
        border-bottom: 1px solid var(--ed-border);
        min-width: 0;
    }
    .tool-rank-row:last-child { border-bottom: none; }
    .tool-rank-idx {
        width: 20px;
        text-align: right;
        color: var(--ed-ink-muted);
        font-size: 0.75rem;
        font-variant-numeric: tabular-nums lining-nums;
        flex-shrink: 0;
    }
    .tool-rank-name {
        width: min(190px, 38%);
        flex-shrink: 0;
        font-family: var(--ed-mono);
        font-weight: 500;
        font-size: 0.78125rem;
        color: var(--ed-ink);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }
    .tool-rank-bar-wrap {
        flex: 1;
        min-width: 40px;
        height: 8px;
        background: var(--ed-track);
        border-radius: var(--ed-radius-pill);
        overflow: hidden;
    }
    .tool-rank-bar {
        display: block;
        height: 100%;
        border-radius: var(--ed-radius-pill);
        background: var(--ed-accent);
        transition: width 260ms var(--ed-ease);
        min-width: 4px;
    }
    .tool-rank-count {
        min-width: 40px;
        text-align: right;
        font-weight: 650;
        font-variant-numeric: tabular-nums lining-nums;
        color: var(--ed-ink);
        flex-shrink: 0;
    }
    .tool-rank-summary {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 16px;
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid var(--ed-border);
    }
    .tool-rank-summary b { color: var(--ed-ink); font-variant-numeric: tabular-nums lining-nums; }
    .tool-rank-delta {
        color: var(--ed-good);
        font-size: 0.75rem;
        font-weight: 600;
        margin-left: 3px;
        white-space: nowrap;
    }

    /* ── Tool Catalog Disclosure ── */
    .tool-cat-section {
        margin-top: 12px;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        overflow: hidden;
    }
    .tool-cat-header {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.8125rem;
        font-weight: 550;
        color: var(--ed-ink);
        padding: 10px 14px;
        cursor: pointer;
        user-select: none;
        list-style: none;
        transition: background var(--ed-dur-fast) var(--ed-ease);
    }
    .tool-cat-header::-webkit-details-marker { display: none; }
    .tool-cat-header::before {
        content: '';
        width: 0;
        height: 0;
        border-left: 5px solid var(--ed-ink-muted);
        border-top: 4px solid transparent;
        border-bottom: 4px solid transparent;
        transition: transform 160ms var(--ed-ease);
        flex-shrink: 0;
    }
    .tool-cat-section[open] > .tool-cat-header::before {
        transform: rotate(90deg);
        border-left-color: var(--ed-ink);
    }
    
    .tool-cat-header svg {
        width: 14px;
        height: 14px;
        margin-right: 0;
        color: var(--ed-accent);
    }
    .tool-cat-chips {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
        gap: 6px;
        padding: 12px 14px;
        border-top: 1px solid var(--ed-border);
    }
    .tool-cat-chip {
        position: relative;
        font-family: var(--ed-mono);
        font-size: 0.72rem;
        padding: 4px 8px;
        border-radius: var(--ed-radius-xs);
        background: var(--ed-surface-well);
        border: 1px solid var(--ed-border);
        color: var(--ed-ink-secondary);
        text-align: center;
        transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
    }
    .tool-cat-chip-text {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    
    .tool-cat-footer {
        display: flex;
        justify-content: flex-end;
        padding: 6px 14px 12px;
    }
    .tool-cat-clear-btn {
        appearance: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 28px;
        font-family: inherit;
        font-size: 0.72rem;
        font-weight: 550;
        color: var(--ed-danger);
        background: transparent;
        border: 1px solid var(--ed-danger-border);
        border-radius: var(--ed-radius-sm);
        padding: 0 10px;
        cursor: pointer;
        transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease);
    }
    
    .tool-cat-clear-btn:focus-visible {
        outline: 2px solid var(--ed-accent);
        outline-offset: 2px;
    }

    /* ─── Recent Calls Ledger Table (320px-safe horizontal scroll) ─── */
    .recent-calls-card {
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        margin-bottom: 18px;
        overflow: hidden;
    }
    .recent-calls-summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 14px;
        background: var(--ed-surface-well);
        border-bottom: 1px solid transparent;
        cursor: pointer;
        user-select: none;
        list-style: none;
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--ed-ink);
    }
    .recent-calls-summary::-webkit-details-marker { display: none; }
    .recent-calls-card[open] > .recent-calls-summary {
        border-bottom-color: var(--ed-border);
    }
    .recent-calls-title {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
    }
    .recent-calls-count {
        font-size: 0.72rem;
        font-weight: 550;
        color: var(--ed-ink-muted);
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: 9999px;
        padding: 1px 8px;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .recent-calls-table-wrap {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
    }
    .recent-calls-table-wrap:focus-visible {
        outline: 2px solid var(--ed-accent);
        outline-offset: -2px;
    }
    .rc-time-cell, .rc-time { font-family: var(--ed-mono); font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }
    .rc-scope-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px 2px; }
    .rc-scope-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--ed-border); background: var(--ed-surface-well); color: var(--ed-ink-muted); font-size: 0.71rem; font-weight: 550; cursor: pointer; user-select: none; }
    .rc-scope-pill:hover { color: var(--ed-ink); border-color: var(--ed-accent); }
    .rc-scope-pill-count { font-family: var(--ed-mono);font-size: 0.67rem; padding: 0 5px; border-radius: 999px; background: var(--ed-surface); color: var(--ed-ink-muted); }
    #rcScopeTodayRadio:checked ~ .rc-scope-bar label[for="rcScopeTodayRadio"],
    #rcScopeAllRadio:checked ~ .rc-scope-bar label[for="rcScopeAllRadio"],
    .recent-calls-card[data-rc-scope="today"] .rc-scope-pill[data-rc-scope-value="today"].is-active,
    .recent-calls-card[data-rc-scope="all"] .rc-scope-pill[data-rc-scope-value="all"].is-active {
        background: var(--ed-accent-soft, rgba(59, 130, 246, 0.12)); color: var(--ed-ink); border-color: var(--ed-accent);
    }
    #rcScopeTodayRadio:checked ~ .recent-calls-table-wrap tr[data-rc-scope-row="cross-day"],
    #rcScopeAllRadio:checked ~ .rc-empty-today-banner { display: none; }
    .rc-empty-today-banner { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 9px 12px; font-size: 0.73rem; color: var(--ed-ink-muted); background: var(--ed-surface-well); border-top: 1px solid var(--ed-border); }
    .rc-empty-today-action { color: var(--ed-accent); font-weight: 600; cursor: pointer; }
    @media (max-width: 640px) {

        .recent-calls-table td.rc-time-cell { white-space: normal; min-width: 82px; }
        .rc-time .rc-date { display: block; font-size: 0.65rem; line-height: 1.15; color: var(--ed-ink-muted); }
        .rc-time .rc-hms { display: block; font-size: 0.73rem; line-height: 1.2; color: var(--ed-ink); }
    

        .telemetry-ledger-card {
            padding: 14px 14px;
        }
        .telemetry-hero-val {
            font-size: 1.45rem;
        }
        .telemetry-ledger-row {
            flex-wrap: wrap;
        }
        .telemetry-pill,
        .telemetry-warmth-badge {
            white-space: normal;
            overflow-wrap: anywhere;
        }
        .act-summary-bar {
            position: relative;
            padding: 10px 12px;
            gap: 6px 10px;
        }
        .act-summary-bar .act-stat {
            position: static;
            border-right: none;
            padding: 3px 6px;
        }
        .act-stat-warn { margin-left: 0; }
        .act-tl-item,
        .act-tl-turn-header,
        .cp-card-header,
        .act-conv-item,
        .acct-card {
            flex-wrap: wrap;
        }
        .acct-pools {
            flex-basis: 100%;
            align-items: flex-start;
        }
        .acct-pool-row { justify-content: flex-start; flex-wrap: wrap; }
        .acct-pool-models { justify-content: flex-start; }
        .act-tl-content,
        .act-tl-turn-text { flex-basis: 120px; }
        .act-tl-meta { max-width: 100%; flex-wrap: wrap; white-space: normal; }
        .act-conv-meta { flex-wrap: wrap; max-width: 100%; flex-shrink: 1; }
        .act-conv-meta-chip { white-space: normal; overflow-wrap: anywhere; max-width: 100%; }
        .act-tl-gm { max-width: 100%; min-width: 0; flex-wrap: wrap; flex-shrink: 1; }
        .seg-chips { flex-basis: 100%; max-width: 100%; min-width: 0; }
        .act-tl-gm-tag,
        .seg-chip,
        .cp-card-chip {
            max-width: 100%;
            white-space: normal;
            overflow-wrap: anywhere;
        }
    
}
    .recent-calls-table {
        width: 100%;
        min-width: 640px;
        border-collapse: collapse;
        font-size: 0.76rem;
        font-variant-numeric: tabular-nums lining-nums;
    }
    .recent-calls-table th {
        text-align: left;
        padding: 8px 10px;
        font-size: 0.71rem;
        font-weight: 600;
        color: var(--ed-ink-muted);
        background: var(--ed-surface-well);
        border-bottom: 1px solid var(--ed-border);
        white-space: nowrap;
    }
    .recent-calls-table th.rc-num,
    .recent-calls-table td.rc-num {
        text-align: right;
    }
    .recent-calls-table td {
        padding: 7px 10px;
        border-bottom: 1px solid var(--ed-border);
        color: var(--ed-ink);
        white-space: nowrap;
        vertical-align: middle;
    }
    .recent-calls-table tbody tr:last-child td {
        border-bottom: none;
    }
    
    .rc-model-cell {
        font-family: var(--ed-mono);
        font-size: 0.73rem;
        max-width: 190px;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .rc-sub {
        display: inline-block;
        margin-left: 4px;
        font-size: 0.68rem;
        color: var(--ed-ink-muted);
    }
    .rc-cache-hi { color: var(--ed-chart-cache, var(--ed-good)); font-weight: 600; }
    .rc-cost-val { font-weight: 600; color: var(--ed-ink); }
    .rc-unpriced {
        display: inline-flex;
        align-items: center;
        padding: 1px 6px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.69rem;
        font-weight: 550;
        background: var(--ed-surface-well);
        color: var(--ed-ink-muted);
        border: 1px solid var(--ed-border);
    }
    .rc-muted { color: var(--ed-ink-muted); }
    .rc-status {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 0.72rem;
        font-weight: 550;
    }
    .rc-status-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        display: inline-block;
        flex-shrink: 0;
    }
    .rc-status.is-ok { color: var(--ed-good); }
    .rc-status.is-ok .rc-status-dot { background: var(--ed-good); }
    .rc-status.is-retry { color: var(--ed-warn); }
    .rc-status.is-retry .rc-status-dot { background: var(--ed-warn); }
    .rc-status.is-err { color: var(--ed-danger); }
    .rc-status.is-err .rc-status-dot { background: var(--ed-danger); }

    /* ─── Responsive Breakpoints (Zero Overflow down to 320px) ─── */
    @media (max-width: 680px) {

        .telemetry-ledger-grid {
            grid-template-columns: minmax(0, 1fr);
        }
    
}

    

    @media (prefers-reduced-motion: reduce) {

        .acct-card,
        .acct-quota-fill,
        .acct-delete-link,
        .act-stat,
        .telemetry-bar-fill,
        .telemetry-cache-seg,
        .act-model-card,
        .act-card-row,
        .model-stats-err-toggle,
        .act-tl-item,
        .act-tl-turn,
        .act-tl-turn-header,
        .act-tl-turn-header::before,
        .act-tl-help-btn,
        .act-conv-item,
        .gm-err-expand,
        .gm-ue-header::before,
        .gm-ue-copy-btn,
        .gm-ue-tooltip,
        .gm-ue-summary::before,
        .ci-section-header,
        .ci-section-header::before,
        .cp-card,
        .cp-card-header,
        .cp-card-header::before,
        .ci-cap-fill,
        .ci-dna-chip,
        .tool-rank-bar,
        .tool-cat-header,
        .tool-cat-header::before,
        .tool-cat-chip,
        .tool-cat-clear-btn {
            transition: none;
        }
    
}

    .gm-anomaly-bar{display:flex;flex-wrap:wrap;gap:5px;padding:8px 12px;border-bottom:1px solid var(--ed-border);background:var(--ed-surface-well)}
.gm-anomaly-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:var(--ed-radius-pill);border:1px solid var(--ed-border);background:var(--ed-surface);color:var(--ed-ink-secondary);font-size:11px;cursor:pointer;font-family:inherit}
.gm-anomaly-pill.is-active{border-color:var(--ed-accent-border);background:var(--ed-accent-tint);color:var(--ed-accent);font-weight:600}
.gm-anomaly-pill.is-warn:not(.is-active){color:var(--ed-warn)}
.gm-anomaly-count{font-family:var(--ed-mono);font-size:10px}
.telemetry-speed-switch{display:inline-flex;gap:4px;margin-top:4px;flex-wrap:wrap}
.telemetry-mode-btn{padding:2px 7px;border-radius:var(--ed-radius-pill);border:1px solid var(--ed-border);background:var(--ed-surface-well);color:var(--ed-ink-secondary);font-size:10.5px;cursor:pointer;font-family:inherit}
.telemetry-mode-btn.is-active{border-color:var(--ed-accent-border);background:var(--ed-accent-tint);color:var(--ed-accent);font-weight:600}
.telemetry-scope-hint{margin:4px 0 0;font-size:11px;color:var(--ed-ink-muted);line-height:1.4}
.phase-bar-wrap{margin-top:6px}
.phase-bar-head{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--ed-ink-muted);margin-bottom:3px}
.phase-bar-track{display:flex;height:6px;border-radius:999px;overflow:hidden;background:var(--ed-surface-well);border:1px solid var(--ed-border)}
.phase-bar-inline{display:flex;height:3px;width:54px;border-radius:999px;overflow:hidden;background:var(--ed-surface-well);margin-top:3px;margin-left:auto}
.phase-seg-ttft{background:var(--ed-warn-fill,#d97706);display:block;height:100%}
.phase-seg-stream{background:var(--ed-accent);display:block;height:100%}
.telemetry-ttl-badge{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:var(--ed-radius-pill);font-size:11px;font-weight:550;border:1px solid var(--ed-border);background:var(--ed-surface-well);color:var(--ed-ink-secondary)}
.telemetry-ttl-badge.is-warm{background:var(--ed-good-tint);color:var(--ed-good);border-color:var(--ed-good-border)}
.telemetry-ttl-badge.is-cooling{background:var(--ed-warn-tint);color:var(--ed-warn);border-color:var(--ed-warn-border)}
.telemetry-ttl-badge.is-cold{background:var(--ed-danger-tint);color:var(--ed-danger);border-color:var(--ed-danger-border)}
.telemetry-miss-causes{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.telemetry-miss-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:var(--ed-radius-xs);font-size:10.5px;border:1px solid var(--ed-border);background:var(--ed-surface-well);color:var(--ed-ink-secondary)}
.telemetry-miss-chip.is-confirmed{border-color:var(--ed-warn-border);color:var(--ed-warn);background:var(--ed-warn-tint)}
`;
}

// ─── Section Builders ────────────────────────────────────────────────────────

function buildSummaryBar(
    s: ActivitySummary | null,
    gm: GMSummary | null,
    currentCascadeId?: string,
    telemetry?: SessionTelemetrySummary,
): string {
    const fmt = fmtCompactTokens;
    const overall = telemetry?.overall ?? computeTelemetrySummary(gm, { activeCascadeId: currentCascadeId }).overall;

    // ── SVG icons (shared from ICON) ──
    const iconCalls = ICON.bolt;
    const iconIn = ICON.file;
    const iconOut = ICON.externalLink;
    const iconCache = ICON.database;
    const iconSpeed = ICON.chart;
    const iconTtft = ICON.clock;
    const iconCacheHit = ICON.database;
    const iconCredits = ICON.star;
    const iconErr = ICON.shield;

    const renderStat = (cls: string, tip: string, icon: string, valCls: string, val: string | number, lbl: string): string =>
        `<div class="act-stat${cls ? ` ${cls}` : ''}" ${tip} tabindex="0"><span class="act-stat-icon">${icon}</span><span class="act-stat-val${valCls ? ` ${valCls}` : ''}">${val}</span><span class="act-stat-label">${lbl}</span></div>`;

    // ── Helper: build Speed / Avg TTFT / Cache Hit KPI cells from account-filtered GM telemetry ──
    const buildTelemetryKpiCells = (tel: TelemetryAggregate): string => {
        if (!gm || tel.totalCalls <= 0) { return ''; }

        const speedMetaParts: string[] = [];
        let speedBody = actBi(319);
        if (tel.weightedGenTokPerSec !== null) {
            speedMetaParts.push(`${actBi(4)} (n=${tel.speedSampleCount})`);
            if (tel.hasThinking && tel.weightedVisibleTokPerSec !== null) {
                speedMetaParts.push(`${actBi(5)} ${formatSpeed(tel.weightedVisibleTokPerSec)}`);
            }
            if (tel.medianGenTokPerSec !== null) {
                speedMetaParts.push(`${actBi(6)} ${formatSpeed(tel.medianGenTokPerSec)}`);
            }
            if (tel.weightedEndToEndTokPerSec !== null) {
                speedMetaParts.push(`${actBi(7)} ${formatSpeed(tel.weightedEndToEndTokPerSec)}`);
            }
        } else {
            speedBody = actBi(320);
        }
        const speedTip = richTipAttrs('gm-stat-speed', actBi(321), speedBody, speedMetaParts.join(' · ') || undefined);

        const ttftMetaParts: string[] = [];
        let ttftBody = actBi(322);
        if (tel.avgTtftSeconds !== null) {
            ttftMetaParts.push(`${actBi(8)} (n=${tel.ttftSampleCount})`);
            if (tel.cachedAvgTtftSeconds !== null && tel.uncachedAvgTtftSeconds !== null) {
                ttftMetaParts.push(`${actBi(9)} ${formatLatency(tel.cachedAvgTtftSeconds)} vs ${actBi(10)} ${formatLatency(tel.uncachedAvgTtftSeconds)}`);
            } else if (tel.medianTtftSeconds !== null) {
                ttftMetaParts.push(`p50 ${formatLatency(tel.medianTtftSeconds)}`);
            }
        } else {
            ttftBody = actBi(90);
        }
        const ttftTip = richTipAttrs('gm-stat-ttft', actBi(323), ttftBody, ttftMetaParts.join(' · ') || undefined);

        const cacheHitBody = tel.tokenCacheHitRate !== null ? actBi(324) : actBi(325);
        const cacheHitMeta = tel.tokenCacheHitRate !== null
            ? `${actBi(11)} · ${fmt(tel.totalCacheReadTokens)} / ${fmt(tel.totalPromptTokens)} · ${tel.cachedCallCount}/${tel.totalCalls} ${actBi(12)}`
            : undefined;
        const cacheHitTip = richTipAttrs('gm-stat-cache-hit', actBi(160), cacheHitBody, cacheHitMeta);
        const callRatioHtml = tel.tokenCacheHitRate !== null && tel.totalCalls > 0
            ? actTpl(2, tel.cachedCallCount, tel.totalCalls)
            : '';

        return [
            renderStat('act-stat-speed', speedTip, iconSpeed, 'val-speed', esc(formatSpeed(tel.weightedGenTokPerSec)), actBiHtml(13)),
            renderStat('act-stat-ttft', ttftTip, iconTtft, 'val-ttft', esc(formatLatency(tel.avgTtftSeconds)), actBiHtml(14)),
            renderStat('act-stat-cache-hit', cacheHitTip, iconCacheHit, 'val-cache-hit', `<span>${esc(formatCachePercent(tel.tokenCacheHitRate))}</span>${callRatioHtml}`, actBiHtml(199)),
        ].join('\n');
    };

    // ── Helper: build error chip from GM data ──
    const buildErrorChip = (gm2: GMSummary): string => {
        const errTotal = Object.values(gm2.retryErrorCodes || {}).reduce((a, b) => a + b, 0);
        if (errTotal <= 0 && gm2.totalRetryCount <= 0) { return ''; }
        const byConv = gm2.retryErrorCodesByConv || {};
        const convCount = Object.keys(byConv).length;
        const currentConvErrs: Record<string, number> = (currentCascadeId && convCount > 1) ? (byConv[currentCascadeId] || {}) : {};
        const convDelta = Object.values(currentConvErrs).reduce((a, b) => a + b, 0);
        const errCodes = Object.entries(gm2.retryErrorCodes || {}).sort((a, b) => b[1] - a[1]).map(([c, n]) => { const d = currentConvErrs[c] || 0; return d > 0 ? `${c} ×${n} (+${d})` : `${c} ×${n}`; }).join(', ');
        const wasteInfo = gm2.totalRetryTokens > 0 ? ` · ${fmt(gm2.totalRetryTokens)} ${actBi(15)}` : '';
        const errMeta = errCodes ? `${errCodes}${wasteInfo}` : `${gm2.totalRetryCount} ${actBi(16)}${wasteInfo}`;
        const errTip = richTipAttrs('gm-stat-errors', actBi(17), actBi(18), errMeta);
        const deltaHtml = convDelta > 0
            ? actTpl(3, richTipAttrs(
                'gm-stat-errors-delta',
                actBi(19),
                actBi(327, convDelta),
            ), convDelta)
            : '';
        return renderStat('act-stat-warn', errTip, iconErr, '', `${errTotal > 0 ? errTotal : gm2.totalRetryCount}${deltaHtml}`, actBiHtml(20));
    };

    const callsTip = richTipAttrs('gm-stat-calls', actBi(21), actBi(22), actBi(23));
    const cacheTip = richTipAttrs('gm-stat-cache', actBi(24), actBi(25), actBi(26));
    const creditsTip = richTipAttrs('gm-stat-credits', actBi(27), actBi(28));

    // When no activity data, show GM-only summary (with full rich-tip explanations!)
    if (!s && gm) {
        const gmInTip = richTipAttrs('gm-stat-in', actBi(29), actBi(30), actBi(31));
        const gmOutTip = richTipAttrs('gm-stat-out', actBi(32), actBi(33));
        return actTpl(4, renderStat('', callsTip, iconCalls, 'val-calls', gm.totalCalls, actBiHtml(34)), renderStat('', gmInTip, iconIn, 'val-in', fmt(gm.totalInputTokens), actBiHtml(35)), renderStat('', gmOutTip, iconOut, 'val-out', fmt(gm.totalOutputTokens), actBiHtml(36)), gm.totalCacheRead > 0 ? renderStat('', cacheTip, iconCache, 'val-cache', fmt(gm.totalCacheRead), actBiHtml(37)) : '', gm.totalCredits > 0 ? renderStat('', creditsTip, iconCredits, 'val-credits', gm.totalCredits.toFixed(1), actBiHtml(38)) : '', buildTelemetryKpiCells(overall), buildErrorChip(gm));
    }

    if (!s) { return ''; }

    // GM-specific: calls chip
    const gmCallsChip = gm && gm.totalCalls > 0
        ? renderStat('', callsTip, iconCalls, 'val-calls', gm.totalCalls, actBiHtml(34))
        : '';

    // Prefer account-filtered gm summary over cross-account ActivityTracker cached totals (#66 bug #7)
    const useFilteredGm = Boolean(gm && gm.totalCalls > 0);
    const hasGM = useFilteredGm || (s.gmTotalInputTokens || 0) > 0;
    const inTokens = useFilteredGm ? gm!.totalInputTokens : (hasGM ? s.gmTotalInputTokens! : s.totalInputTokens);
    const outTokens = useFilteredGm ? gm!.totalOutputTokens : (hasGM ? s.gmTotalOutputTokens! : s.totalOutputTokens);
    const inTip = richTipAttrs('gm-stat-in', actBi(39), hasGM ? actBi(40) : actBi(41), hasGM ? actBi(42) : actBi(43));
    const outTip = richTipAttrs('gm-stat-out', actBi(32), hasGM ? actBi(44) : actBi(45), hasGM ? actBi(42) : undefined);

    // Cache chip
    const cacheTokens = useFilteredGm ? gm!.totalCacheRead : (s.gmTotalCacheRead || 0);
    const cacheChip = cacheTokens > 0 ? renderStat('', cacheTip, iconCache, 'val-cache', fmt(cacheTokens), actBiHtml(37)) : '';

    // Credits chip
    const credits = useFilteredGm ? gm!.totalCredits : (s.gmTotalCredits || 0);
    const creditsChip = credits > 0 ? renderStat('', creditsTip, iconCredits, 'val-credits', credits.toFixed(1), actBiHtml(38)) : '';

    // Tool output chip
    const toolOutTip = richTipAttrs('gm-stat-tool-out', actBi(46), actBi(47));
    const toolOutChip = s.totalToolReturnTokens > 0
        ? renderStat('', toolOutTip, `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14l-4-4 4-4"/><path d="M5 10h11a4 4 0 0 1 0 8h-1"/></svg>`, '', fmt(s.totalToolReturnTokens), actBiHtml(48))
        : '';

    return actTpl(5, gmCallsChip, renderStat('', inTip, iconIn, 'val-in', fmt(inTokens), actBiHtml(35)), renderStat('', outTip, iconOut, 'val-out', fmt(outTokens), actBiHtml(36)), toolOutChip, cacheChip, creditsChip, buildTelemetryKpiCells(overall), gm ? buildErrorChip(gm) : '');
}

function renderTurnStartPill(kind: TurnStartKind, compact = false, keySuffix = 'turn'): string {
    const cfg: Partial<Record<TurnStartKind, readonly [number, number, number, number]>> = {
        cold: [50, 51, 52, 50],
        partial: [53, 54, 55, 56],
        warm: [57, 58, 59, 57],
    };
    const row = cfg[kind];
    if (!row) { return ''; }
    const tip = richTipAttrs(`gm-turn-start-${toSafeTipKey(keySuffix)}`, actBi(row[0]), actBi(row[1]), actBi(49));
    return actTpl(6, kind, compact ? ' is-compact' : '', kind, tip, actBiHtml(compact ? row[2] : row[3]));
}

function formatSignedTokenDeltaHtml(deltaTokens: number | null, isCompactionDrop = false, keySuffix = 'delta'): string {
    if (deltaTokens === null || !Number.isFinite(deltaTokens)) {
        return `<span class="rc-muted">—</span>`;
    }
    const safeSuffix = toSafeTipKey(keySuffix);
    const absStr = fmtCompactTokens(Math.abs(deltaTokens));
    if (deltaTokens === 0) {
        return `<span class="rc-muted">0</span>`;
    }
    if (deltaTokens > 0) {
        const tip = richTipAttrs(
            `gm-net-delta-${safeSuffix}`,
            actBi(60),
            actBi(328, absStr),
            actBi(61),
        );
        return actTpl(7, deltaTokens, tip, esc(absStr));
    }
    const cls = isCompactionDrop ? 'rc-delta rc-delta-neg rc-delta-compaction' : 'rc-delta rc-delta-neg';
    const tip = isCompactionDrop
        ? richTipAttrs(
            `gm-net-delta-${safeSuffix}`,
            actBi(62),
            actBi(329, absStr),
            actBi(63),
        )
        : richTipAttrs(
            `gm-net-delta-${safeSuffix}`,
            actBi(64),
            actBi(330, absStr),
        );
    return actTpl(8, cls, deltaTokens, tip, esc(absStr));
}

function resolveEffectiveTurnDiagnostics(
    gm: GMSummary | null,
    activeCascadeId: string | undefined,
    explicit?: TurnDiagnosticsSummary | null,
): TurnDiagnosticsSummary | null {
    if (explicit && explicit.turns.length > 0) {
        return explicit;
    }
    if (!gm || !Array.isArray(gm.conversations)) { return null; }
    const activeConv = activeCascadeId
        ? gm.conversations.find(c => c.cascadeId === activeCascadeId && c.calls.length > 0)
        : undefined;
    if (activeCascadeId) {
        return activeConv ? analyzeTurnDiagnostics(activeConv.calls) : null;
    }
    const withCalls = gm.conversations.filter(c => c.calls.length > 0);
    if (withCalls.length === 0) { return null; }
    // Prefer the conversation containing the most recent call
    const latestConv = withCalls[withCalls.length - 1];
    return analyzeTurnDiagnostics(latestConv.calls);
}

function derivePromptCacheTtlFromSummary(
    gm: GMSummary | null,
    currentUsage?: ContextUsage | null,
    nowMsOverride?: number,
): PromptCacheTtlEvaluation | null {
    if (!gm || !Array.isArray(gm.conversations)) { return null; }
    const activeConv = currentUsage?.cascadeId
        ? gm.conversations.find(c => c.cascadeId === currentUsage.cascadeId && c.calls.length > 0)
        : undefined;
    const targetConv = activeConv;
    if (!targetConv || targetConv.calls.length === 0) { return null; }

    const sorted = [...targetConv.calls].sort((a, b) => {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
        return ta - tb;
    });
    const latest = sorted[sorted.length - 1];
    const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
    const latestMs = latest.createdAt ? Date.parse(latest.createdAt) : Number.NaN;
    const prevMs = prev?.createdAt ? Date.parse(prev.createdAt) : Number.NaN;
    const nowMs = typeof nowMsOverride === 'number' && Number.isFinite(nowMsOverride)
        ? nowMsOverride
        : Date.now();
    const lastEventMs = Number.isFinite(latestMs) ? latestMs : (Number.isFinite(prevMs) ? prevMs : null);
    const branch = currentUsage?.branchName || 'default';
    const currentModel = latest.responseModel || latest.model || latest.modelDisplay || 'unknown';
    const prevModel = prev ? (prev.responseModel || prev.model || prev.modelDisplay || '') : '';
    const cacheTelemetryAvailable = latest.cacheTelemetryAvailable !== false;
    const prevPrompt = prev ? (prev.inputTokens || 0) + (prev.cacheReadTokens || 0) + (prev.cacheCreationTokens || 0) : 0;
    const curPrompt = (latest.inputTokens || 0) + (latest.cacheReadTokens || 0) + (latest.cacheCreationTokens || 0);
    const compactionConfirmed = Boolean(
        prev && typeof latest.checkpointIndex === 'number' && typeof prev.checkpointIndex === 'number'
        && latest.checkpointIndex > prev.checkpointIndex,
    );
    const compactionSuspected = !compactionConfirmed && prevPrompt > 4000 && curPrompt > 0 && curPrompt < prevPrompt * 0.65;

    return evaluatePromptCacheTtl({
        key: {
            account: 'active',
            backend: 'local',
            conversation: targetConv.cascadeId || currentUsage?.cascadeId || 'active',
            model: currentModel,
            branch,
        },
        lastEventKey: prev ? {
            account: 'active',
            backend: 'local',
            conversation: targetConv.cascadeId || currentUsage?.cascadeId || 'active',
            model: prevModel || currentModel,
            branch,
        } : undefined,
        lastEventMs,
        nowMs,
        measured: {
            inputTokens: latest.inputTokens,
            cacheReadTokens: cacheTelemetryAvailable ? latest.cacheReadTokens : null,
            cacheCreationTokens: cacheTelemetryAvailable ? latest.cacheCreationTokens : null,
            cacheTelemetryAvailable,
        },
        transition: prev ? {
            previousModel: prevModel,
            currentModel,
            modelSwitchConfirmed: Boolean(prevModel && currentModel && prevModel !== currentModel && latest.modelAccuracy === 'exact'),
            previousCheckpointIndex: prev.checkpointIndex,
            currentCheckpointIndex: latest.checkpointIndex,
            compactionConfirmed,
            compactionSuspected,
            hadPriorWarmCache: (prev.cacheReadTokens || 0) > 0,
        } : null,
    });
}

function renderCacheMissCauseLabelHtml(c: CacheMissCause): string {
    const keyMap: Record<CacheMissCause['cause'], string> = {
        model_switch: 'cache.cause.modelSwitch',
        idle_timeout: 'cache.cause.idleTtl',
        compaction: 'cache.cause.compaction',
        branch_change: 'cache.cause.branchChange',
        unknown: 'cache.possibleMissCause',
    };
    const isConfirmed = c.confidence === 'confirmed_event';
    const prefix = isConfirmed ? `${actBiHtml(65)}: ` : '';
    const baseLabel = tHtml(keyMap[c.cause]);
    return actTpl(9, isConfirmed ? ' is-confirmed' : '', esc(c.cause), esc(c.confidence), prefix, baseLabel);
}

function buildTelemetryLedgerSection(
    telemetry: SessionTelemetrySummary,
    turnDiagnostics?: TurnDiagnosticsSummary | null,
    extra?: {
        speedMetricMode?: SpeedMetricMode;
        cacheTtl?: PromptCacheTtlEvaluation | null;
        calls?: GMCallEntry[];
    },
): string {
    const o = telemetry.overall;
    if (o.totalCalls <= 0) { return ''; }

    const fmt = fmtCompactTokens;
    const speedMode: SpeedMetricMode = extra?.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const calls = extra?.calls || [];
    const decodeWeighted: WeightedSpeedMetricSummary | null = calls.length > 0 ? computeWeightedSpeedMetric(calls, 'decode') : null;
    const e2eWeighted: WeightedSpeedMetricSummary | null = calls.length > 0 ? computeWeightedSpeedMetric(calls, 'e2e') : null;
    const activeWeighted = speedMode === 'e2e' ? e2eWeighted : decodeWeighted;
    const primarySpeedVal = speedMode === 'e2e'
        ? (e2eWeighted?.weightedTokPerSec ?? o.weightedEndToEndTokPerSec)
        : (decodeWeighted?.weightedTokPerSec ?? o.weightedGenTokPerSec);
    const coverageCount = activeWeighted?.coverage.measuredCount ?? o.speedSampleCount;
    const coverageTotal = activeWeighted?.coverage.totalCount ?? o.totalCalls;
    const measuredPhases = computeMeasuredModelCallPhases({
        ttftSeconds: o.avgTtftSeconds,
        streamingSeconds: o.avgStreamingSeconds,
    });

    const sectionIcon = `<svg class="act-icon act-icon-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
    const speedIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>`;
    const cacheIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;

    // ── Left L1 Card: Generation Speed & TTFT ──
    const speedScopeTip = richTipAttrs(
        'gm-tel-speed-scope',
        actBi(66),
        actBi(67),
        actBi(331, coverageCount, coverageTotal),
    );
    const speedScopePill = coverageCount > 0
        ? actTpl(10, coverageCount, coverageTotal, speedScopeTip, tHtml('speed.sampleCoverage'), coverageCount, coverageTotal, actBiHtml(12))
        : actTpl(11, coverageTotal, speedScopeTip, actBiHtml(68));

    const speedHeroMetaParts: string[] = [];
    if (o.weightedGenTokPerSec !== null) {
        speedHeroMetaParts.push(`${t('speed.decode')}: ${formatSpeed(o.weightedGenTokPerSec)}`);
    }
    if (o.weightedEndToEndTokPerSec !== null) {
        speedHeroMetaParts.push(`${t('speed.e2eModelCall')}: ${formatSpeed(o.weightedEndToEndTokPerSec)}`);
    }
    if (o.hasThinking && o.weightedVisibleTokPerSec !== null) {
        speedHeroMetaParts.push(`${actBi(5)}: ${formatSpeed(o.weightedVisibleTokPerSec)}`);
    }
    const speedHeroTipAttr = speedHeroMetaParts.length > 0
        ? ` ${richTipAttrs(
            'gm-tel-speed-hero',
            speedMode === 'e2e' ? t('speed.e2eModelCall') : t('speed.decode'),
            t('speed.e2eScopeHint'),
            speedHeroMetaParts.join(' · '),
        )}`
        : '';

    const secondarySpeedHtml = speedMode === 'e2e'
        ? (o.weightedGenTokPerSec !== null
            ? actTpl(12, richTipAttrs(
                'gm-tel-speed-e2e',
                t('speed.decode'),
                actBi(69),
            ), tHtml('speed.decode'), esc(formatSpeed(o.weightedGenTokPerSec)))
            : '')
        : (o.weightedEndToEndTokPerSec !== null
            ? actTpl(12, richTipAttrs(
                'gm-tel-speed-e2e',
                t('speed.e2eModelCall'),
                t('speed.e2eScopeHint'),
                actBi(70),
            ), tHtml('speed.e2eModelCall'), esc(formatSpeed(o.weightedEndToEndTokPerSec)))
            : '');

    const speedModeBarHtml = actTpl(13, esc(actBi(71)), speedMode, speedMode === 'decode' ? ' is-active' : '', speedMode === 'decode' ? 'true' : 'false', tHtml('speed.decode'), speedMode === 'e2e' ? ' is-active' : '', speedMode === 'e2e' ? 'true' : 'false', tHtml('speed.e2eModelCall'), tHtml('speed.e2eScopeHint'));

    const phaseBarHtml = measuredPhases.ttftSharePct !== null && measuredPhases.streamingSharePct !== null
        ? actTpl(14, measuredPhases.phaseSource, measuredPhases.scope, richTipAttrs(
            'gm-tel-measured-phases',
            t('speed.phaseBar'),
            actBi(332, formatLatency((measuredPhases.ttftMs ?? 0) / 1000), measuredPhases.ttftSharePct.toFixed(0), formatLatency((measuredPhases.streamingMs ?? 0) / 1000), measuredPhases.streamingSharePct.toFixed(0)),
        ), tHtml('speed.phaseBar'), tHtml('speed.ttft'), measuredPhases.ttftSharePct.toFixed(0), actBiHtml(72), measuredPhases.streamingSharePct.toFixed(0), measuredPhases.ttftSharePct.toFixed(1), measuredPhases.streamingSharePct.toFixed(1))
        : '';

    const speedSubItems: string[] = [];
    if (o.latestGenTokPerSec !== null) {
        speedSubItems.push(actTpl(15, richTipAttrs(
            'gm-tel-speed-latest',
            actBi(73),
            actBi(74),
        ), actBiHtml(75), esc(formatSpeed(o.latestGenTokPerSec))));
    }
    if (o.medianGenTokPerSec !== null) {
        speedSubItems.push(actTpl(15, richTipAttrs(
            'gm-tel-speed-p50',
            actBi(76),
            actBi(77),
        ), actBiHtml(78), esc(formatSpeed(o.medianGenTokPerSec))));
    }
    if (o.minGenTokPerSec !== null && o.maxGenTokPerSec !== null && o.speedSampleCount >= 2) {
        speedSubItems.push(actTpl(15, richTipAttrs(
            'gm-tel-speed-range',
            actBi(79),
            actBi(80),
        ), actBiHtml(81), esc(formatSpeedRange(o.minGenTokPerSec, o.maxGenTokPerSec))));
    }
    if (o.hasThinking && o.weightedVisibleTokPerSec !== null) {
        speedSubItems.push(actTpl(16, richTipAttrs(
            'gm-tel-speed-visible',
            actBi(82),
            actBi(83),
            actBi(84),
        ), actBiHtml(5), esc(formatSpeed(o.weightedVisibleTokPerSec))));
    }
    const speedSubHtml = speedSubItems.length > 0
        ? actTpl(17, speedSubItems.join(''))
        : actTpl(18, actBiHtml(85));

    // Cached vs Uncached TTFT Comparison
    let ttftDeltaHtml = '';
    if (o.cachedAvgTtftSeconds !== null && o.uncachedAvgTtftSeconds !== null && o.ttftCacheDeltaPct !== null) {
        const roundedDelta = Math.round(o.ttftCacheDeltaPct);
        const sign = roundedDelta > 0 ? '+' : '';
        const deltaCls = roundedDelta < 0 ? 'is-faster' : 'is-neutral';
        const deltaBody = roundedDelta < 0
            ? actBi(333, Math.abs(roundedDelta))
            : roundedDelta > 0
                ? actBi(334, roundedDelta)
                : actBi(86);
        const deltaTip = richTipAttrs(
            'gm-tel-ttft-delta',
            actBi(87),
            deltaBody,
            actBi(335, formatLatency(o.cachedAvgTtftSeconds), formatLatency(o.uncachedAvgTtftSeconds)),
        );
        ttftDeltaHtml = actTpl(19, deltaCls, deltaTip, sign, roundedDelta);
    }

    const renderTtftTrack = (labelEn: string, labelZh: string, sec: number, n: number, fillCls: string, pct: number): string =>
        actTpl(20, tBiHtml(labelEn, labelZh), esc(formatLatency(sec)), n, fillCls, pct);
    let ttftTracksHtml = '';
    if (o.cachedAvgTtftSeconds !== null && o.uncachedAvgTtftSeconds !== null) {
        const maxTtft = Math.max(o.cachedAvgTtftSeconds, o.uncachedAvgTtftSeconds);
        const cPct = maxTtft > 0 ? Math.max(4, Math.round((o.cachedAvgTtftSeconds / maxTtft) * 100)) : 0;
        const uPct = maxTtft > 0 ? Math.max(4, Math.round((o.uncachedAvgTtftSeconds / maxTtft) * 100)) : 0;
        ttftTracksHtml = actTpl(21, renderTtftTrack('Cached TTFT', '命中缓存', o.cachedAvgTtftSeconds, o.cachedTtftCount, 'telemetry-bar-fill-cache', cPct), renderTtftTrack('Uncached TTFT', '未命中缓存', o.uncachedAvgTtftSeconds, o.uncachedTtftCount, 'telemetry-bar-fill-uncached', uPct));
    } else if (o.cachedAvgTtftSeconds !== null) {
        ttftTracksHtml = actTpl(22, renderTtftTrack('Cached TTFT', '命中缓存', o.cachedAvgTtftSeconds, o.cachedTtftCount, 'telemetry-bar-fill-cache', 100), actBiHtml(88));
    } else if (o.uncachedAvgTtftSeconds !== null) {
        ttftTracksHtml = actTpl(22, renderTtftTrack('Uncached TTFT', '未命中缓存', o.uncachedAvgTtftSeconds, o.uncachedTtftCount, 'telemetry-bar-fill-uncached', 100), actBiHtml(89));
    } else if (o.avgTtftSeconds !== null) {
        const rangeNote = o.minTtftSeconds !== null && o.maxTtftSeconds !== null && o.ttftSampleCount >= 2
            ? actTpl(23, actBiHtml(81), esc(formatLatency(o.minTtftSeconds)), esc(formatLatency(o.maxTtftSeconds)))
            : '';
        ttftTracksHtml = actTpl(21, renderTtftTrack('Avg TTFT', '平均首字延迟', o.avgTtftSeconds, o.ttftSampleCount, 'telemetry-bar-fill-avg', 100), rangeNote);
    } else {
        ttftTracksHtml = actTpl(24, actBiHtml(90));
    }

    const ttftFootParts: string[] = [];
    if (o.medianTtftSeconds !== null) {
        ttftFootParts.push(`<span ${richTipAttrs(
            'gm-tel-ttft-p50',
            actBi(91),
            actBi(92),
        )}>p50 ${esc(formatLatency(o.medianTtftSeconds))}</span>`);
    }
    if (o.p95TtftSeconds !== null && o.ttftSampleCount >= 2) {
        ttftFootParts.push(`<span ${richTipAttrs(
            'gm-tel-ttft-p95',
            actBi(93),
            actBi(94),
        )}>p95 ${esc(formatLatency(o.p95TtftSeconds))}</span>`);
    }
    if (o.avgStreamingSeconds !== null) {
        ttftFootParts.push(`<span ${richTipAttrs(
            'gm-tel-ttft-stream',
            actBi(95),
            actBi(96),
        )}>${actBiHtml(97)} ${esc(formatLatency(o.avgStreamingSeconds))}</span>`);
    }
    const ttftFootHtml = ttftFootParts.length > 0
        ? actTpl(25, ttftFootParts.join(' · '))
        : '';

    const leftCard = actTpl(26, speedMode, speedIcon, actBiHtml(98), speedScopePill, speedHeroTipAttr, primarySpeedVal === null ? ' is-empty' : '', esc(formatSpeed(primarySpeedVal)), secondarySpeedHtml, speedModeBarHtml, phaseBarHtml, speedSubHtml, actBiHtml(99), ttftDeltaHtml, ttftTracksHtml, ttftFootHtml);

    // ── Right L1 Card: Prompt Cache Efficiency & Savings (Provider-Measured + 5m Idle TTL Heuristic) ──
    const warmthLabels: Record<CacheState, string> = {
        warm: actBiHtml(100),
        warming: actBiHtml(101),
        cold: tHtml('cache.measuredMiss'),
        unknown: actBiHtml(102),
    };
    const warmthDesc: Record<CacheState, string> = {
        warm: actBi(103),
        warming: actBi(104),
        cold: actBi(105),
        unknown: actBi(106),
    };
    const warmthTip = richTipAttrs(
        'gm-tel-cache-warmth',
        actBi(107),
        warmthDesc[o.latestCacheState],
        actBi(108),
    );
    const warmthBadge = actTpl(27, o.latestCacheState, warmthTip, warmthLabels[o.latestCacheState]);

    const cacheTtl = extra?.cacheTtl ?? null;
    const ttlRowHtml = cacheTtl ? (() => {
        const ttlLabelHtml = cacheTtl.clockAnomaly !== 'none'
            ? tHtml('cache.cause.clockJump')
            : cacheTtl.ttlEstimateState === 'warm'
                ? tHtml('cache.ttlWarm')
                : cacheTtl.ttlEstimateState === 'cooling'
                    ? tHtml('cache.ttlExpiring')
                    : cacheTtl.ttlEstimateState === 'cold'
                        ? tHtml('cache.ttlColdPredicted')
                        : actBiHtml(109);
        const ttlCountdownStr = cacheTtl.clockAnomaly === 'none' && cacheTtl.remainingTtlSeconds !== null && cacheTtl.ttlEstimateState !== 'cold'
            ? ` · ${Math.round(cacheTtl.remainingTtlSeconds)}s`
            : (cacheTtl.clockAnomaly === 'none' && cacheTtl.idleSeconds !== null ? ` · ${Math.round(cacheTtl.idleSeconds)}s` : '');
        const measuredReuseStr = cacheTtl.measuredReusePct !== null
            ? `${cacheTtl.measuredReusePct.toFixed(1)}%`
            : t('cache.unreported');
        const causesHtml = cacheTtl.possibleCauses.length > 0
            ? `<div class="telemetry-miss-causes" data-cache-miss-causes="true">${cacheTtl.possibleCauses.map(renderCacheMissCauseLabelHtml).join('')}</div>`
            : '';
        const ttlTip = richTipAttrs(
            'gm-tel-cache-ttl-5m',
            t('cache.ttl5mHeuristic'),
            actBi(110),
            `${t('cache.measuredReuse')}: ${measuredReuseStr}`,
        );
        return `<div class="telemetry-ledger-row" data-cache-ttl-row="true">
                <span class="telemetry-ledger-key" ${ttlTip} tabindex="0">${tHtml('cache.ttl5mHeuristic')}</span>
                <span class="telemetry-ledger-val-group"><span class="telemetry-ttl-badge is-${esc(cacheTtl.ttlEstimateState)}" data-cache-ttl-state="${esc(cacheTtl.ttlEstimateState)}" data-cache-ttl-source="${esc(cacheTtl.ttlSource)}">${ttlLabelHtml}${esc(ttlCountdownStr)}</span><span class="telemetry-ledger-sub" data-cache-source="provider_measured">${tHtml('cache.measuredReuse')}: ${esc(measuredReuseStr)}</span></span>
            </div>${causesHtml ? actTpl(28, tHtml('cache.possibleMissCause'), causesHtml) : ''}`;
    })() : '';

    const totalPrompt = o.totalPromptTokens;
    const readPct = totalPrompt > 0 ? (o.totalCacheReadTokens / totalPrompt) * 100 : 0;
    const freshPct = totalPrompt > 0 ? (o.totalFreshInputTokens / totalPrompt) * 100 : 0;
    const writePct = totalPrompt > 0 ? (o.totalCacheCreationTokens / totalPrompt) * 100 : 0;
    const additivePromptMeta = actBi(111);

    const segRead = readPct > 0
        ? actTpl(29, readPct.toFixed(2), richTipAttrs(
            'gm-tel-cache-seg-read',
            actBi(112),
            actBi(336, fmt(o.totalCacheReadTokens), readPct.toFixed(1)),
            additivePromptMeta,
        ))
        : '';
    const segFresh = freshPct > 0
        ? actTpl(30, freshPct.toFixed(2), richTipAttrs(
            'gm-tel-cache-seg-fresh',
            actBi(113),
            actBi(337, fmt(o.totalFreshInputTokens), freshPct.toFixed(1)),
            additivePromptMeta,
        ))
        : '';
    const segWrite = writePct > 0
        ? actTpl(31, writePct.toFixed(2), richTipAttrs(
            'gm-tel-cache-seg-write',
            actBi(114),
            actBi(338, fmt(o.totalCacheCreationTokens), writePct.toFixed(1)),
            additivePromptMeta,
        ))
        : '';

    const cacheWriteLegend = o.totalCacheCreationTokens > 0
        ? `<span class="telemetry-legend-item"><span class="telemetry-legend-dot telemetry-legend-dot-write"></span><span>${actBiHtml(114)}</span></span>`
        : '';

    const cacheWriteSub = o.totalCacheCreationTokens > 0
        ? ` · <span>${actBiHtml(114)} ${fmt(o.totalCacheCreationTokens)}</span>`
        : '';

    const reuseSub = o.totalCacheCreationTokens > 0 && o.cacheReuseRate !== null
        ? actTpl(32, richTipAttrs(
            'gm-tel-cache-reuse',
            actBi(115),
            actBi(116),
            actBi(117),
        ), actBiHtml(118), esc(formatCachePercent(o.cacheReuseRate)))
        : '';

    const savingsMoney = o.estCacheSavingsUsd !== null && o.estCacheSavingsUsd > 0
        ? formatSavingsMoney(o.estCacheSavingsUsd)
        : '';
    const savingsHtml = o.estCacheSavedTokens > 0
        ? `<span><b>${fmt(o.estCacheSavedTokens)}</b> tokens</span>${savingsMoney ? actTpl(33, esc(savingsMoney)) : ''}`
        : `<span class="telemetry-ledger-muted">—</span>`;

    const cacheHeroCls = o.tokenCacheHitRate === null ? ' is-empty' : o.tokenCacheHitRate > 0 ? ' is-cache' : '';
    const cacheHeroMeta = totalPrompt > 0
        ? actTpl(34, richTipAttrs(
            'gm-tel-prompt-total',
            actBi(119),
            actBi(120),
            additivePromptMeta,
        ), fmt(totalPrompt), actBiHtml(121))
        : actTpl(35, actBiHtml(122));

    const lastTurnCacheRowHtml = (() => {
        if (!turnDiagnostics || (turnDiagnostics.lastTurnCacheHitPct === null && turnDiagnostics.sessionCacheHitPct === null)) {
            return '';
        }
        const lastPctStr = turnDiagnostics.lastTurnCacheHitPct !== null
            ? `${turnDiagnostics.lastTurnCacheHitPct.toFixed(1)}%`
            : '—';
        const sessionPctStr = turnDiagnostics.sessionCacheHitPct !== null
            ? `${turnDiagnostics.sessionCacheHitPct.toFixed(1)}%`
            : formatCachePercent(o.tokenCacheHitRate);
        const startPill = renderTurnStartPill(turnDiagnostics.lastTurnStartKind, false, 'tel-last-turn');
        return actTpl(36, richTipAttrs(
                    'gm-tel-last-turn-cache',
                    actBi(123),
                    actBi(124),
                ), actBiHtml(125), esc(lastPctStr), startPill, actBiHtml(126), esc(sessionPctStr));
    })();

    const rightCard = actTpl(37, cacheIcon, actBiHtml(127), warmthBadge, cacheHeroCls, esc(formatCachePercent(o.tokenCacheHitRate)), cacheHeroMeta, segRead, segFresh, segWrite, actBiHtml(112), actBiHtml(113), cacheWriteLegend, ttlRowHtml, lastTurnCacheRowHtml, actBiHtml(112), fmt(o.totalCacheReadTokens), actBiHtml(113), fmt(o.totalFreshInputTokens), cacheWriteSub, actBiHtml(128), o.cachedCallCount, o.totalCalls, tBiHtml(o.totalCalls === 1 ? 'call' : 'calls', '调用'), reuseSub, richTipAttrs(
                    'gm-tel-cache-savings',
                    actBi(129),
                    actBi(130),
                    actBi(131),
                ), actBiHtml(132), savingsHtml);

    const gmBadgeTip = richTipAttrs(
        'gm-data-badge',
        actBi(133),
        actBi(134),
        actBi(135),
    );

    return actTpl(38, sectionIcon, actBiHtml(136), gmBadgeTip, tHtml('nav.modelCalls'), leftCard, rightCard);
}

const MAX_RECENT_CALLS_ROWS = 20;

function formatRecentCallCachePct(rate: number | null): string {
    if (rate === null || !Number.isFinite(rate)) { return '—'; }
    const pct = Math.max(0, Math.min(100, rate * 100));
    return `${pct.toFixed(2)}%`;
}

/**
 * Build the collapsible Recent Calls Ledger table (latest 20 account-filtered calls).
 * Presents actual model, fresh input, output (thinking share), cache hit %, call cost
 * (or honest Unpriced badge), TTFT, total latency (TTFT+stream), noise-gated speed, and status.
 */
function buildRecentCallsLedger(
    gm: GMSummary,
    customPricing: Record<string, ModelPricing>,
    currentUsage?: ContextUsage | null,
    options?: GMDataTabOptions,
): string {
    const activeAnomalyFilter: GmAnomalyFilterSelection = options?.anomalyFilter ?? 'all';
    const activeScope: 'today' | 'all' = options?.recentCallsScope === 'all' ? 'all' : 'today';
    const speedMode: SpeedMetricMode = options?.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const currency: CurrencyInput = options?.currency ?? 'USD';
    const resolvedCurrency = resolveCurrencyConfig(currency);
    const isDefaultUsd = resolvedCurrency.preset.code === 'USD' && !resolvedCurrency.isCustomRate;
    const refNowMs = typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const refDate = new Date(refNowMs);
    const todayKey = toLocalDateKey(refDate);
    const todayStartMs = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 0, 0, 0, 0).getTime();
    const lang = getLanguage();

    const allCalls: GMCallEntry[] = [];
    const callDiagMap = new WeakMap<GMCallEntry, TurnDiagnosticEntry>();
    const callAttrMap = new WeakMap<GMCallEntry, AttributedGMCall>();
    const callConvMetaMap = new WeakMap<GMCallEntry, { cascadeId: string; title: string; suffixMinValidMs: number }>();
    for (const conv of gm.conversations) {
        if (conv.calls.length > 0) {
            const suffixMin = computeSuffixMinValidTimestamps(conv.calls);
            const convDiag = analyzeTurnDiagnostics(conv.calls, { maxTurns: conv.calls.length });
            for (let ci = 0; ci < conv.calls.length; ci++) {
                const entry = convDiag.turns[ci];
                if (entry) {
                    callDiagMap.set(conv.calls[ci], entry);
                }
                callConvMetaMap.set(conv.calls[ci], {
                    cascadeId: conv.cascadeId || '',
                    title: conv.title || '',
                    suffixMinValidMs: suffixMin[ci],
                });
            }
            const isActiveConv = Boolean(currentUsage?.cascadeId && conv.cascadeId === currentUsage.cascadeId);
            const convAttr = classifyConversationCalls(
                conv.calls,
                isActiveConv
                    ? {
                        orchestratorConfig: currentUsage?.orchestratorConfig,
                        orchestratorHistory: currentUsage?.orchestratorHistory,
                    }
                    : undefined,
                customPricing,
            );
            for (let ci = 0; ci < conv.calls.length; ci++) {
                const attr = convAttr[ci];
                if (attr) {
                    callAttrMap.set(conv.calls[ci], attr);
                }
            }
        }
        for (const call of conv.calls) {
            allCalls.push(call);
        }
    }
    if (allCalls.length === 0) { return ''; }

    const isCallInTodayScope = (call: GMCallEntry, ts: number): boolean => {
        if (Number.isFinite(ts)) {
            return toLocalDateKey(new Date(ts)) === todayKey;
        }
        const meta = callConvMetaMap.get(call);
        if (meta && Number.isFinite(meta.suffixMinValidMs) && meta.suffixMinValidMs < todayStartMs) {
            return false;
        }
        return true;
    };

    const indexed = allCalls.map((call, order) => {
        const ts = call.createdAt ? Date.parse(call.createdAt) : Number.NaN;
        return {
            call,
            order,
            ts,
            isToday: isCallInTodayScope(call, ts),
        };
    });
    indexed.sort((a, b) => {
        const aValid = Number.isFinite(a.ts);
        const bValid = Number.isFinite(b.ts);
        if (aValid && bValid && a.ts !== b.ts) { return b.ts - a.ts; }
        if (aValid !== bValid) { return aValid ? -1 : 1; }
        return b.order - a.order;
    });

    const recent = indexed.slice(0, MAX_RECENT_CALLS_ROWS);
    const shownTodayCalls = recent.filter(r => r.isToday).length;
    const recentCalls = recent.map(r => r.call);
    const anomalySummary = filterGmAnomalies(recentCalls, { customPricing });
    const rowsHtml: string[] = [];
    const isRawModelPlaceholder = (v: string): boolean => /^MODEL_[A-Z0-9_]+$/i.test((v || '').trim());

    for (let ri = 0; ri < recent.length; ri++) {
        const { call, isToday: rowIsToday } = recent[ri];
        const rowKey = `rc-${toSafeTipKey(call.executionId || 'call')}-${ri}`;
        const anomalyMatch = classifyGmCallAnomalies(call, { customPricing });
        const rowAnomalies = anomalyMatch.anomalies;
        const rowVisible = activeAnomalyFilter === 'all'
            ? true
            : activeAnomalyFilter === 'any'
                ? rowAnomalies.length > 0
                : rowAnomalies.includes(activeAnomalyFilter);

        const dtParts = call.createdAt ? formatDateTimeParts(call.createdAt) : null;
        const convMeta = callConvMetaMap.get(call);
        const shortCid = convMeta?.cascadeId ? convMeta.cascadeId.slice(0, 8) : '';
        const sessionSummary = convMeta
            ? (convMeta.title ? `${convMeta.title}${shortCid ? ` (${shortCid})` : ''}` : shortCid)
            : '';
        const timeCellHtml = dtParts
            ? actTpl(39, esc(call.createdAt), esc(dtParts.date), esc(dtParts.time))
            : (call.createdAt ? esc(call.createdAt) : '—');
        const timeTipAttr = dtParts
            ? ` ${richTipAttrs(
                `${rowKey}-time`,
                dtParts.full,
                actBi(339, dtParts.full, call.createdAt),
                sessionSummary ? actBi(340, sessionSummary) : undefined,
            )} tabindex="0"`
            : '';

        const actualModelRaw = call.responseModel || call.modelDisplay || call.model || '—';
        const resolvedCallModelId = resolveModelId(call.model || call.modelDisplay || call.responseModel || '') || call.model || '';
        const normalizedPrimary = normalizeModelDisplayName(call.modelDisplay || call.model || '');
        const normalizedResp = normalizeModelDisplayName(call.responseModel || '');
        const baseDisplayModel = (normalizedPrimary && !isRawModelPlaceholder(normalizedPrimary))
            ? normalizedPrimary
            : (normalizedResp && !isRawModelPlaceholder(normalizedResp))
                ? normalizedResp
                : (call.responseModel || normalizedPrimary || actualModelRaw);
        const displayModel = resolvedCallModelId
            ? localizePickerEffortLabel(resolvedCallModelId, baseDisplayModel, lang)
            : baseDisplayModel;

        const requestedLabel = normalizedPrimary && !isRawModelPlaceholder(normalizedPrimary)
            ? normalizedPrimary
            : (call.modelDisplay || call.model || '');
        const rawResp = (call.responseModel || '').trim();
        const modelTipBody = rawResp && rawResp !== displayModel
            ? (requestedLabel && requestedLabel !== rawResp
                ? actBi(341, requestedLabel, rawResp)
                : actBi(342, rawResp))
            : actBi(137);
        const modelTip = richTipAttrs(
            `${rowKey}-model`,
            displayModel,
            modelTipBody,
            call.apiProvider ? call.apiProvider.replace('API_PROVIDER_', '').replace(/_/g, ' ') : undefined,
        );

        const attr = callAttrMap.get(call);
        const roleBadgeHtml = attr && attr.role !== 'direct'
            ? renderCallRoleBadgeHtml(attr.role, false, undefined, rowKey)
            : '';
        const modelCellHtml = roleBadgeHtml
            ? actTpl(40, esc(displayModel), roleBadgeHtml)
            : esc(displayModel);

        const freshIn = formatNumber(Math.max(0, call.inputTokens || 0));
        const totalOut = Math.max(0, call.outputTokens || 0);
        const thinkTok = Math.max(0, call.thinkingTokens || 0);
        const thinkPct = totalOut > 0 && thinkTok > 0 ? Math.min(100, Math.round((thinkTok / totalOut) * 100)) : 0;
        const thinkTip = richTipAttrs(
            `${rowKey}-think`,
            actBi(138),
            actBi(343, formatNumber(thinkTok), formatNumber(totalOut), thinkPct),
            actBi(139),
        );
        const outHtml = thinkPct > 0
            ? actTpl(41, formatNumber(totalOut), thinkTip, actBiHtml(140), thinkPct)
            : formatNumber(totalOut);

        const diag = callDiagMap.get(call);
        const cacheRate = call.cacheTelemetryAvailable === false
            ? null
            : computeStepCacheHitRate(call.inputTokens, call.cacheReadTokens, call.cacheCreationTokens);
        const startKind: TurnStartKind = diag?.startKind
            ?? classifyTurnStartKind(cacheRate !== null ? cacheRate * 100 : null, Math.max(0, (call.inputTokens || 0) + (call.cacheReadTokens || 0) + (call.cacheCreationTokens || 0)));
        const startPillHtml = renderTurnStartPill(startKind, true, `${rowKey}-start`);
        const coldSwitchPillHtml = attr?.isColdCacheSwitch
            ? renderCallRoleBadgeHtml('direct', true, attr.switchDirection, `${rowKey}-switch`)
            : '';
        const cacheHtml = cacheRate !== null
            ? `<span class="${cacheRate >= 0.5 ? 'rc-cache-hi' : ''}">${esc(formatRecentCallCachePct(cacheRate))}</span>${startPillHtml ? ` ${startPillHtml}` : ''}${coldSwitchPillHtml ? ` ${coldSwitchPillHtml}` : ''}`
            : `<span class="rc-muted">—</span>`;
        const deltaHtml = formatSignedTokenDeltaHtml(diag?.deltaTokens ?? null, !!diag?.isCompactionDrop, `${rowKey}-delta`);

        const pricingModel = selectPricingModel(call.model || call.modelDisplay, call.responseModel, customPricing);
        const pricingDetail = resolvePricingDetail(pricingModel, customPricing, { at: call.createdAt || '' });
        const costAttrs = pricingDetail.provenance === 'mapped_base' && pricingDetail.mappedBaseLabel
            ? ` ${richTipAttrs(
                `${rowKey}-cost-mapped`,
                actBi(141),
                actBi(344, pricingDetail.mappedBaseLabel),
                actBi(142),
            )} data-pricing-provenance="mapped_base" tabindex="0"`
            : '';
        const unpricedTip = richTipAttrs(
            `${rowKey}-unpriced`,
            actBi(143),
            actBi(144),
            actBi(145),
        );
        const callCostUsd = pricingDetail.pricing ? costFromTokens(call, pricingDetail.pricing) : null;
        const formattedCallCost = callCostUsd !== null
            ? (isDefaultUsd
                ? formatUsdCost(callCostUsd, { precision: 'call' })
                : formatCurrencyAmount(callCostUsd, currency, { mode: 'call' }))
            : null;
        const costHtml = formattedCallCost !== null
            ? actTpl(42, costAttrs, esc(formattedCallCost))
            : actTpl(43, unpricedTip, actBiHtml(146));

        const speedEval = evaluateModelCallSpeed({
            outputTokens: call.outputTokens,
            streamingSeconds: call.streamingSeconds,
            ttftSeconds: call.ttftSeconds,
            mode: speedMode,
        });
        const phases = speedEval.measuredPhases;
        const ttftSec = Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0 ? call.ttftSeconds : 0;
        const streamSec = Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0 ? call.streamingSeconds : 0;
        const totalSec = ttftSec + streamSec;
        const ttftHtml = ttftSec > 0 ? esc(formatLatency(ttftSec)) : `<span class="rc-muted">—</span>`;
        const inlinePhaseHtml = phases.ttftSharePct !== null && phases.streamingSharePct !== null
            ? actTpl(44, phases.phaseSource, phases.scope, phases.ttftSharePct.toFixed(1), phases.streamingSharePct.toFixed(1))
            : '';
        const totalHtml = totalSec > 0 ? `${esc(formatLatency(totalSec))}${inlinePhaseHtml}` : `<span class="rc-muted">—</span>`;

        const shortSampleTip = speedEval.isShortSample && speedEval.rawSpeed !== null
            ? richTipAttrs(
                `${rowKey}-short-sample`,
                actBi(147),
                actBi(345, formatSpeed(speedEval.rawSpeed)),
                actBi(346, formatNumber(Math.max(0, call.outputTokens || 0)), formatLatency(streamSec)),
            )
            : '';
        const speedHtml = speedEval.displaySpeed !== null
            ? esc(formatSpeed(speedEval.displaySpeed))
            : speedEval.isWaitingTtft
                ? actTpl(45, tHtml('speed.waiting'))
                : speedEval.isShortSample && speedEval.rawSpeed !== null
                    ? actTpl(46, shortSampleTip, tHtml('speed.shortSample'))
                    : `<span class="rc-muted">—</span>`;

        let statusCls = 'is-ok';
        let statusLabel = actBiHtml(148);
        let statusTipAttr = '';
        if (call.hasError) {
            statusCls = 'is-err';
            statusLabel = actBiHtml(149);
            const errInfo = explainHttpError(call.errorMessage || '');
            statusTipAttr = ` ${richTipAttrs(
                `${rowKey}-status-err`,
                errInfo.title,
                errInfo.meaning,
                call.errorMessage ? call.errorMessage : undefined,
            )} tabindex="0"`;
        } else if (call.retries > 0) {
            statusCls = 'is-retry';
            statusLabel = actBiHtml(347, call.retries);
            statusTipAttr = ` ${richTipAttrs(
                `${rowKey}-status-retry`,
                actBi(150),
                actBi(348, call.retries, call.retries === 1 ? 'retry' : 'retries'),
            )} tabindex="0"`;
        }

        rowsHtml.push(actTpl(47, esc(rowAnomalies.join(',')), rowAnomalies.length > 0 ? 'true' : 'false', rowIsToday ? 'today' : 'cross-day', rowVisible ? '' : ' hidden', timeTipAttr, timeCellHtml, modelTip, modelCellHtml, freshIn, deltaHtml, outHtml, cacheHtml, costHtml, ttftHtml, totalHtml, speedHtml, statusCls, statusTipAttr, statusLabel));
    }

    const filterPills: Array<{ id: GmAnomalyFilterSelection; labelHtml: string; count: number; warn?: boolean }> = [
        { id: 'all', labelHtml: tHtml('modelCalls.filterAll'), count: recent.length },
        { id: 'any', labelHtml: tHtml('modelCalls.filterAnomaly'), count: anomalySummary.matchedCount, warn: anomalySummary.matchedCount > 0 },
        { id: 'error_or_retry', labelHtml: actBiHtml(151), count: anomalySummary.countsByKind.error_or_retry, warn: anomalySummary.countsByKind.error_or_retry > 0 },
        { id: 'slow_ttft', labelHtml: actBiHtml(152), count: anomalySummary.countsByKind.slow_ttft, warn: anomalySummary.countsByKind.slow_ttft > 0 },
        { id: 'cache_miss', labelHtml: tHtml('cache.measuredMiss'), count: anomalySummary.countsByKind.cache_miss, warn: anomalySummary.countsByKind.cache_miss > 0 },
        { id: 'high_cost', labelHtml: actBiHtml(153), count: anomalySummary.countsByKind.high_cost, warn: anomalySummary.countsByKind.high_cost > 0 },
        { id: 'high_context', labelHtml: actBiHtml(154), count: anomalySummary.countsByKind.high_context, warn: anomalySummary.countsByKind.high_context > 0 },
        { id: 'non_200_or_truncated', labelHtml: actBiHtml(155), count: anomalySummary.countsByKind.non_200_or_truncated, warn: anomalySummary.countsByKind.non_200_or_truncated > 0 },
    ];
    const anomalyBarHtml = `<div class="gm-anomaly-bar" data-gm-anomaly-bar="true" data-active-anomaly-filter="${esc(activeAnomalyFilter)}" role="group" aria-label="${esc(actBi(156))}">
        ${filterPills.map(p => actTpl(48, activeAnomalyFilter === p.id ? ' is-active' : '', p.warn ? ' is-warn' : '', esc(p.id), activeAnomalyFilter === p.id ? 'true' : 'false', p.labelHtml, p.count)).join('')}
    </div>`;

    const listIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`;
    const countLabel = allCalls.length > recent.length
        ? `${recent.length} / ${allCalls.length}`
        : `${recent.length}`;

    const thDeltaTip = richTipAttrs(
        'gm-rc-th-delta',
        actBi(157),
        actBi(158),
        actBi(159),
    );
    const thCacheTip = richTipAttrs(
        'gm-rc-th-cache',
        actBi(160),
        actBi(161),
        actBi(162),
    );
    const thCostTip = richTipAttrs(
        'gm-rc-th-cost',
        actBi(163),
        actBi(164),
    );
    const thTtftTip = richTipAttrs(
        'gm-rc-th-ttft',
        actBi(165),
        actBi(166),
    );
    const thTotalTip = richTipAttrs(
        'gm-rc-th-total',
        actBi(167),
        actBi(168),
    );
    const thSpeedTip = richTipAttrs(
        'gm-rc-th-speed',
        speedMode === 'e2e' ? t('speed.e2eModelCall') : t('speed.decode'),
        t('speed.e2eScopeHint'),
    );

    const scopeBarHtml = actTpl(49, esc(actBi(169)), activeScope === 'today' ? ' is-active' : '', actBiHtml(170), shownTodayCalls, activeScope === 'all' ? ' is-active' : '', actBiHtml(171), recent.length);
    const emptyTodayBannerHtml = shownTodayCalls === 0 && recent.length > 0
        ? `<div class="rc-empty-today-banner" data-rc-empty-today="true"><span>${actBiHtml(349, allCalls.length, allCalls.length === 1 ? 'call' : 'calls')}</span> <label for="rcScopeAllRadio" class="rc-empty-today-action" data-action="toggleRecentCallsScope" data-rc-scope-value="all">${actBiHtml(172)}</label></div>`
        : '';

    return actTpl(50, activeScope, shownTodayCalls, recent.length, listIcon, actBiHtml(173), countLabel, activeScope === 'today' ? ' checked' : '', activeScope === 'all' ? ' checked' : '', scopeBarHtml, anomalyBarHtml, esc(actBi(174)), actBiHtml(175), actBiHtml(176), actBiHtml(177), thDeltaTip, actBiHtml(178), actBiHtml(179), thCacheTip, actBiHtml(180), thCostTip, actBiHtml(181), thTtftTip, tHtml('speed.ttft'), thTotalTip, actBiHtml(182), thSpeedTip, actBiHtml(183), actBiHtml(184), rowsHtml.join(''), emptyTodayBannerHtml);
}

/**
 * Fallback Turn Diagnostics card when raw generatorMetadata turns are available
 * even before GMTracker conversations[].calls are populated.
 */
function buildTurnDiagnosticsFallbackCard(td: TurnDiagnosticsSummary): string {
    const recentTurns = [...td.turns].reverse().slice(0, MAX_RECENT_CALLS_ROWS);
    if (recentTurns.length === 0) { return ''; }
    const lastPct = td.lastTurnCacheHitPct !== null ? `${td.lastTurnCacheHitPct.toFixed(1)}%` : '—';
    const sessPct = td.sessionCacheHitPct !== null ? `${td.sessionCacheHitPct.toFixed(1)}%` : '—';
    const startBadge = renderTurnStartPill(td.lastTurnStartKind, false, 'td-summary');
    const rows = recentTurns.map((turn, ti) => {
        const dtParts = turn.timestamp ? formatDateTimeParts(turn.timestamp) : null;
        const timeHtml = dtParts
            ? actTpl(39, esc(turn.timestamp!), esc(dtParts.date), esc(dtParts.time))
            : esc(turn.timestamp ? turn.timestamp : `#${turn.turnIndex}`);
        const displayTurnModel = turn.model ? (normalizeModelDisplayName(turn.model) || turn.model) : '—';
        const cacheStr = turn.cacheHitPct !== null ? `${turn.cacheHitPct.toFixed(1)}%` : '—';
        const pill = renderTurnStartPill(turn.startKind, true, `td-row-${ti}`);
        const ttftStr = turn.ttftMs !== null ? esc(formatLatency(turn.ttftMs / 1000)) : `<span class="rc-muted">—</span>`;
        const speedStr = turn.tokPerSec !== null ? esc(formatSpeed(turn.tokPerSec)) : `<span class="rc-muted">—</span>`;
        return `<tr>
            <td class="rc-muted rc-time-cell">${timeHtml}</td>
            <td class="rc-model-cell">${esc(displayTurnModel)}</td>
            <td class="rc-num">${formatNumber(turn.inputTokens)}</td>
            <td class="rc-num">${formatSignedTokenDeltaHtml(turn.deltaTokens, turn.isCompactionDrop, `td-delta-${ti}`)}</td>
            <td class="rc-num">${formatNumber(turn.outputTokens)}</td>
            <td class="rc-num"><span>${esc(cacheStr)}</span>${pill ? ` ${pill}` : ''}</td>
            <td class="rc-num">${ttftStr}</td>
            <td class="rc-num">${speedStr}</td>
        </tr>`;
    }).join('');
    return actTpl(51, actBiHtml(185), startBadge, actBiHtml(186), esc(lastPct), actBiHtml(187), esc(sessPct), esc(actBi(188)), actBiHtml(189), actBiHtml(190), actBiHtml(177), richTipAttrs(
                            'gm-td-th-delta',
                            actBi(157),
                            actBi(191),
                        ), actBiHtml(178), actBiHtml(179), actBiHtml(180), actBiHtml(192), actBiHtml(183), rows);
}

function buildModelCards(
    s: ActivitySummary | null,
    gm: GMSummary | null,
    activeEmail = '',
    custom: Record<string, ModelPricing> = {},
    telemetry?: SessionTelemetrySummary,
    privacyMasked = false,
): string {
    const actEntries = s ? Object.entries(s.modelStats).sort((a, b) => b[1].totalSteps - a[1].totalSteps) : [];
    const gmBreakEarly: Record<string, GMModelStats> | null = gm?.modelBreakdown ?? null;
    if (!gmBreakEarly || Object.keys(gmBreakEarly).length === 0) { return ''; }
    // Collect model names that exist only in GM data (not in Activity)
    const actNames = new Set(actEntries.map(([n]) => n));
    const gmOnlyEntries: [string, GMModelStats][] = [];
    if (gm) {
        for (const [name, ms] of Object.entries(gm.modelBreakdown)) {
            if (!actNames.has(name) && ms.callCount > 0) {
                gmOnlyEntries.push([name, ms]);
            }
        }
        gmOnlyEntries.sort((a, b) => b[1].stepsCovered - a[1].stepsCovered);
    }
    // Filter: only show models that have GM data — Step API step counts are outdated/unreliable
    const entries = gmBreakEarly
        ? actEntries.filter(([name]) => {
            const gmStats = gmBreakEarly[name];
            return gmStats && gmStats.callCount > 0;
        })
        : actEntries;
    const ICONS = {
        tool: ICON.bolt,
        speed: ICON.chart,
        save: ICON.database,
        bar: ICON.chart,
        clock: ICON.clock,
        sum: ICON.chart,
        coin: ICON.star,
    };
    if (entries.length === 0 && gmOnlyEntries.length === 0) { return ''; }

    const modelCostRow = (name: string, stats: GMModelStats): string => {
        const modelCalls = gm
            ? gm.conversations.flatMap(conv => conv.calls.filter(c => (c.modelDisplay || c.model) === name))
            : [];
        let cost = 0;
        if (modelCalls.length > 0) {
            let pricedAny = false;
            for (const c of modelCalls) {
                const callModel = selectPricingModel(c.model || c.modelDisplay || name, c.responseModel || stats.responseModel, custom);
                const callPrice = findPricingForDate(callModel, custom, c.createdAt || '');
                if (!callPrice) { return ''; }
                cost += costFromTokens(c, callPrice);
                pricedAny = true;
            }
            if (!pricedAny || cost <= 0) { return ''; }
        } else {
            const model = selectPricingModel(name, stats.responseModel, custom);
            const price = findPricingForDate(model, custom, '');
            if (!price) { return ''; }
            cost = costFromTokens({
                inputTokens: stats.totalInputTokens,
                outputTokens: stats.totalOutputTokens,
                thinkingTokens: stats.totalThinkingTokens,
                cacheReadTokens: stats.totalCacheRead,
            }, price);
            if (cost <= 0) { return ''; }
        }
        const formatted = formatUsdCost(cost, { precision: cost < 0.01 ? 'standard' : 'call' });
        if (!formatted || formatted === '—') { return ''; }
        return actTpl(52, ICONS.coin, actBiHtml(181), esc(formatted));
    };
    const fmt = (n: number) => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);

    // ── Build per-account call counts + error counts for each model + cross-account totals ──
    const accountCallsByModel = new Map<string, Map<string, number>>();
    const accountErrorsByModel = new Map<string, Map<string, number>>();
    let hasAnyAccountErrors = false;
    if (gm) {
        const todayKey = toLocalDateKey();
        const dayStartMs = dateKeyToStartOfDayMs(todayKey);

        for (const conv of gm.conversations) {
            for (const call of conv.calls) {
                if (dayStartMs > 0 && call.createdAt) {
                    const callMs = Date.parse(call.createdAt);
                    if (!isNaN(callMs) && callMs < dayStartMs) {
                        continue;
                    }
                }

                const email = call.accountEmail || '';
                if (!email) { continue; }
                const modelName = normalizeModelDisplayName(call.modelDisplay || call.model) || call.modelDisplay || call.model;
                if (!modelName) { continue; }

                let byAccount = accountCallsByModel.get(modelName);
                if (!byAccount) {
                    byAccount = new Map<string, number>();
                    accountCallsByModel.set(modelName, byAccount);
                }
                byAccount.set(email, (byAccount.get(email) || 0) + 1);

                const callErrors = call.retryErrors.length
                    + ((call.hasError && call.errorMessage && call.retryErrors.length === 0) ? 1 : 0);
                if (callErrors > 0) {
                    hasAnyAccountErrors = true;
                    let errByAccount = accountErrorsByModel.get(modelName);
                    if (!errByAccount) {
                        errByAccount = new Map<string, number>();
                        accountErrorsByModel.set(modelName, errByAccount);
                    }
                    errByAccount.set(email, (errByAccount.get(email) || 0) + callErrors);
                }
            }
        }
    }
    const userSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    const buildAccountSection = (modelName: string, cardKey: string): string => {
        const byAccount = accountCallsByModel.get(modelName);
        if (!byAccount || byAccount.size < 1) { return ''; }
        const errByAccount = accountErrorsByModel.get(modelName);
        const sorted = [...byAccount.entries()].sort((a, b) => {
            if (activeEmail) {
                if (a[0] === activeEmail) { return -1; }
                if (b[0] === activeEmail) { return 1; }
            }
            return b[1] - a[1];
        });
        const rows = sorted
            .map(([email, count], ai) => {
                const prefix = privacyMasked ? `Account #${ai + 1}` : email.split('@')[0];
                const isActive = activeEmail && email === activeEmail;
                const cls = isActive ? ' gm-account-active' : '';
                const errCount = errByAccount?.get(email) || 0;
                const errTip = errCount > 0
                    ? richTipAttrs(
                        `gm-mcard-acct-err-${cardKey}-${ai}`,
                        actBi(193),
                        actBi(350, errCount, errCount === 1 ? 'error or retry' : 'errors / retries', prefix, modelName),
                        actBi(194),
                    )
                    : '';
                const errHtml = errCount > 0
                    ? actTpl(53, errTip, errCount)
                    : '';
                return actTpl(54, cls, userSvg, esc(prefix), count, errHtml);
            })
            .join('');
        return `<div class="act-card-divider"></div><div class="gm-account-section">${rows}</div>`;
    };

    const renderModelGmRows = (name: string, gmStats: GMModelStats, cardKey: string): string => {
        const normalizedKey = (normalizeModelDisplayName(name) || name).trim();
        const modelTel: TelemetryAggregate = telemetry?.byModel[normalizedKey]
            ?? telemetry?.byModel[name]
            ?? computeTelemetryAggregateFromModelStats({ [normalizedKey || name]: gmStats }, custom);
        const creditCalls = gmStats.creditCallCount || 0;
        const speedSub = modelTel.hasThinking && modelTel.weightedVisibleTokPerSec !== null && modelTel.weightedGenTokPerSec !== null
            ? `<span class="act-card-sub" ${richTipAttrs(
                `gm-mcard-resp-${cardKey}`,
                actBi(195),
                actBi(196),
            )}><span>${actBiHtml(197)} ${esc(formatSpeed(modelTel.weightedVisibleTokPerSec))}</span></span>`
            : '';
        const speedValHtml = speedSub
            ? actTpl(55, esc(formatSpeed(modelTel.weightedGenTokPerSec)), speedSub)
            : actTpl(56, esc(formatSpeed(modelTel.weightedGenTokPerSec)));

        const ttftSub = modelTel.cachedAvgTtftSeconds !== null && modelTel.uncachedAvgTtftSeconds !== null
            ? actTpl(57, actBiHtml(198), esc(formatLatency(modelTel.cachedAvgTtftSeconds)))
            : '';
        const ttftValHtml = ttftSub
            ? actTpl(58, esc(formatLatency(modelTel.avgTtftSeconds)), ttftSub)
            : actTpl(59, esc(formatLatency(modelTel.avgTtftSeconds)));

        const avgStream = modelTel.avgStreamingSeconds ?? (('avgStreaming' in gmStats && gmStats.avgStreaming > 0) ? gmStats.avgStreaming : null);
        const cacheCreation = gmStats.totalCacheCreation || modelTel.totalCacheCreationTokens || 0;
        const showCacheHitRow = modelTel.tokenCacheHitRate !== null
            && (modelTel.totalCacheReadTokens > 0 || cacheCreation > 0 || modelTel.cachedCallCount > 0 || gmStats.cacheHitRate > 0);
        const cacheHitCallsTotal = modelTel.totalCalls > 0 ? modelTel.totalCalls : gmStats.callCount;

        return `
        <div class="act-card-row"><span>${ICONS.tool} <span>${actBiHtml(34)}</span></span><span class="val val-calls">${gmStats.callCount}</span></div>
        <div class="act-card-row"><span>${ICONS.speed} <span>${actBiHtml(13)}</span></span>${speedValHtml}</div>
        <div class="act-card-row"><span>${ICONS.clock} <span>${actBiHtml(14)}</span></span>${ttftValHtml}</div>
        ${avgStream !== null ? actTpl(60, ICONS.sum, actBiHtml(97), esc(formatLatency(avgStream))) : ''}
        <div class="act-card-row"><span>${ICONS.coin} <span>${actBiHtml(35)}</span></span><span class="val val-in">${fmt(gmStats.totalInputTokens)}</span></div>
        <div class="act-card-row"><span>${ICONS.coin} <span>${actBiHtml(36)}</span></span><span class="val val-out">${fmt(gmStats.totalOutputTokens)}</span></div>
        ${'totalThinkingTokens' in gmStats && gmStats.totalThinkingTokens > 0 ? actTpl(61, ICONS.coin, actBiHtml(140), fmt(gmStats.totalThinkingTokens)) : ''}
        ${gmStats.totalCacheRead > 0 ? actTpl(62, ICONS.save, actBiHtml(37), fmt(gmStats.totalCacheRead)) : ''}
        ${cacheCreation > 0 ? actTpl(63, ICONS.save, actBiHtml(114), fmt(cacheCreation)) : ''}
        ${gmStats.totalCredits > 0 ? actTpl(64, ICONS.coin, actBiHtml(38), gmStats.totalCredits.toFixed(1), actBiHtml(351, creditCalls)) : ''}
        ${modelCostRow(name, gmStats)}
        ${showCacheHitRow ? actTpl(65, ICONS.bar, actBiHtml(199), esc(formatCachePercent(modelTel.tokenCacheHitRate)), modelTel.cachedCallCount, cacheHitCallsTotal) : ''}
        `;
    };

    // Error toggle button (only shown when any account has errors)
    const errToggleSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    const errToggleTip = richTipAttrs(
        'gm-model-stats-err-toggle',
        actBi(200),
        actBi(201),
        actBi(202),
    );
    const errToggleBtn = hasAnyAccountErrors
        ? actTpl(66, errToggleTip, errToggleSvg, actBiHtml(20))
        : '';
    let html = `<h2 class="act-section-title"><svg class="act-icon act-icon-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg><span>${actBiHtml(203)}</span>${errToggleBtn}</h2>`;

    html += `<div class="act-cards-grid">`;
    const gmBreak = gmBreakEarly;
    for (let ei = 0; ei < entries.length; ei++) {
        const [name, ms] = entries[ei];
        const cardKey = `${toSafeTipKey(name)}-${ei}`;
        const displayName = normalizeModelDisplayName(name);
        const isCheckpointOnly = ms.reasoning === 0 && ms.toolCalls === 0 && ms.checkpoints > 0 && ms.estSteps === 0;

        let gmSection = '';
        if (gmBreak) {
            const gmStats = gmBreak[name];
            if (gmStats && gmStats.callCount > 0) {
                gmSection = renderModelGmRows(name, gmStats, cardKey);
            }
        }

        const cpOnlyBadge = isCheckpointOnly
            ? ` <span class="act-badge" ${richTipAttrs(
                `gm-mcard-cp-only-${cardKey}`,
                actBi(204),
                actBi(205),
                actBi(352, ms.checkpoints, ms.checkpoints === 1 ? 'snapshot' : 'snapshots'),
            )} aria-label="${esc(actBi(206))}" tabindex="0">${ICONS.save}</span>`
            : '';

        html += `
        <div class="act-model-card${isCheckpointOnly ? ' act-checkpoint-model' : ''}">
            <div class="act-card-header"><span ${richTipAttrs(
                `gm-mcard-hdr-${cardKey}`,
                displayName,
                actBi(207),
            )}>${esc(displayName)}</span>${cpOnlyBadge}</div>
            <div class="act-card-body">
                ${gmSection}
                ${buildAccountSection(name, cardKey)}
            </div>
        </div>`;
    }
    // GM-only models: models in GM data but not in Activity modelStats (unified Calls-first layout, #66 bug #5)
    for (let gi = 0; gi < gmOnlyEntries.length; gi++) {
        const [name, gms] = gmOnlyEntries[gi];
        const cardKey = `gm-${toSafeTipKey(name)}-${gi}`;
        const displayName = normalizeModelDisplayName(name);
        html += `
        <div class="act-model-card">
            <div class="act-card-header"><span ${richTipAttrs(
                `gm-mcard-hdr-${cardKey}`,
                displayName,
                actBi(207),
            )}>${esc(displayName)}</span></div>
            <div class="act-card-body">
                ${renderModelGmRows(name, gms, cardKey)}
                ${buildAccountSection(name, cardKey)}
            </div>
        </div>`;
    }
    html += `</div>`;

    return html;
}

function buildTimeline(s: ActivitySummary, currentUsage?: ContextUsage | null, gm?: GMSummary | null, custom: Record<string, ModelPricing> = {}): string {
    const currentCascadeId = currentUsage?.cascadeId;
    const scopedEvents = currentCascadeId
        ? s.recentSteps.filter(event => event.cascadeId === currentCascadeId)
        : s.recentSteps;
    const orderedEvents = [...scopedEvents];
    if (orderedEvents.length === 0) {
        if (!currentCascadeId) { return ''; }
        return actTpl(67, ICON.clock, actBiHtml(208), actBiHtml(209));
    }

    const fmtTok = (n: number) => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);

    const getTimelineIcon = (e: any) => {
        if (e.icon === '❌') return ICON.shield;
        if (e.icon === '💾') return ICON.database;
        if (e.icon === '📊') return ICON.chart;
        if (e.category === 'reasoning') return ICON.bolt;
        if (e.category === 'user') return ICON.chat;
        if (e.category === 'tool') {
            if (e.icon === '🌐') return ICON.externalLink;
            if (e.icon === '🔍' || e.icon === '🔎') return ICON.search;
            if (e.icon === '📂') return ICON.folder;
            if (e.icon === '📄' || e.icon === '✏️') return ICON.file;
            return ICON.bolt;
        }
        if (e.category === 'system') return ICON.windows;
        return ICON.clock;
    };

    // Resolve current conversation title from GM data
    let sessionTitle = '';
    if (currentCascadeId && gm) {
        const conv = gm.conversations.find(c => c.cascadeId === currentCascadeId);
        if (conv && conv.title) { sessionTitle = conv.title; }
    }
    const titleText = sessionTitle || (currentCascadeId ? currentCascadeId.substring(0, 8) : '');

    const scopeBadge = currentCascadeId && titleText
        ? ` <span class="act-badge" ${richTipAttrs(
            'gm-tl-scope-badge',
            titleText,
            actBi(210),
            `ID ${currentCascadeId.substring(0, 8)}`,
        )} tabindex="0">${esc(titleText)}</span>`
        : '';

    // Focusable, click-pinnable & scrollable Timeline Legend via #acmRichTipPopover + <template>
    const legendTitle = actBi(211);
    const helpPopup = `<div class="act-tl-help-wrap">
        <button type="button" class="act-tl-help-btn rich-tip-trigger" ${richTipAttrs(
            'gm-timeline-legend',
            legendTitle,
            '',
            actBi(212),
            'gmTimelineLegendTpl',
        )} aria-label="${esc(legendTitle)}">?</button>
        <template id="gmTimelineLegendTpl">${[
            actTpl(68, actBiHtml(213)),
            ...([
                ['<span class="act-tl-time">2026-12-04 08:20:00</span>', 'Timestamp', '步骤时间'],
                ['<span class="act-tl-step-idx">#115</span>', 'Step index', '步骤索引'],
            ] as const).map(([s, e, z]) => actTpl(69, s, tBiHtml(e, z))),
            '<div class="act-tl-help-divider"></div>',
            actTpl(68, actBiHtml(214)),
            ...([
                [actTpl(70, actBiHtml(215)), actBiHtml(216)],
                [actTpl(71, actBiHtml(217)), actBiHtml(218)],
                [actTpl(72, actBiHtml(219)), actBiHtml(220)],
                [actTpl(73, actBiHtml(221)), esc(estimatedContextDescription())],
                [actTpl(74, actBiHtml(222)), actBiHtml(223)],
            ] as const).map(([s, d]) => actTpl(69, s, d)),
            '<div class="act-tl-help-divider"></div>',
            actTpl(68, actBiHtml(224)),
            ...([
                ['<span class="act-tl-gm-tag act-tl-gm-speed">64.2 tok/s</span>', 'Generation speed', '生成速度'],
                [actTpl(75, actBiHtml(225)), 'Time to first token', '首字延迟'],
                [actTpl(76, actBiHtml(226)), 'Streaming decode time', '流式生成耗时'],
                [actTpl(77, actBiHtml(37)), 'Prompt cache hit rate', '提示词缓存命中率'],
                ['<span class="act-tl-dur">538ms</span>', 'Duration', '耗时'],
            ] as const).map(([s, e, z]) => actTpl(69, s, tBiHtml(e, z))),
        ].join('')}</template>
    </div>`;

    // Build inline checkpoint viewer (from GM data for current conversation)
    let checkpointHtml = '';
    if (gm && gm.totalCalls > 0) {
        checkpointHtml = buildContextIntelViewer(gm);
    }

    let html = actTpl(78, actBiHtml(208), scopeBadge, helpPopup, checkpointHtml);

    let tlRowSeq = 0;
    const renderEventRow = (e: any, extraClass = '') => {
        const rowSeq = tlRowSeq++;
        const time = formatFullDateTime(e.timestamp);
        const dur = e.durationMs > 0 ? actTpl(79, e.durationMs < 1000 ? e.durationMs + 'ms' : (e.durationMs / 1000).toFixed(1) + 's') : '';
        let detail = '';
        const detailText = e.detail ? e.detail.replace(/\s*→\s*.+$/, '').trim() : '';
        if (e.userInput) { detail = actTpl(80, esc(e.userInput.replace(/\s*\n\s*/g, ' '))); }
        else if (e.toolName && detailText) {
            detail = actTpl(81, esc(e.toolName), esc(detailText));
        }
        else if (e.toolName) {
            detail = actTpl(82, esc(e.toolName));
        }
        else if (e.aiResponse) {
            detail = actTpl(83, esc(e.aiResponse));
        }
        else if (detailText) { detail = actTpl(84, esc(detailText)); }

        const stepIdx = e.stepIndex !== undefined ? actTpl(85, e.stepIndex) : '';
        const svgIcon = getTimelineIcon(e);

        // GM precision data tags — only show on reasoning steps (tools share the same GM call)
        let gmTags = '';
        if (e.category === 'reasoning' && e.gmInputTokens !== undefined) {
            const costSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;
            const tokenParts: string[] = [];
            if (e.gmModel) {
                const pricing = findPricingWithCustom(e.gmModel, custom);
                if (pricing) {
                    const respOut = Math.max(0, (e.gmOutputTokens || 0) - (e.gmThinkingTokens || 0));
                    const callCost = (
                        (e.gmInputTokens || 0) * pricing.input +
                        respOut * pricing.output +
                        (e.gmCacheReadTokens || 0) * pricing.cacheRead +
                        (e.gmThinkingTokens || 0) * pricing.thinking
                    ) / 1_000_000;
                    if (callCost > 0) {
                        const costStr = callCost < 0.001 ? callCost.toFixed(4) : callCost < 0.01 ? callCost.toFixed(3) : callCost.toFixed(2);
                        tokenParts.push(actTpl(86, costSvg, costStr));
                    }
                }
            }
            if (e.gmCacheReadTokens && e.gmCacheReadTokens > 0) {
                tokenParts.push(actTpl(87, fmtTok(e.gmCacheReadTokens), actBiHtml(215)));
                const stepCacheRate = computeStepCacheHitRate(e.gmInputTokens, e.gmCacheReadTokens, e.gmCacheCreationTokens);
                if (stepCacheRate !== null) {
                    tokenParts.push(actTpl(88, actBiHtml(37), esc(formatCachePercent(stepCacheRate))));
                }
            }
            tokenParts.push(actTpl(89, fmtTok(e.gmInputTokens), actBiHtml(217)));
            if (e.gmOutputTokens) { tokenParts.push(actTpl(90, fmtTok(e.gmOutputTokens), actBiHtml(219))); }
            if (e.gmContextTokensUsed) {
                const ctxTip = richTipAttrs(
                    `gm-tl-ctx-${rowSeq}`,
                    actBi(227),
                    estimatedContextDescription(),
                );
                tokenParts.push(actTpl(91, ctxTip, actBi(228), fmtTok(e.gmContextTokensUsed)));
            }

            const statusParts: string[] = [];
            if (e.gmRetries && e.gmRetries > 0) {
                statusParts.push(actTpl(92, actBiHtml(353, e.gmRetries, e.gmRetries === 1 ? 'error' : 'errors')));
            }
            if (e.gmCredits && e.gmCredits > 0) {
                statusParts.push(actTpl(93, e.gmCredits, tBiHtml(e.gmCredits === 1 ? 'credit' : 'credits', '积分')));
            }
            if (e.detail) {
                const toolMatch = e.detail.match(/\u2192\s*(\d+)\s*/);
                if (toolMatch) {
                    const count = parseInt(toolMatch[1], 10);
                    if (count > 0) {
                        statusParts.push(actTpl(94, ACT_SVG_WRENCH, count, tBiHtml(count === 1 ? 'tool' : 'tools', '工具')));
                    }
                }
            }
            const stepSpeed = computeStepSpeed(e.gmOutputTokens, e.gmStreamingDuration);
            if (stepSpeed !== null) {
                statusParts.push(actTpl(95, esc(formatSpeed(stepSpeed))));
            }
            if (e.gmTTFT && e.gmTTFT > 0) {
                statusParts.push(actTpl(96, actBiHtml(225), esc(formatLatency(e.gmTTFT))));
            }
            if (e.gmStreamingDuration && e.gmStreamingDuration > 0) {
                statusParts.push(actTpl(97, actBiHtml(226), esc(formatLatency(e.gmStreamingDuration))));
            }
            if (e.durationMs > 0) {
                statusParts.push(actTpl(79, e.durationMs < 1000 ? e.durationMs + 'ms' : (e.durationMs / 1000).toFixed(1) + 's'));
            }

            const statusHtml = statusParts.length > 0
                ? actTpl(98, statusParts.join(''))
                : '';
            gmTags = actTpl(99, statusHtml, tokenParts.join(''));
        }

        const modelSpan = e.model
            ? `<span class="act-tl-model" ${richTipAttrs(
                `gm-tl-model-${rowSeq}`,
                e.model,
                actBi(229),
            )}>${esc(e.model)}</span>`
            : '';

        return `
        <div class="act-tl-item act-tl-${e.category}${extraClass ? ` ${extraClass}` : ''}">
            <span class="act-tl-time">${time}</span>
            ${stepIdx}
            <span class="act-tl-icon">${svgIcon}</span>
            <span class="act-tl-content">
                ${modelSpan}
                ${detail}
            </span>
            <span class="act-tl-meta${gmTags ? ' act-tl-meta-gm' : ''}">
                ${gmTags}
                ${!gmTags ? dur : ''}
            </span>
        </div>`;
    };

    const segments: Array<{ user?: any; actions: any[] }> = [];
    let currentSegment: { user?: any; actions: any[] } | null = null;
    for (const event of orderedEvents) {
        if (event.category === 'user') {
            currentSegment = { user: event, actions: [] };
            segments.push(currentSegment);
            continue;
        }
        if (!currentSegment) {
            currentSegment = { actions: [] };
            segments.push(currentSegment);
        }
        currentSegment.actions.push(event);
    }

    const buildSegmentStats = (actions: any[]) => {
        let totalIn = 0, totalOut = 0, totalThinking = 0, totalCache = 0, totalCacheCreation = 0, totalCredits = 0, totalCost = 0;
        let toolCount = 0, reasoningCount = 0;
        let model = '';
        const models = new Set<string>();
        let gmToolTotal = 0;
        let retryTotal = 0;
        let lastContextTokens = 0;
        let timedOutputSum = 0;
        let timedStreamSum = 0;
        let ttftSum = 0;
        let ttftCount = 0;
        for (const a of actions) {
            if (a.category === 'tool') { toolCount++; }
            if (a.category === 'reasoning') {
                reasoningCount++;
                if (a.gmInputTokens) { totalIn += a.gmInputTokens; }
                if (a.gmOutputTokens) { totalOut += a.gmOutputTokens; }
                if (a.gmThinkingTokens) { totalThinking += a.gmThinkingTokens; }
                if (a.gmCacheReadTokens) { totalCache += a.gmCacheReadTokens; }
                if (a.gmCacheCreationTokens && a.gmCacheCreationTokens > 0) { totalCacheCreation += a.gmCacheCreationTokens; }
                if (a.gmCredits) { totalCredits += a.gmCredits; }
                if (typeof a.gmTTFT === 'number' && Number.isFinite(a.gmTTFT) && a.gmTTFT > 0) {
                    ttftSum += a.gmTTFT;
                    ttftCount++;
                }
                if (computeStepSpeed(a.gmOutputTokens, a.gmStreamingDuration) !== null) {
                    timedOutputSum += a.gmOutputTokens;
                    timedStreamSum += a.gmStreamingDuration;
                }
                if (a.gmModel) {
                    const pricing = findPricingWithCustom(a.gmModel, custom);
                    if (pricing) {
                        const respOut = Math.max(0, (a.gmOutputTokens || 0) - (a.gmThinkingTokens || 0));
                        totalCost += (
                            (a.gmInputTokens || 0) * pricing.input +
                            respOut * pricing.output +
                            (a.gmCacheReadTokens || 0) * pricing.cacheRead +
                            (a.gmThinkingTokens || 0) * pricing.thinking
                        ) / 1_000_000;
                    }
                }
                if (a.gmRetries && a.gmRetries > 0) {
                    retryTotal += a.gmRetries;
                }
                if (a.gmContextTokensUsed && a.gmContextTokensUsed > 0) {
                    lastContextTokens = a.gmContextTokensUsed;
                }
            }
            if (a.detail) {
                const m = a.detail.match(/\u2192\s*(\d+)\s*/);
                if (m) {
                    gmToolTotal += parseInt(m[1], 10);
                }
            }
            if (a.model) { models.add(a.model); }
            if (a.gmModel) { models.add(a.gmModel); }
        }
        if (models.size === 1) { model = [...models][0]; }
        else if (models.size > 1) { model = [...models].filter(m => !m.startsWith('MODEL_PLACEHOLDER')).pop() || [...models][0]; }
        const toolNames = gmToolTotal;
        const turnSpeed = timedStreamSum > 0 ? timedOutputSum / timedStreamSum : null;
        const turnAvgTtft = ttftCount > 0 ? ttftSum / ttftCount : null;
        const turnCacheHitRate = totalCache > 0
            ? computeStepCacheHitRate(totalIn, totalCache, totalCacheCreation)
            : null;
        return {
            totalIn, totalOut, totalThinking, totalCache, totalCacheCreation, totalCredits, totalCost,
            toolCount, reasoningCount, model, toolNames, retryTotal, lastContextTokens,
            turnSpeed, turnAvgTtft, turnCacheHitRate,
        };
    };

    const reversedSegments = [...segments].reverse();
    for (let si = 0; si < reversedSegments.length; si++) {
        const segment = reversedSegments[si];
        const isLatest = si === 0;
        const stats = buildSegmentStats(segment.actions);

        const chips: string[] = [];
        if (stats.retryTotal > 0) {
            chips.push(actTpl(100, actBiHtml(353, stats.retryTotal, stats.retryTotal === 1 ? 'error' : 'errors')));
        }
        if (stats.totalCredits > 0) {
            chips.push(actTpl(101, stats.totalCredits.toFixed(1), actBiHtml(222)));
        }
        if (stats.toolNames > 0) {
            chips.push(actTpl(102, ACT_SVG_WRENCH, stats.toolNames, tBiHtml(stats.toolNames === 1 ? 'tool' : 'tools', '工具')));
        } else if (stats.toolCount > 0) {
            chips.push(actTpl(103, ACT_SVG_WRENCH, stats.toolCount));
        }
        if (stats.reasoningCount > 0) { chips.push(actTpl(104, stats.reasoningCount, tBiHtml(stats.reasoningCount === 1 ? 'call' : 'calls', '调用'))); }
        if (stats.turnSpeed !== null) {
            chips.push(actTpl(105, esc(formatSpeed(stats.turnSpeed))));
        }
        if (stats.turnAvgTtft !== null) {
            chips.push(actTpl(106, actBiHtml(225), esc(formatLatency(stats.turnAvgTtft))));
        }
        if (stats.totalCost > 0) {
            const costStr = stats.totalCost < 0.01 ? stats.totalCost.toFixed(3) : stats.totalCost.toFixed(2);
            chips.push(actTpl(107, costStr));
        }
        if (stats.turnCacheHitRate !== null) {
            chips.push(actTpl(108, actBiHtml(37), esc(formatCachePercent(stats.turnCacheHitRate))));
        }
        if (stats.totalCache > 0) {
            chips.push(actTpl(109, fmtTok(stats.totalCache), actBiHtml(215)));
        }
        if (stats.totalIn > 0 || stats.totalOut > 0) {
            chips.push(actTpl(110, fmtTok(stats.totalIn), actBiHtml(217), fmtTok(stats.totalOut), actBiHtml(219)));
        }
        if (stats.lastContextTokens > 0) {
            const segCtxTip = richTipAttrs(
                `gm-seg-ctx-${si}`,
                actBi(227),
                estimatedContextDescription(),
            );
            chips.push(actTpl(111, segCtxTip, actBi(228), fmtTok(stats.lastContextTokens)));
        }
        const chipsHtml = chips.length > 0 ? actTpl(112, chips.join('')) : '';

        const turnNumber = segments.length - si;
        const turnLabel = segment.user
            ? actBiHtml(354, turnNumber)
            : actBiHtml(230);
        const noAnchorTipAttr = !segment.user
            ? ` ${richTipAttrs(
                `gm-tl-no-anchor-${si}`,
                actBi(231),
                actBi(232),
                actBi(233),
            )}`
            : '';

        html += actTpl(113, si, isLatest ? ' open' : '');
        html += `<summary class="act-tl-turn-header">`;
        if (segment.user) {
            html += `<span class="act-tl-turn-icon"><svg class="act-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>`;
        } else {
            html += `<span class="act-tl-turn-icon"><svg class="act-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2a7 7 0 0 1 7 7c0 2.5-1.3 4.7-3.2 6H8.2C6.3 13.7 5 11.5 5 9a7 7 0 0 1 7-7z"/><path d="M9 17h6M10 21h4"/></svg></span>`;
        }
        html += actTpl(114, noAnchorTipAttr, turnLabel);
        html += chipsHtml;
        html += `</summary>`;

        html += `<div class="act-tl-segment-body">`;
        for (const action of [...segment.actions].reverse()) {
            html += renderEventRow(action);
        }
        if (segment.user) {
            html += renderEventRow(segment.user, 'act-tl-segment-user');
        }
        html += `</div>`;
        html += `</details>`;
    }
    html += `</div>`;
    return html;
}

// ─── GM Precision Section Builders ──────────────────────────────────────────

function buildContextGrowth(s: GMSummary): string {
    const data = s.contextGrowth;
    if (!data || data.length < 2) { return ''; }
    const fmt = (n: number) => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
    const W = 380, H = 160, PAD = 8;
    const maxTok = Math.max(...data.map(d => d.tokens));
    if (maxTok <= 0) { return ''; }
    const xStep = (W - PAD * 2) / (data.length - 1);
    const yScale = (v: number) => H - PAD - ((v / maxTok) * (H - PAD * 2));
    const points = data.map((d, i) => `${PAD + i * xStep},${yScale(d.tokens)}`).join(' ');
    const areaPoints = `${PAD},${H - PAD} ${points} ${PAD + (data.length - 1) * xStep},${H - PAD}`;
    const gridYs = [0.25, 0.5, 0.75].map(r => (PAD + (H - PAD * 2) * r).toFixed(1));
    const gridLines = gridYs.map(y => actTpl(115, PAD, y, W - PAD, y)).join('');
    const growthTip = richTipAttrs(
        'gm-ctx-growth-chart',
        actBi(234),
        estimatedContextDescription(),
        actBi(355, data.length, fmt(data[0].tokens), fmt(data[data.length - 1].tokens)),
    );
    return actTpl(116, actBi(235), actBiHtml(236), growthTip, W, H, gridLines, areaPoints, points, fmt(data[0].tokens), data.length, actBiHtml(12), fmt(data[data.length - 1].tokens));
}

function buildConversations(s: GMSummary): string {
    const convs = s.conversations.filter(c => c.calls.length > 0);
    if (convs.length === 0) { return ''; }

    const fmtDate = (iso: string): string => formatFullDateMinute(iso);

    const iconClock = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    const iconCalls = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;

    let html = actTpl(117, actBiHtml(237));
    for (let ci = 0; ci < convs.length; ci++) {
        const c = convs[ci];
        let totalCredits = 0;
        let earliest = '';
        let latest = '';
        for (const call of c.calls) {
            totalCredits += call.credits;
            if (call.createdAt && (!earliest || call.createdAt < earliest)) { earliest = call.createdAt; }
            if (call.createdAt && (!latest || call.createdAt > latest)) { latest = call.createdAt; }
        }
        const shortId = c.cascadeId.substring(0, 8);
        const convKey = `${toSafeTipKey(shortId)}-${ci}`;
        const displayName = c.title || shortId;
        const startStr = fmtDate(earliest);
        const lastStr = fmtDate(latest);
        const dateChip = startStr
            ? `<span class="act-conv-meta-chip act-conv-date">${iconClock} ${startStr}${lastStr && lastStr !== startStr ? ` → ${lastStr}` : ''}</span>`
            : '';
        const acctCredits = c.accountCredits ?? 0;
        const acctCreditsDeltaHtml = acctCredits > 0 && acctCredits < totalCredits
            ? ` <span class="act-credit-calls" ${richTipAttrs(
                `gm-conv-acct-credits-${convKey}`,
                actBi(238),
                actBi(356, acctCredits, totalCredits),
            )}>+${acctCredits}</span>`
            : '';
        const creditsChip = totalCredits > 0
            ? actTpl(118, totalCredits, actBiHtml(222), acctCreditsDeltaHtml)
            : '';

        const convItemTip = richTipAttrs(
            `gm-conv-item-${convKey}`,
            displayName,
            actBi(357, c.calls.length, c.calls.length === 1 ? 'call' : 'calls'),
            `ID ${shortId}`,
        );

        html += actTpl(119, convItemTip, esc(displayName), iconCalls, c.calls.length, creditsChip, dateChip);
    }
    html += `</div>`;
    return html;
}

// ─── Tool Call Ranking Section ──────────────────────────────────────────────

function buildToolCallRanking(gm: GMSummary, currentCascadeId?: string): string {
    const counts = gm.toolCallCounts || {};
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) { return ''; }

    const totalInvocations = entries.reduce((sum, [, c]) => sum + c, 0);
    const maxCount = entries[0][1];

    const byConv = gm.toolCallCountsByConv || {};
    const convCount = Object.keys(byConv).length;
    const currentConvCounts: Record<string, number> = (currentCascadeId && convCount > 1)
        ? (byConv[currentCascadeId] || {})
        : {};

    const wrenchIcon = ICON.bolt;

    const rows = entries.map(([name, count], i) => {
        const pct = maxCount > 0 ? (count / maxCount * 100).toFixed(1) : '0';
        const delta = currentConvCounts[name] || 0;
        const toolSlug = `${toSafeTipKey(name)}-${i}`;
        const desc = getLocalizedToolDesc(name);
        const nameTip = richTipAttrs(
            `gm-tool-rank-${toolSlug}`,
            name,
            desc || actBi(239),
            actBi(358, count, count === 1 ? 'call' : 'calls'),
        );
        const deltaHtml = delta > 0
            ? `<span class="tool-rank-delta" ${richTipAttrs(
                `gm-tool-rank-delta-${toolSlug}`,
                actBi(240),
                actBi(359, delta, count, name),
            )}>+${delta}</span>`
            : '';
        return actTpl(120, i + 1, nameTip, esc(name), pct, count, deltaHtml);
    }).join('');

    const convNote = convCount > 1
        ? `<span>${actBiHtml(360, convCount)}</span>`
        : '';

    const catalog = gm.toolCatalog || [];
    let catalogHtml = '';
    if (catalog.length > 0) {
        const sortedCatalog = [...catalog].sort((a, b) => {
            const ca = counts[a.name] || 0;
            const cb = counts[b.name] || 0;
            if (ca !== cb) { return cb - ca; }
            return a.firstSeen.localeCompare(b.firstSeen);
        });
        const chips = sortedCatalog.map((entry, ci) => {
            const desc = getLocalizedToolDesc(entry.name);
            const calledCount = counts[entry.name] || 0;
            const chipTip = richTipAttrs(
                `gm-tool-cat-${toSafeTipKey(entry.name)}-${ci}`,
                entry.name,
                desc || actBi(241),
                calledCount > 0
                    ? actBi(361, calledCount, calledCount === 1 ? 'time' : 'times')
                    : actBi(242),
            );
            return actTpl(121, chipTip, esc(entry.name));
        }).join('');
        const catalogIcon = ICON.file;
        catalogHtml = actTpl(122, catalogIcon, actBiHtml(243), catalog.length, chips, ICON.trash, actBiHtml(244));
    }

    return actTpl(123, wrenchIcon, actBiHtml(245), actBiHtml(362, totalInvocations, totalInvocations === 1 ? 'invocation' : 'invocations'), rows, actBiHtml(246), entries.length, actBiHtml(247), totalInvocations, convNote, catalogHtml);
}

/** Build a collapsible error details section showing recent errors and error code breakdown */
function buildErrorDetailsSection(s: GMSummary, currentCascadeId?: string): string {
    const errorCodes = s.retryErrorCodes || {};
    const recentErrors = s.recentErrors || [];
    const uniqueErrors = s.uniqueErrors || [];
    const errTotal = Object.values(errorCodes).reduce((a, b) => a + b, 0);
    if (errTotal <= 0 && recentErrors.length === 0 && s.totalRetryCount <= 0 && uniqueErrors.length === 0) { return ''; }

    const fmt = (n: number) => n >= 1_000_000 ? (n / 1_000_000).toFixed(2) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);

    const byConv = s.retryErrorCodesByConv || {};
    const convCount = Object.keys(byConv).length;
    const currentConvErrors: Record<string, number> = (currentCascadeId && convCount > 1)
        ? (byConv[currentCascadeId] || {})
        : {};
    const currentConvTotal = Object.values(currentConvErrors).reduce((a, b) => a + b, 0);

    const codeTags = Object.entries(errorCodes)
        .sort((a, b) => b[1] - a[1])
        .map(([code, count], ci) => {
            const isRateLimit = code === '429';
            const isServer = code === '503' || code === '500' || code === '504';
            const tagClass = isRateLimit ? 'gm-err-tag-ratelimit' : isServer ? 'gm-err-tag-server' : 'gm-err-tag-other';
            const delta = currentConvErrors[code] || 0;
            const errInfo = explainHttpError(code);
            const tagTip = richTipAttrs(
                `gm-err-code-${toSafeTipKey(code)}-${ci}`,
                errInfo.title,
                errInfo.meaning,
                delta > 0
                    ? actBi(363, count, delta)
                    : actBi(364, count),
            );
            const deltaHtml = delta > 0
                ? actTpl(124, delta)
                : '';
            return actTpl(125, tagClass, tagTip, esc(code), count, deltaHtml);
        }).join('');

    const convDeltaBadge = currentConvTotal > 0
        ? actTpl(126, currentConvTotal, actBiHtml(248))
        : '';

    const fmtTime = (iso: string): string => {
        const parts = formatDateTimeParts(iso);
        return parts ? parts.full : '';
    };

    const buildErrorRow = (entry: { code: string; message: string; createdAt?: string; firstSeen?: string }, i: number, idPrefix: string): string => {
        const isRateLimit = entry.code === '429';
        const isServer = entry.code === '503' || entry.code === '500' || entry.code === '504';
        const tagClass = isRateLimit ? 'gm-err-tag-ratelimit' : isServer ? 'gm-err-tag-server' : 'gm-err-tag-other';
        const time = entry.createdAt || entry.firstSeen || '';
        const timeStr = fmtTime(time);
        const timeChip = timeStr ? actTpl(127, timeStr) : '';
        return actTpl(128, idPrefix, i, i + 1, tagClass, esc(entry.code), timeChip, esc(entry.message), esc(entry.message));
    };

    let uniqueErrorCatalog = '';
    if (uniqueErrors.length > 0) {
        const catalogIcon = ICON.file;
        const rows = uniqueErrors.map((entry, i) => buildErrorRow(entry, i, 'd-ue')).join('');
        uniqueErrorCatalog = actTpl(129, catalogIcon, actBiHtml(249), uniqueErrors.length, tBiHtml(uniqueErrors.length === 1 ? 'type' : 'types', '\u79cd'), rows);
    }

    const recentEntries = s.recentErrorEntries || [];
    let errorListHtml = '';
    if (recentEntries.length > 0) {
        const rows = recentEntries.map((entry, i) => buildErrorRow(entry, i, 'd-err')).join('');
        const logIcon = ICON.chart;
        errorListHtml = actTpl(130, logIcon, actBiHtml(250), recentEntries.length, tBiHtml(recentEntries.length === 1 ? 'entry' : 'entries', '\u6761'), rows);
    } else if (recentErrors.length > 0) {
        const rows = recentErrors.slice(0, 20).map((msg, i) =>
            buildErrorRow({ code: 'unknown', message: msg }, i, 'd-err'),
        ).join('');
        errorListHtml = actTpl(131, rows);
    }

    // Overhead stats (HTML for display, plain text for clipboard)
    const overheadPartsHtml: string[] = [];
    const overheadPartsText: string[] = [];
    if (s.totalRetryTokens > 0) {
        overheadPartsHtml.push(`${fmt(s.totalRetryTokens)} ${actBiHtml(15)}`);
        overheadPartsText.push(`${fmt(s.totalRetryTokens)} ${actBi(15)}`);
    }
    if (s.totalRetryCredits > 0) {
        overheadPartsHtml.push(`${s.totalRetryCredits.toFixed(1)} ${actBiHtml(251)}`);
        overheadPartsText.push(`${s.totalRetryCredits.toFixed(1)} ${actBi(251)}`);
    }
    if (s.totalRetryCount > 0) {
        overheadPartsHtml.push(`${s.totalRetryCount} ${actBiHtml(252)}`);
        overheadPartsText.push(`${s.totalRetryCount} ${actBi(252)}`);
    }
    const overheadLine = overheadPartsHtml.length > 0
        ? actTpl(132, overheadPartsHtml.join(' \u00b7 '))
        : '';

    const clipboardParts: string[] = [];
    if (uniqueErrors.length > 0) {
        clipboardParts.push(`--- ${actBi(249)} (${uniqueErrors.length} ${actBi(253)}) ---`);
        uniqueErrors.forEach((e, i) => {
            const t = fmtTime(e.firstSeen);
            clipboardParts.push(`#${i + 1} [${e.code}] ${t ? t + ' ' : ''}${e.message}`);
        });
    }
    if (recentEntries.length > 0) {
        clipboardParts.push('');
        clipboardParts.push(`--- ${actBi(250)} (${recentEntries.length} ${actBi(254)}) ---`);
        recentEntries.forEach((e, i) => {
            const t = fmtTime(e.createdAt);
            clipboardParts.push(`#${i + 1} [${e.code}] ${t ? t + ' ' : ''}${e.message}`);
        });
    }
    if (overheadPartsText.length > 0) {
        clipboardParts.push('');
        clipboardParts.push(overheadPartsText.join(' | '));
    }

    const copyIcon = ICON.copy;
    const copyBtnHtml = clipboardParts.length > 0
        ? actTpl(133, esc(actBi(255)), actBiHtml(255), copyIcon)
        : '';

    return `<h2 class="act-section-title">${ICON.shield}<span>${actBiHtml(256)}</span>${convDeltaBadge}${copyBtnHtml}</h2>
    <div class="gm-err-card">
        ${codeTags ? actTpl(134, codeTags) : ''}
        ${uniqueErrorCatalog}
        ${overheadLine}
        ${errorListHtml}
        <pre id="ueClipboardData" style="display:none">${esc(clipboardParts.join('\n'))}</pre>
    </div>`;
}



// ─── Checkpoint Viewer Section ──────────────────────────────────────────────

function buildContextIntelViewer(s: GMSummary): string {
    // Find the most recently active conversation
    let primary = null as typeof s.conversations[0] | null;
    let latestTime = '';
    for (const conv of s.conversations) {
        for (const call of conv.calls) {
            if (call.createdAt && call.createdAt > latestTime) {
                latestTime = call.createdAt;
                primary = conv;
            }
        }
    }
    if (!primary) { return ''; }

    // Merge checkpoint summaries into systemContextItems format
    const rawItems: GMSystemContextItem[] = [...(primary.systemContextItems || [])];

    // Add checkpoints from checkpointSummaries that aren't already in systemContextItems
    const existingCPSteps = new Set(rawItems.filter(i => i.type === 'checkpoint').map(i => i.stepIndex));
    for (const cp of (primary.checkpointSummaries || [])) {
        if (!existingCPSteps.has(cp.stepIndex)) {
            rawItems.push({
                type: 'checkpoint',
                stepIndex: cp.stepIndex,
                tokens: cp.tokens,
                label: actBi(365, cp.checkpointNumber),
                fullText: cp.fullText,
                checkpointNumber: cp.checkpointNumber,
            });
        }
    }

    const hasModelDNA = Object.keys(s.modelBreakdown).some(k => {
        const ms = s.modelBreakdown[k];
        return (ms.promptSectionTitles && ms.promptSectionTitles.length > 0)
            || ms.completionConfig
            || ms.toolCount > 0;
    });
    const hasTokenBreakdown = s.latestTokenBreakdown && s.latestTokenBreakdown.length > 0;

    if (rawItems.length === 0 && !hasModelDNA && !hasTokenBreakdown) { return ''; }

    const byKey = new Map<string, GMSystemContextItem>();
    for (const item of rawItems) {
        const key = `${item.type}:${item.stepIndex}`;
        const existing = byKey.get(key);
        if (!existing || item.fullText.length > existing.fullText.length) {
            byKey.set(key, item);
        }
    }
    const items = [...byKey.values()].sort((a, b) => a.stepIndex - b.stepIndex);

    const fmt = (n: number) => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);

    // Type → icon SVG + semantic tone class + localized label + plain-language rich-tip copy
    const ciIcons: Record<string, string> = {
        checkpoint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2z"/><path d="M9 21V9h6v12"/></svg>',
        context_injection: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
        user_info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        user_rules: ICON.shield,
        mcp_servers: ICON.database,
        workflows: ICON.branch,
        artifacts: ICON.file,
        ephemeral: ICON.bolt,
        system_preamble: ICON.windows,
    };
    const ciCatalog = `checkpoint\tci-tone-warn\tCheckpoint\t检查点\tCheckpoint Summary\t检查点摘要\tCompressed summary snapshot of earlier turns created automatically when context approaches the checkpoint/compaction limit.\t当对话上下文接近检查点或自动压缩上限时，系统自动生成的历史摘要快照。
context_injection\tci-tone-accent\tContext Injection\t上下文注入\tContext Injection\t上下文注入\tDynamic workspace or editor context automatically injected into the model prompt.\t由宿主自动注入模型提示词的动态工作区或编辑器状态上下文。
user_info\tci-tone-good\tUser Information\t用户信息\tUser Information\t用户信息\tEnvironment block telling the model your OS, active workspace folders, and artifact directories.\t告知模型操作系统、当前工作区路径与产物目录的环境元信息块。
user_rules\tci-tone-accent\tUser Rules\t用户规则\tUser Rules\t用户规则\tGlobal and workspace rules (e.g. AGENTS.md) prepended to the prompt.\t附加在提示词前部的全局或项目规则（如 AGENTS.md）。
mcp_servers\tci-tone-cache\tMCP Servers\tMCP 服务\tMCP Servers\tMCP 服务\tConnected MCP servers and exposed tool/resource schemas.\t已接入的 MCP 服务器及工具/资源清单。
workflows\tci-tone-thinking\tWorkflows\t工作流\tWorkflows\t工作流\tConfigured slash-command workflows or skills in context.\t注册到上下文中的工作流与技能说明。
artifacts\tci-tone-thinking\tArtifacts\t产物\tArtifacts\t产物\tPersistent markdown plans, reports, or task checklists.\t关联到会话的持久化 Markdown 方案或报告产物。
ephemeral\tci-tone-neutral\tEphemeral\t临时\tEphemeral Context\t临时上下文\tShort-lived turn-only reminders (open tabs, cursor state) discarded after the turn.\t仅对单轮生效的瞬时提示（打开文件、光标状态等），不会留存。
system_preamble\tci-tone-neutral\tSystem Preamble\t系统前导\tSystem Preamble\t系统前导提示词\tBase system instructions, identity, and tool-usage guidelines.\t底层系统指令、身份设定与工具使用规范。`;
    const typeConfig: Record<string, { icon: string; tone: string; label: string; tipTitle: string; tipBody: string }> = {};
    for (const row of ciCatalog.split('\n')) {
        const [k, tone, lEn, lZh, tEn, tZh, bEn, bZh] = row.split('\t');
        typeConfig[k] = { icon: ciIcons[k], tone, label: tBiHtml(lEn, lZh), tipTitle: tBi(tEn, tZh), tipBody: tBi(bEn, bZh) };
    }

    const contextCards = items.map((item, idx) => {
        const conf = typeConfig[item.type] || typeConfig.system_preamble;
        let bodyHtml = esc(item.fullText);

        if (item.type === 'user_rules') {
            const rawHeader = actBiHtml(257);
            bodyHtml = actTpl(135, rawHeader, bodyHtml);
        } else {
            bodyHtml = actTpl(136, bodyHtml);
        }

        const cpBadge = item.checkpointNumber !== undefined
            ? actTpl(137, conf.tone, item.checkpointNumber)
            : '';
        const iconHtml = actTpl(138, conf.tone, conf.icon);
        const cardTitleTip = richTipAttrs(`gm-ci-card-${toSafeTipKey(item.type)}-${idx}`, conf.tipTitle, conf.tipBody);

        return `<details class="cp-card" id="ciCard${idx}" data-ci-type="${item.type}">
            <summary class="cp-card-header">
                ${iconHtml}
                ${cpBadge}
                <span class="ci-title-label" ${cardTitleTip}>${conf.label}</span>
                ${(item.stepIndex >= 0 && item.stepIndex < 100000) ? actTpl(139, actBiHtml(366, formatNumber(item.stepIndex))) : ''}
                ${item.tokens > 0 ? actTpl(140, fmt(item.tokens)) : ''}
            </summary>
            <div class="cp-card-body">${bodyHtml}</div>
        </details>`;
    }).join('');

    const dnaCards: string[] = [];
    const promptIcon = ICON.file;
    const configIcon = ICON.windows;

    const primaryModels = new Set<string>();
    for (const call of primary.calls) {
        const mn = normalizeModelDisplayName(call.modelDisplay || call.model);
        if (mn) { primaryModels.add(mn); }
    }

    let dnaCardIdx = 0;
    for (const [modelName, ms] of Object.entries(s.modelBreakdown)) {
        if (ms.callCount <= 0) { continue; }
        if (!primaryModels.has(modelName)) { continue; }
        const modelSlug = `${toSafeTipKey(modelName)}-${dnaCardIdx++}`;

        // 1. System Prompt Structure card
        if (ms.promptSectionTitles && ms.promptSectionTitles.length > 0) {
            const sectionChips = ms.promptSectionTitles.map(title => actTpl(141, esc(title))).join('');
            dnaCards.push(`<details class="cp-card" id="ciDna-sp-${esc(modelName)}" data-ci-type="dna_prompt">
                <summary class="cp-card-header">
                    <span class="ci-icon ci-tone-accent">${promptIcon}</span>
                    <span class="ci-title-label">${actBiHtml(258)}</span>
                    <span class="cp-card-chip cp-card-chip-tok"><span>${ms.promptSectionTitles.length} ${tBiHtml(ms.promptSectionTitles.length === 1 ? 'section' : 'sections', '区段')}</span></span>
                    ${ms.toolCount > 0 ? actTpl(142, ms.toolCount, tBiHtml(ms.toolCount === 1 ? 'tool' : 'tools', '工具')) : ''}
                </summary>
                <div class="cp-card-body is-structured">
                    <div class="ci-model-sub">${esc(modelName)}</div>
                    <div class="ci-dna-chips">${sectionChips}</div>
                </div>
            </details>`);
        }

        // 2. Completion Config card (with context window capacity)
        if (ms.completionConfig) {
            const cc = ms.completionConfig;
            let latestContextUsed = 0;
            let latestCallTime = '';
            let maxContextSeen = 0;
            for (const call of primary.calls) {
                const callModel = normalizeModelDisplayName(call.modelDisplay || call.model);
                if (callModel === modelName && call.contextTokensUsed > 0) {
                    if (!latestCallTime || call.createdAt > latestCallTime) {
                        latestCallTime = call.createdAt;
                        latestContextUsed = call.contextTokensUsed;
                    }
                    if (call.contextTokensUsed > maxContextSeen) {
                        maxContextSeen = call.contextTokensUsed;
                    }
                }
            }

            const configRows: string[] = [];
            configRows.push(`<div class="ci-cfg-row"><span class="ci-cfg-label" ${richTipAttrs(`gm-ci-cfg-temp-${modelSlug}`, actBi(259), actBi(260))}>${actBiHtml(261)}</span><span class="ci-cfg-val">${cc.temperature}</span></div>`);
            if (cc.firstTemperature !== cc.temperature) {
                configRows.push(actTpl(143, actBiHtml(262), cc.firstTemperature));
            }
            configRows.push(`<div class="ci-cfg-row"><span class="ci-cfg-label" ${richTipAttrs(`gm-ci-cfg-topk-${modelSlug}`, actBi(263), actBi(264))}>${actBiHtml(265)}</span><span class="ci-cfg-val">${cc.topK}</span></div>`);
            if (cc.topP !== 1) {
                configRows.push(`<div class="ci-cfg-row"><span class="ci-cfg-label" ${richTipAttrs(`gm-ci-cfg-topp-${modelSlug}`, actBi(266), actBi(267))}>${actBiHtml(268)}</span><span class="ci-cfg-val">${cc.topP}</span></div>`);
            }
            configRows.push(actTpl(143, actBiHtml(269), fmt(cc.maxTokens)));
            if (cc.stopPatternCount > 0) {
                configRows.push(actTpl(143, actBiHtml(270), cc.stopPatternCount));
            }

            let capacityHtml = '';
            const contextCap = ms.contextWindowCapacity || 0;
            if (contextCap > 0 || maxContextSeen > 0) {
                const cap = contextCap > 0 ? contextCap : maxContextSeen;
                const usagePct = cap > 0 ? Math.min(100, Math.round(latestContextUsed / cap * 100)) : 0;
                const barColor = usagePct >= 80 ? 'var(--ed-danger-fill)' : usagePct >= 65 ? 'var(--ed-warn-fill)' : 'var(--ed-accent)';
                const capLabel = contextCap > 0 ? fmt(contextCap) : `~${fmt(cap)}`;
                const capEstTip = richTipAttrs(
                    `gm-ci-cap-est-${modelSlug}`,
                    actBi(227),
                    estimatedContextDescription(),
                );
                capacityHtml = actTpl(144, capEstTip, actBiHtml(228), fmt(latestContextUsed), capLabel, usagePct, barColor, usagePct, actBiHtml(271), actBiHtml(272), fmt(maxContextSeen));
            }

            const tempChipTip = richTipAttrs(
                `gm-ci-temp-chip-${modelSlug}`,
                actBi(367, cc.temperature),
                actBi(273),
                actBi(368, cc.topK, cc.topP, fmt(cc.maxTokens)),
            );
            const ccCtxTip = richTipAttrs(
                `gm-ci-cc-ctx-${modelSlug}`,
                actBi(227),
                estimatedContextDescription(),
            );

            dnaCards.push(`<details class="cp-card" id="ciDna-cc-${esc(modelName)}" data-ci-type="dna_config">
                <summary class="cp-card-header">
                    <span class="ci-icon ci-tone-warn">${configIcon}</span>
                    <span class="ci-title-label">${actBiHtml(274)}</span>
                    <span class="cp-card-chip cp-card-chip-tok" ${tempChipTip}>T=${cc.temperature}</span>
                    ${latestContextUsed > 0 ? actTpl(145, ccCtxTip, actBi(228), fmt(latestContextUsed)) : ''}
                </summary>
                <div class="cp-card-body is-structured">
                    <div class="ci-model-sub">${esc(modelName)}</div>
                    <div class="ci-cfg-grid">${configRows.join('')}</div>
                    ${capacityHtml}
                </div>
            </details>`);
        }
    }

    // 3. Token Breakdown card (from latestTokenBreakdown)
    if (hasTokenBreakdown) {
        const groups = s.latestTokenBreakdown;
        const total = groups.reduce((sum, g) => sum + g.tokens, 0);
        const breakdownVars = [
            'var(--ed-chart-output)',
            'var(--ed-chart-cache)',
            'var(--ed-chart-thinking)',
            'var(--ed-chart-input)',
            'var(--ed-warn-fill)',
            'var(--ed-good-fill)',
        ];
        const breakdownRows = groups.map((g, i) => {
            const pct = total > 0 ? Math.max(1, Math.round(g.tokens / total * 100)) : 0;
            const col = breakdownVars[i % breakdownVars.length];
            const gName = g.name || g.type.replace('TOKEN_TYPE_', '').replace(/_/g, ' ');
            let childHtml = '';
            if (g.children.length > 0) {
                const chips = g.children.map(ch =>
                    actTpl(146, esc(ch.name), fmt(ch.tokens)),
                ).join('');
                childHtml = actTpl(147, chips);
            }
            return actTpl(148, col, esc(gName), fmt(g.tokens), pct, pct, col, childHtml);
        }).join('');
        const breakdownIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 10 10"/><path d="M12 12V2"/><path d="M12 12h10"/></svg>';

        dnaCards.push(actTpl(149, breakdownIcon, actBiHtml(275), fmt(total), actBiHtml(276), actBiHtml(277), breakdownRows));
    }

    const allCards = contextCards + dnaCards.join('');

    if (!allCards) {
        return actTpl(150, ACT_SVG_BOOK, actBiHtml(278), actBiHtml(279));
    }

    const typeCounts = new Map<string, number>();
    for (const item of items) {
        typeCounts.set(item.type, (typeCounts.get(item.type) || 0) + 1);
    }
    const badgeParts: string[] = [];
    for (const [type, count] of typeCounts) {
        const conf = typeConfig[type] || typeConfig.system_preamble;
        const badgeTip = richTipAttrs(`gm-ci-badge-${toSafeTipKey(type)}`, conf.tipTitle, conf.tipBody);
        badgeParts.push(`<span class="act-badge ci-badge ${conf.tone}" data-ci-type="${type}" ${badgeTip}><span>${conf.label}${count > 1 ? ` · ${count}` : ''}</span></span>`);
    }
    if (dnaCards.length > 0) {
        const dnaBadgeTip = richTipAttrs(
            'gm-ci-badge-model-dna',
            actBi(280),
            actBi(281),
            actBi(369, dnaCards.length, dnaCards.length === 1 ? 'card' : 'cards'),
        );
        badgeParts.push(`<span class="act-badge ci-badge ci-tone-accent" ${dnaBadgeTip}><span>${actBiHtml(280)}${dnaCards.length > 1 ? ` · ${dnaCards.length}` : ''}</span></span>`);
    }

    return actTpl(151, ACT_SVG_BOOK, actBiHtml(278), badgeParts.join(' '), allCards);
}

// ─── Account Status Panel ───────────────────────────────────────────────────

function getPlanClass(planName: string): string {
    const lower = planName.toLowerCase();
    if (lower.includes('ultra')) { return 'acct-plan-ultra'; }
    if (lower.includes('pro')) { return 'acct-plan-pro'; }
    if (lower.includes('team')) { return 'acct-plan-team'; }
    return 'acct-plan-free';
}

const CREDIT_LABEL_PAIRS: Record<string, readonly [string, string]> = {
    GOOGLE_ONE_AI: ['Google AI credits', 'Google AI 积分'],
    GOOGLE_AI: ['Google AI credits', 'Google AI 积分'],
    GOOGLE_AI_STUDIO: ['Google AI Studio credits', 'Google AI Studio 积分'],
};

function formatCreditLabelHtml(creditType: string): string {
    const key = creditType.trim().toUpperCase().replace(/^CREDIT_TYPE_/, '');
    const mapped = Object.hasOwn(CREDIT_LABEL_PAIRS, key) ? CREDIT_LABEL_PAIRS[key] : undefined;
    if (mapped) { return tBiHtml(mapped[0], mapped[1]); }
    return esc(formatCreditTypeLabel(creditType));
}

function buildTodayLedgerPanel(
    buckets: LedgerAccountBucket[],
    snapshots: AccountSnapshot[] = [],
    custom: Record<string, ModelPricing> = {},
    privacyMasked = false,
): string {
    const activeBuckets = buckets.filter(b => b.totalCalls > 0);
    if (activeBuckets.length === 0) { return ''; }

    const costOfBucket = (b: LedgerAccountBucket): number => {
        let sum = 0;
        for (const [modelKey, ms] of Object.entries(b.modelStats)) {
            const pricing = findPricingWithCustom(modelKey, custom);
            sum += pricing ? costFromTokens(ms, pricing) : ms.estimatedCost;
        }
        return sum;
    };

    let totalCalls = 0, totalIn = 0, totalOut = 0, totalCache = 0, totalCredits = 0, totalCost = 0;
    for (const b of activeBuckets) {
        totalCalls += b.totalCalls;
        totalIn += b.totalInputTokens;
        totalOut += b.totalOutputTokens;
        totalCache += b.totalCacheRead;
        totalCredits += b.totalCredits;
        totalCost += costOfBucket(b);
    }

    const formatK = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
    const fmtReset = (iso: string): string => {
        const d = new Date(iso);
        if (isNaN(d.getTime())) { return ''; }
        const diffMs = d.getTime() - Date.now();
        if (diffMs <= 0) { return actBiHtml(282); }
        const h = Math.floor(diffMs / 3600000);
        const m = Math.floor((diffMs % 3600000) / 60000);
        return h > 0 ? `${h}h${m}m` : `${m}m`;
    };

    const snapshotMap = new Map<string, AccountSnapshot>();
    for (const s of snapshots) {
        snapshotMap.set(s.email, s);
        if (s.accountHandle) {
            snapshotMap.set(s.accountHandle, s);
        }
    }

    const accountCards = activeBuckets.map((bucket, bi) => {
        const snap = snapshotMap.get(bucket.accountEmail);
        const displayName = privacyMasked
            ? maskActivityName(snap?.name || '', bi)
            : (snap?.name || bucket.accountEmail || actBi(283));
        const emailShort = privacyMasked
            ? ''
            : (bucket.accountEmail ? bucket.accountEmail.split('@')[0] : '');
        const isActive = snap?.isActive ?? false;
        const statusDot = isActive
            ? '<span class="ledger-acct-dot ledger-acct-active"></span>'
            : '<span class="ledger-acct-dot ledger-acct-cached"></span>';

        const resetPools = snap?.resetPools || [];
        const modelResetMap = new Map<string, string>();
        for (const pool of resetPools) {
            if (!pool.resetTime) { continue; }
            for (const mid of (pool.modelIds || [])) {
                modelResetMap.set(normalizeModelDisplayName(mid), pool.resetTime);
            }
            for (const label of (pool.modelLabels || [])) {
                modelResetMap.set(normalizeModelDisplayName(label), pool.resetTime);
            }
        }

        const modelChips = Object.entries(bucket.modelStats)
            .sort((a, b) => b[1].calls - a[1].calls)
            .map(([model, ms], mi) => {
                const resetIso = modelResetMap.get(model);
                const resetDateObj = resetIso ? new Date(resetIso) : null;
                const resetLocalStr = resetDateObj && !isNaN(resetDateObj.getTime()) ? resetDateObj.toLocaleString() : resetIso;
                const resetTag = resetIso
                    ? ` <span class="ledger-reset-time" ${richTipAttrs(
                        `gm-ledger-reset-${bi}-${mi}`,
                        actBi(284),
                        actBi(370, resetLocalStr),
                        resetIso,
                    )} tabindex="0">${fmtReset(resetIso)}</span>`
                    : '';
                return actTpl(152, esc(normalizeModelDisplayName(model)), ms.calls, resetTag);
            }).join('');

        const bucketCost = costOfBucket(bucket);

        return `<div class="ledger-acct-card">
            <div class="ledger-acct-header">
                ${statusDot}
                <span class="ledger-acct-name">${esc(displayName)}</span>
                ${emailShort ? actTpl(153, esc(emailShort)) : ''}
            </div>
            <div class="ledger-acct-stats">
                <span class="pending-stat">${actBiHtml(34)} <b>${bucket.totalCalls}</b></span>
                <span class="pending-stat">${actBiHtml(177)} <b>${formatK(bucket.totalInputTokens)}</b></span>
                <span class="pending-stat">${actBiHtml(179)} <b>${formatK(bucket.totalOutputTokens)}</b></span>
                ${bucket.totalCacheRead > 0 ? actTpl(154, actBiHtml(37), formatK(bucket.totalCacheRead)) : ''}
                ${bucket.totalCredits > 0 ? actTpl(154, actBiHtml(38), bucket.totalCredits) : ''}
                ${bucketCost > 0 ? actTpl(155, actBiHtml(181), bucketCost < 0.01 ? bucketCost.toFixed(4) : bucketCost < 1 ? bucketCost.toFixed(3) : bucketCost.toFixed(2)) : ''}
            </div>
            <div class="pending-archive-models">${modelChips}</div>
        </div>`;
    }).join('');

    const ledgerIcon = ICON.database;

    const summaryStats = activeBuckets.length > 1 ? `<div class="pending-archive-stats">
        <span class="pending-stat">${actBiHtml(247)} <b>${totalCalls}</b></span>
        <span class="pending-stat">${actBiHtml(177)} <b>${formatK(totalIn)}</b></span>
        <span class="pending-stat">${actBiHtml(179)} <b>${formatK(totalOut)}</b></span>
        ${totalCache > 0 ? actTpl(154, actBiHtml(37), formatK(totalCache)) : ''}
        ${totalCost > 0 ? actTpl(155, actBiHtml(181), totalCost < 0.01 ? totalCost.toFixed(4) : totalCost < 1 ? totalCost.toFixed(3) : totalCost.toFixed(2)) : ''}
    </div>` : '';

    return actTpl(156, ledgerIcon, actBiHtml(285), activeBuckets.length, tBiHtml(activeBuckets.length === 1 ? 'account' : 'accounts', '\u4e2a\u8d26\u53f7'), summaryStats, accountCards, actBiHtml(286));
}

function buildLedgerSettledPanel(entries: LedgerSettledEntry[]): string {
    const totalCalls = entries.reduce((s, e) => s + e.totalCalls, 0);
    const totalIn = entries.reduce((s, e) => s + e.totalInputTokens, 0);
    const totalOut = entries.reduce((s, e) => s + e.totalOutputTokens, 0);
    const totalCache = entries.reduce((s, e) => s + (e.totalCacheRead || 0), 0);
    const totalCredits = entries.reduce((s, e) => s + e.totalCredits, 0);
    const totalCost = entries.reduce((s, e) => s + (e.totalEstimatedCost || 0), 0);

    const allModels = new Map<string, number>();
    for (const e of entries) {
        for (const [m, c] of Object.entries(e.modelCalls)) {
            allModels.set(m, (allModels.get(m) || 0) + c);
        }
    }

    const modelChips = [...allModels.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([model, count]) => actTpl(157, esc(normalizeModelDisplayName(model)), count))
        .join('');

    const formatK = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);

    const settledIcon = ICON.database;

    const settledTitleTip = richTipAttrs(
        'gm-settled-title',
        actBi(287),
        actBi(288),
    );
    const settledCyclesTip = richTipAttrs(
        'gm-settled-cycles',
        actBi(289),
        actBi(371, entries.length),
        actBi(290),
    );

    return `<div class="pending-archive-panel settled-panel">
        <div class="pending-archive-header settled-header">
            ${settledIcon}
            <span ${settledTitleTip} tabindex="0">${actBiHtml(287)}</span>
            <span class="pending-archive-count" ${settledCyclesTip} tabindex="0">${entries.length} ${tBiHtml(entries.length === 1 ? 'cycle' : 'cycles', '个周期')}</span>
        </div>
        <div class="pending-archive-stats">
            <span class="pending-stat">${actBiHtml(34)} <b>${totalCalls}</b></span>
            <span class="pending-stat">${actBiHtml(177)} <b>${formatK(totalIn)}</b></span>
            <span class="pending-stat">${actBiHtml(179)} <b>${formatK(totalOut)}</b></span>
            ${totalCache > 0 ? actTpl(154, actBiHtml(37), formatK(totalCache)) : ''}
            ${totalCredits > 0 ? actTpl(154, actBiHtml(38), totalCredits) : ''}
            ${totalCost > 0 ? actTpl(155, actBiHtml(181), totalCost < 0.01 ? totalCost.toFixed(4) : totalCost < 1 ? totalCost.toFixed(3) : totalCost.toFixed(2)) : ''}
        </div>
        <div class="pending-archive-models">${modelChips}</div>
        <div class="pending-archive-note">${actBiHtml(291)}</div>
    </div>`;
}

/**
 * Detect whether any account has a quota pool that is "Ready" (expired reset time with usage).
 * Used to show a ready indicator on the account popover trigger button.
 */
export function hasAccountReadyPool(snapshots: AccountSnapshot[]): boolean {
    const nowMs = Date.now();
    for (const snap of snapshots) {
        for (const pool of (snap.resetPools || [])) {
            if (pool.hasUsage === false) { continue; }
            const resetDate = parseResetDate(pool.resetTime);
            if (resetDate && resetDate.getTime() - nowMs <= 0) { return true; }
        }
    }
    return false;
}

/**
 * Build the account status panel HTML for the global floating popover.
 */
export function buildAccountStatusPanel(
    snapshots: AccountSnapshot[],
    billingDays: Record<string, number> = {},
    options?: AccountStatusPanelOptions,
): string {
    const privacyMasked = Boolean(options?.privacyMasked);
    const nowMs = Date.now();
    const sorted = [...snapshots].sort((a, b) => {
        if (a.isActive !== b.isActive) { return a.isActive ? -1 : 1; }
        return b.lastSeen.localeCompare(a.lastSeen);
    });

    const cards = sorted.map((snap, si) => {
        const opaqueHandle = snap.accountHandle || `acct-${si}`;
        const acctKey = privacyMasked
            ? `${toSafeTipKey(opaqueHandle)}-${si}`
            : `${toSafeTipKey(snap.email || 'acct')}-${si}`;
        const indicatorClass = snap.isActive ? 'acct-indicator-active' : 'acct-indicator-cached';
        const planClass = getPlanClass(snap.planName || snap.tierName);
        const planLabelHtml = snap.tierName || snap.planName
            ? esc(snap.tierName || snap.planName)
            : actBiHtml(283);

        const pools = snap.resetPools || [];
        let resetHtml = '';

        if (pools.length > 0) {
            const poolRows = pools.map((pool, pi) => {
                const resetDate = parseResetDate(pool.resetTime);
                if (!resetDate) { return ''; }
                const diffMs = resetDate.getTime() - nowMs;

                const maxShow = 3;
                const labels = pool.modelLabels;
                const shown = labels.slice(0, maxShow);
                const hiddenLabels = labels.slice(maxShow);
                const extra = hiddenLabels.length;
                const modelChips = shown.map((l, mi) =>
                    `<span class="acct-pool-model" ${richTipAttrs(
                        `acct-pool-model-${acctKey}-${pi}-${mi}`,
                        l,
                        actBi(292),
                        actBi(372, labels.length),
                    )}>${esc(l)}</span>`,
                ).join('');
                const extraChip = extra > 0
                    ? `<span class="acct-pool-more" ${richTipAttrs(
                        `acct-pool-more-${acctKey}-${pi}`,
                        actBi(373, extra),
                        hiddenLabels.join(', '),
                        actBi(374, labels.length),
                    )} tabindex="0">+${extra}</span>`
                    : '';

                // Compact quota meter + visible % so Sidecar users can read exact quota without hovering
                const buildQuotaBar = (pct: number | undefined): string => {
                    if (pct === undefined || !Number.isFinite(pct)) {
                        const unkTip = richTipAttrs(
                            `acct-pool-quota-${acctKey}-${pi}`,
                            actBi(293),
                            actBi(294),
                        );
                        return actTpl(158, unkTip);
                    }
                    const p = Math.max(0, Math.min(100, Math.round(pct)));
                    const colorClass = p >= 50 ? 'acct-quota-ok' : p > 20 ? 'acct-quota-warn' : 'acct-quota-danger';
                    const pctToneClass = p >= 50 ? '' : p > 20 ? ' is-warn' : ' is-danger';
                    const quotaTip = richTipAttrs(
                        `acct-pool-quota-${acctKey}-${pi}`,
                        actBi(375, p),
                        actBi(376, labels.length),
                        actBi(377, resetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
                    );
                    return actTpl(159, quotaTip, colorClass, p, pctToneClass, p);
                };

                if (pool.hasUsage === false) {
                    const idleTip = richTipAttrs(
                        `acct-pool-state-${acctKey}-${pi}`,
                        actBi(295),
                        actBi(296),
                        actBi(297),
                    );
                    return actTpl(160, modelChips, extraChip, idleTip, actBiHtml(298));
                }

                if (diffMs <= 0) {
                    const readyTip = richTipAttrs(
                        `acct-pool-state-${acctKey}-${pi}`,
                        actBi(299),
                        actBi(300),
                        actBi(301),
                    );
                    return actTpl(161, modelChips, extraChip, readyTip, actBiHtml(302));
                }

                const countdown = formatResetCountdown(pool.resetTime, nowMs);
                const warnClass = diffMs < 30 * 60 * 1000 ? ' acct-reset-countdown-warn' : '';
                return actTpl(162, modelChips, extraChip, warnClass, countdown, buildQuotaBar(pool.remainingPercent));
            }).filter(Boolean).join('');

            resetHtml = actTpl(163, poolRows);
        } else if (!snap.isActive) {
            const cachedResetTip = richTipAttrs(
                `acct-reset-cached-${acctKey}`,
                actBi(303),
                actBi(304),
            );
            resetHtml = actTpl(164, cachedResetTip, actBiHtml(305));
        }

        const statusTag = snap.isActive
            ? `<span class="acct-tag-active" ${richTipAttrs(
                `acct-status-${acctKey}`,
                actBi(306),
                actBi(307),
            )}>${actBiHtml(308)}</span>`
            : `<span class="acct-tag-cached" ${richTipAttrs(
                `acct-status-${acctKey}`,
                actBi(309),
                actBi(310),
                snap.lastSeen ? actBi(378, snap.lastSeen) : undefined,
            )} tabindex="0">${actBiHtml(305)}</span>`;

        const deleteAttrs = privacyMasked
            ? `data-account-handle="${esc(opaqueHandle)}"`
            : `data-account-handle="${esc(snap.accountHandle || snap.email)}"`;
        const deleteLink = !snap.isActive
            ? `<button type="button" class="acct-delete-link acct-delete-btn" ${deleteAttrs} ${richTipAttrs(
                `acct-delete-${acctKey}`,
                actBi(311),
                actBi(312),
            )}>${actBiHtml(313)}</button>`
            : '';

        // Deduplicate & localize AI credits via currentAICredits(); never fabricate 0 for unknown balances
        const dedupedCredits = (snap.credits && snap.credits.length > 0)
            ? currentAICredits(snap.credits.map(c => ({
                creditType: c.creditType,
                creditAmount: c.creditAmount,
                minimumCreditAmountForUsage: 0,
            })))
            : [];
        const creditsChips = dedupedCredits.map(c => {
            const labelHtml = formatCreditLabelHtml(c.creditType);
            const valueHtml = c.creditAmount !== null
                ? `<b>${formatNumber(c.creditAmount)}</b>`
                : actTpl(165, actBiHtml(314));
            return actTpl(166, labelHtml, valueHtml);
        }).join('');
        const creditsRow = creditsChips
            ? actTpl(167, creditsChips)
            : '';

        // Expiry countdown chip (only if this account has billingDay configured)
        const billingDay = (snap.accountHandle ? billingDays[snap.accountHandle] : undefined)
            ?? billingDays[snap.email]
            ?? 0;
        let expiryChip = '';
        if (billingDay >= 1 && billingDay <= 31) {
            const daysLeft = getDaysUntilBillingDay(billingDay);
            const expiryTip = richTipAttrs(
                `acct-expiry-${acctKey}`,
                actBi(315),
                actBi(379, billingDay),
                actBi(316),
            );
            if (daysLeft === 0) {
                expiryChip = actTpl(168, expiryTip, actBiHtml(317));
            } else if (daysLeft !== null) {
                expiryChip = actTpl(169, expiryTip, actBiHtml(380, daysLeft));
            }
        }
        const expiryRow = expiryChip ? actTpl(167, expiryChip) : '';

        // v1.18.4: Concise implied pool quota `$` summary when available
        let quotaCapRow = '';
        const canLookupEstimatorDirectly = Boolean(
            options?.quotaCapEstimator
            && (!privacyMasked || (!snap.quotaCapsByPool && snap.email && snap.email !== '****@redacted' && !snap.email.startsWith('acct_'))),
        );
        const summaryAcct = (options?.quotaCapSummary?.account || '').trim().toLowerCase();
        const snapEmailLower = (snap.email || '').trim().toLowerCase();
        const snapHandleLower = (snap.accountHandle || '').trim().toLowerCase();
        const snapMatchesSummary = Boolean(
            options?.quotaCapSummary
            && summaryAcct
            && (
                (snapEmailLower && snapEmailLower !== '****@redacted' && snapEmailLower === summaryAcct)
                || (snapHandleLower && snapHandleLower === summaryAcct)
                || (summaryAcct === 'default' && snap.isActive)
            ),
        );
        const acctCapSummary = snapMatchesSummary && options?.quotaCapSummary
            ? options.quotaCapSummary
            : (canLookupEstimatorDirectly && options?.quotaCapEstimator
                ? buildQuotaCapUiSummary(options.quotaCapEstimator, {
                    account: snap.email || snap.accountHandle || 'default',
                    displayCurrency: options.displayCurrency,
                    quotaWindowMode: options.quotaWindowMode,
                    quotaDirectionMode: options.quotaDirectionMode,
                    privacyMask: privacyMasked,
                })
                : null);
        const capChipItems: string[] = [];
        if (acctCapSummary) {
            for (const p of Object.values(acctCapSummary.pools)) {
                if (p.primary.projection.isEstimated) {
                    capChipItems.push(
                        `<span class="acct-credit-chip acct-quota-cap-chip" data-acct-quota-pool="${esc(p.pool)}"><span>${esc(p.label)} (${p.primaryWindow})</span> <b>${esc(p.primary.compactValueText)}</b></span>`,
                    );
                }
            }
        }
        if (capChipItems.length === 0 && snap.quotaCapsByPool) {
            for (const [poolName, valText] of Object.entries(snap.quotaCapsByPool)) {
                if (valText) {
                    const cleanKey = poolName.trim().toLowerCase();
                    const displayLabel = cleanKey === 'gemini'
                        ? 'Gemini'
                        : (cleanKey === 'premium' ? 'Claude / GPT' : poolName);
                    capChipItems.push(
                        `<span class="acct-credit-chip acct-quota-cap-chip" data-acct-quota-pool="${esc(poolName)}"><span>${esc(displayLabel)}</span> <b>${esc(valText)}</b></span>`,
                    );
                }
            }
        }
        if (capChipItems.length > 0) {
            quotaCapRow = `<div class="acct-credits acct-quota-caps" data-acct-quota-caps="true">${capChipItems.join('')}</div>`;
        }

        const displayedName = privacyMasked ? maskActivityName(snap.name, si) : (snap.name || '—');
        const displayedEmail = privacyMasked ? maskActivityEmail(snap.email) : snap.email;

        return `<div class="acct-card">
            <div class="acct-indicator ${indicatorClass}"></div>
            <div class="acct-identity">
                <span class="acct-name">${esc(displayedName)} ${statusTag}${deleteLink ? ` ${deleteLink}` : ''}</span>
                <span class="acct-email">${esc(displayedEmail)}</span>
                <span class="acct-plan ${planClass}">${planLabelHtml}</span>
                ${creditsRow}
                ${quotaCapRow}
                ${expiryRow}
            </div>
            ${resetHtml}
        </div>`;
    }).join('');

    const userIcon = ICON.user;

    return actTpl(170, userIcon, actBiHtml(318), sorted.length, cards);
}
