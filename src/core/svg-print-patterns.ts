/**
 * Canonical 12-Pattern Vector Print Texture Catalog (`D09`, `CC-49`, `CC-56`).
 *
 * SANROKstudio editorial craft rules enforced here:
 * - Zero `<linearGradient>` / `<radialGradient>` fills anywhere in pattern defs.
 * - All 12 foreground vector marks (`line`, `path`, `circle`, foreground `rect`)
 *   use unattenuated opaque vector paint (`strokeOpacity: 1` / `fillOpacity: 1`,
 *   omitting fractional `stroke-opacity`).
 * - Active/hover/selected states (`--ed-surface-active`) suppress any internal
 *   same-hue wash (`fill-opacity: 0` on pattern backing `<rect>`) so `--c1..--c9`
 *   marks achieve `>= 3.41:1` (`3.4159:1` worst active pair `#747D8C` on `#E6E9EF`)
 *   and all 12 marks achieve `>= 3.00:1` WCAG 2.1 SC 1.4.11 (`3.1843:1` worst
 *   `acm-pat-free` `#7A766E` on Paper `#DDD8CE`).
 * - Never apply `background: url(#acm-pat-*)` on HTML `<div>` elements (invalid CSS);
 *   always render real `<svg><rect fill="url(#acm-pat-*)"/></svg>` elements.
 */

export const ACM_PATTERN_IDS = [
    'acm-pat-solid',
    'acm-pat-sage',
    'acm-pat-hatch45',
    'acm-pat-bayer',
    'acm-pat-cross',
    'acm-pat-wash',
    'acm-pat-dots',
    'acm-pat-free',
    'acm-pat-warn-hatch',
    'acm-pat-danger-cross',
    'acm-pat-diag-rev',
    'acm-pat-grid',
] as const;

export type AcmPatternId = (typeof ACM_PATTERN_IDS)[number];

export type ContextPartitionVisualKey =
    | 'chat'
    | 'skills'
    | 'rules'
    | 'tool_results'
    | 'tool_calls'
    | 'system'
    | 'thinking'
    | 'free';

export type PatternTokenSlot =
    | 'c1'
    | 'c2'
    | 'c3'
    | 'c4'
    | 'c5'
    | 'c6'
    | 'c7'
    | 'c8'
    | 'c9'
    | 'controlBorder'
    | 'surface';

export type PatternGroundSlot = 'surface' | 'warn' | 'danger';

export interface AcmPatternSpec {
    readonly id: AcmPatternId;
    readonly width: number;
    readonly height: number;
    readonly patternTransform?: string;
    readonly markSlot: PatternTokenSlot;
    readonly markCssVar: string;
    /** Rest-state wash opacity (`0` when solid or unwashed; suppressed to `0` on `--ed-surface-active`). */
    readonly restWashOpacity: number;
    /** Active/hover/selected backing wash opacity — strictly `0` (`D09` zero same-hue wash rule). */
    readonly activeWashOpacity: 0;
    /** Opaque foreground mark opacity — strictly `1` (`D09`). */
    readonly strokeOpacity: 1;
    /** Solid semantic ground when pattern cuts light surface lines across warn/danger bars. */
    readonly semanticGroundSlot: PatternGroundSlot;
    readonly semanticGroundCssVar?: string;
    readonly isSeriesMark: boolean;
}

export const ACM_PATTERN_SPECS: Readonly<Record<AcmPatternId, AcmPatternSpec>> = {
    'acm-pat-solid': {
        id: 'acm-pat-solid',
        width: 4,
        height: 4,
        markSlot: 'c1',
        markCssVar: 'var(--c1)',
        restWashOpacity: 0,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-sage': {
        id: 'acm-pat-sage',
        width: 6,
        height: 6,
        markSlot: 'c2',
        markCssVar: 'var(--c2)',
        restWashOpacity: 0.24,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-hatch45': {
        id: 'acm-pat-hatch45',
        width: 6,
        height: 6,
        patternTransform: 'rotate(45)',
        markSlot: 'c3',
        markCssVar: 'var(--c3)',
        restWashOpacity: 0.20,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-bayer': {
        id: 'acm-pat-bayer',
        width: 4,
        height: 4,
        markSlot: 'c4',
        markCssVar: 'var(--c4)',
        restWashOpacity: 0.20,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-cross': {
        id: 'acm-pat-cross',
        width: 6,
        height: 6,
        markSlot: 'c5',
        markCssVar: 'var(--c5)',
        restWashOpacity: 0.18,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-wash': {
        id: 'acm-pat-wash',
        width: 5,
        height: 5,
        markSlot: 'c6',
        markCssVar: 'var(--c6)',
        restWashOpacity: 0.22,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-dots': {
        id: 'acm-pat-dots',
        width: 6,
        height: 6,
        markSlot: 'c7',
        markCssVar: 'var(--c7)',
        restWashOpacity: 0.18,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-free': {
        id: 'acm-pat-free',
        width: 8,
        height: 8,
        patternTransform: 'rotate(-45)',
        markSlot: 'controlBorder',
        markCssVar: 'var(--ed-control-border)',
        restWashOpacity: 0,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: false,
    },
    'acm-pat-warn-hatch': {
        id: 'acm-pat-warn-hatch',
        width: 6,
        height: 6,
        patternTransform: 'rotate(45)',
        markSlot: 'surface',
        markCssVar: 'var(--ed-surface)',
        restWashOpacity: 0,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'warn',
        semanticGroundCssVar: 'var(--ed-warn)',
        isSeriesMark: false,
    },
    'acm-pat-danger-cross': {
        id: 'acm-pat-danger-cross',
        width: 6,
        height: 6,
        markSlot: 'surface',
        markCssVar: 'var(--ed-surface)',
        restWashOpacity: 0,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'danger',
        semanticGroundCssVar: 'var(--ed-danger)',
        isSeriesMark: false,
    },
    'acm-pat-diag-rev': {
        id: 'acm-pat-diag-rev',
        width: 6,
        height: 6,
        patternTransform: 'rotate(-45)',
        markSlot: 'c8',
        markCssVar: 'var(--c8)',
        restWashOpacity: 0.20,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
    'acm-pat-grid': {
        id: 'acm-pat-grid',
        width: 6,
        height: 6,
        markSlot: 'c9',
        markCssVar: 'var(--c9)',
        restWashOpacity: 0.18,
        activeWashOpacity: 0,
        strokeOpacity: 1,
        semanticGroundSlot: 'surface',
        isSeriesMark: true,
    },
};

export interface PartitionVisualMeta {
    readonly key: ContextPartitionVisualKey;
    readonly slotIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    readonly colorVar: string;
    readonly colorSlot: PatternTokenSlot;
    readonly mineralNameEn: string;
    readonly mineralNameZh: string;
    readonly patternId: AcmPatternId;
    readonly dashArray: string;
    readonly markerGlyph: string;
    readonly defaultProvenance: 'reconciled_estimate' | 'exact';
    readonly plainZh: string;
    readonly plainEn: string;
    readonly techZh: string;
    readonly techEn: string;
}

export const PARTITION_VISUAL_ORDER: readonly ContextPartitionVisualKey[] = [
    'chat',
    'skills',
    'rules',
    'tool_results',
    'tool_calls',
    'system',
    'thinking',
    'free',
] as const;

export const PARTITION_VISUAL_META: Readonly<Record<ContextPartitionVisualKey, PartitionVisualMeta>> = {
    chat: {
        key: 'chat',
        slotIndex: 1,
        colorVar: 'var(--c1)',
        colorSlot: 'c1',
        mineralNameEn: 'Fog Steel',
        mineralNameZh: '雾钢蓝',
        patternId: 'acm-pat-solid',
        dashArray: 'none',
        markerGlyph: '●',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '对话历史',
        plainEn: 'Conversation',
        techZh: '对话轮次 (Chat Turns)',
        techEn: 'Chat Turns',
    },
    skills: {
        key: 'skills',
        slotIndex: 2,
        colorVar: 'var(--c2)',
        colorSlot: 'c2',
        mineralNameEn: 'Pine Sage',
        mineralNameZh: '松针绿',
        patternId: 'acm-pat-sage',
        dashArray: '6 3',
        markerGlyph: '■',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '技能摘要目录',
        plainEn: 'Skill Catalog',
        techZh: '技能摘要目录 (SKILL.md Frontmatter)',
        techEn: 'Skill Catalog (Frontmatter)',
    },
    rules: {
        key: 'rules',
        slotIndex: 3,
        colorVar: 'var(--c3)',
        colorSlot: 'c3',
        mineralNameEn: 'Warm Sand',
        mineralNameZh: '暖沙赭',
        patternId: 'acm-pat-hatch45',
        dashArray: '2 2',
        markerGlyph: '▲',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '项目与全局规则',
        plainEn: 'Rules (GEMINI/AGENTS)',
        techZh: '规则指令 (GEMINI.md / AGENTS.md)',
        techEn: 'Rules (GEMINI.md / AGENTS.md)',
    },
    tool_results: {
        key: 'tool_results',
        slotIndex: 4,
        colorVar: 'var(--c4)',
        colorSlot: 'c4',
        mineralNameEn: 'Dusty Terracotta',
        mineralNameZh: '尘陶红',
        patternId: 'acm-pat-bayer',
        dashArray: '8 3 2 3',
        markerGlyph: '◆',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '工具返回结果',
        plainEn: 'Tool Outputs',
        techZh: '工具返回载荷 (Tool Results)',
        techEn: 'Tool Result Payloads',
    },
    tool_calls: {
        key: 'tool_calls',
        slotIndex: 5,
        colorVar: 'var(--c5)',
        colorSlot: 'c5',
        mineralNameEn: 'Slate Teal',
        mineralNameZh: '岩青蓝',
        patternId: 'acm-pat-cross',
        dashArray: '12 3',
        markerGlyph: '▼',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '工具调用与参数',
        plainEn: 'Tool Calls & Args',
        techZh: '工具调用请求 (Tool Calls & Args)',
        techEn: 'Tool Calls & Arguments',
    },
    system: {
        key: 'system',
        slotIndex: 6,
        colorVar: 'var(--c6)',
        colorSlot: 'c6',
        mineralNameEn: 'Stone Gray',
        mineralNameZh: '砾石灰',
        patternId: 'acm-pat-wash',
        dashArray: '4 4',
        markerGlyph: '✚',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '系统与工具底座',
        plainEn: 'System & Tool Schemas',
        techZh: '系统底座与 MCP 工具定义 (System + MCP Schemas)',
        techEn: 'System Base & MCP Tool Schemas',
    },
    thinking: {
        key: 'thinking',
        slotIndex: 7,
        colorVar: 'var(--c7)',
        colorSlot: 'c7',
        mineralNameEn: 'Cool Ash',
        mineralNameZh: '浅雾灰',
        patternId: 'acm-pat-dots',
        dashArray: '1 3',
        markerGlyph: '★',
        defaultProvenance: 'reconciled_estimate',
        plainZh: '思考推理留存',
        plainEn: 'Retained Thinking',
        techZh: '留存思考块 (Retained Thinking)',
        techEn: 'Retained Thinking Blocks',
    },
    free: {
        key: 'free',
        slotIndex: 8,
        colorVar: 'var(--ed-control-border)',
        colorSlot: 'controlBorder',
        mineralNameEn: 'Free Hatch',
        mineralNameZh: '空闲斜纹',
        patternId: 'acm-pat-free',
        dashArray: '3 3',
        markerGlyph: '◌',
        defaultProvenance: 'exact',
        plainZh: '剩余可用空间',
        plainEn: 'Free Space',
        techZh: '剩余窗口余量 (Free Headroom)',
        techEn: 'Free Window Headroom',
    },
};

/** Tool-mix 9-category pattern sequence (`c1..c9` mapped to distinct print textures). */
export const TOOL_CATEGORY_PATTERN_IDS: readonly AcmPatternId[] = [
    'acm-pat-solid',
    'acm-pat-sage',
    'acm-pat-hatch45',
    'acm-pat-bayer',
    'acm-pat-cross',
    'acm-pat-wash',
    'acm-pat-dots',
    'acm-pat-diag-rev',
    'acm-pat-grid',
] as const;

export interface BuildSvgPatternDefsOptions {
    /** Root `<svg>` element id (defaults to `'acmPatternDefs'`). */
    readonly svgId?: string;
    /**
     * When `true` (`unwashedActive`), omits same-hue background wash `<rect>`s
     * inside patterns (useful for stand-alone data-URI SVGs over active grounds).
     * In live webviews, CSS `.acm-pat-wash-bg` handles rest vs active wash suppression.
     */
    readonly unwashed?: boolean;
    /** Optional explicit hex overrides for stand-alone Base64 SVG renderers. */
    readonly resolvedVars?: Readonly<Partial<Record<string, string>>>;
}

function resolvePaintToken(
    cssVarExpr: string,
    resolvedVars?: Readonly<Partial<Record<string, string>>>,
): string {
    if (!resolvedVars) {
        return cssVarExpr;
    }
    const match = /^var\((--[a-z0-9-]+)\)$/i.exec(cssVarExpr.trim());
    if (match && resolvedVars[match[1]]) {
        return resolvedVars[match[1]]!;
    }
    return cssVarExpr;
}

/**
 * Returns the inner `<defs>...</defs>` XML containing all 12 canonical `acm-pat-*`
 * `<pattern>` elements (`ARCHITECTURE_DEV_SPEC.md` §6.4) plus the calendar's
 * low activity dots on a solid ground. Can be inlined inside
 * Shadow DOM `<svg>` roots or wrapped via `buildSvgPatternDefsHtml()`.
 */
export function buildSvgPatternDefsInnerXml(options?: BuildSvgPatternDefsOptions): string {
    const vars = options?.resolvedVars;
    const unwashed = options?.unwashed === true;
    const c = (expr: string): string => resolvePaintToken(expr, vars);
    const washRect = (w: number, h: number, colorExpr: string, opacity: number): string =>
        unwashed
            ? ''
            : `<rect class="acm-pat-wash-bg" width="${w}" height="${h}" fill="${c(colorExpr)}" fill-opacity="${opacity.toFixed(2)}"/>`;

    return `<defs>
    <pattern id="acm-pat-solid" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="4" fill="${c('var(--c1)')}"/>
    </pattern>
    <pattern id="acm-pat-sage" width="6" height="6" patternUnits="userSpaceOnUse">
      ${washRect(6, 6, 'var(--c2)', 0.24)}
      <line x1="0" y1="3" x2="6" y2="3" stroke="${c('var(--c2)')}" stroke-width="1.1"/>
    </pattern>
    <pattern id="acm-pat-hatch45" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      ${washRect(6, 6, 'var(--c3)', 0.20)}
      <line x1="0" y1="0" x2="0" y2="6" stroke="${c('var(--c3)')}" stroke-width="1.2"/>
    </pattern>
    <pattern id="acm-pat-bayer" width="4" height="4" patternUnits="userSpaceOnUse">
      ${washRect(4, 4, 'var(--c4)', 0.20)}
      <rect x="0" y="0" width="1.4" height="1.4" fill="${c('var(--c4)')}"/>
      <rect x="2" y="2" width="1.4" height="1.4" fill="${c('var(--c4)')}"/>
    </pattern>
    <pattern id="acm-pat-cross" width="6" height="6" patternUnits="userSpaceOnUse">
      ${washRect(6, 6, 'var(--c5)', 0.18)}
      <path d="M0 0L6 6M6 0L0 6" stroke="${c('var(--c5)')}" stroke-width="0.95"/>
    </pattern>
    <pattern id="acm-pat-wash" width="5" height="5" patternUnits="userSpaceOnUse">
      ${washRect(5, 5, 'var(--c6)', 0.22)}
      <line x1="2.5" y1="0" x2="2.5" y2="5" stroke="${c('var(--c6)')}" stroke-width="1.0"/>
    </pattern>
    <pattern id="acm-pat-dots" width="6" height="6" patternUnits="userSpaceOnUse">
      ${washRect(6, 6, 'var(--c7)', 0.18)}
      <circle cx="3" cy="3" r="1.15" fill="${c('var(--c7)')}"/>
    </pattern>
    <pattern id="acm-pat-free" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="${c('var(--ed-control-border)')}" stroke-width="1.0"/>
    </pattern>
    <pattern id="acm-pat-warn-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="${c('var(--ed-warn)')}"/>
      <line x1="0" y1="0" x2="0" y2="6" stroke="${c('var(--ed-surface)')}" stroke-width="1.2"/>
    </pattern>
    <pattern id="acm-pat-danger-cross" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="${c('var(--ed-danger)')}"/>
      <path d="M0 0L6 6M6 0L0 6" stroke="${c('var(--ed-surface)')}" stroke-width="1.0"/>
    </pattern>
    <pattern id="acm-pat-diag-rev" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      ${washRect(6, 6, 'var(--c8)', 0.20)}
      <line x1="0" y1="0" x2="0" y2="6" stroke="${c('var(--c8)')}" stroke-width="1.15"/>
    </pattern>
    <pattern id="acm-pat-grid" width="6" height="6" patternUnits="userSpaceOnUse">
      ${washRect(6, 6, 'var(--c9)', 0.18)}
      <path d="M0 3H6M3 0V6" stroke="${c('var(--c9)')}" stroke-width="0.95"/>
    </pattern>
    <pattern id="acm-pat-ochre" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="${c('var(--ed-surface)')}"/>
      <circle cx="3" cy="3" r="1.25" fill="${c('var(--ed-bar)')}"/>
    </pattern>
  </defs>`;
}

/**
 * Renders the hidden document-level `<svg id="acmPatternDefs">` block containing
 * all 12 canonical `acm-pat-*` vector textures.
 */
export function buildSvgPatternDefsHtml(options?: BuildSvgPatternDefsOptions): string {
    const svgId = options?.svgId ?? 'acmPatternDefs';
    return `<svg id="${svgId}" aria-hidden="true" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">\n  ${buildSvgPatternDefsInnerXml(options)}\n</svg>`;
}

export interface RenderPatternSwatchOptions {
    readonly patternId: AcmPatternId;
    readonly fallbackFill: string;
    readonly usePattern: boolean;
    readonly widthPx?: number;
    readonly heightPx?: number;
    readonly className?: string;
}

/**
 * Renders an accessible inline `<svg>` swatch or tile backing `<svg>` using real
 * SVG `fill="url(#acm-pat-*)"` (never invalid CSS `background: url(#acm-pat-*)`).
 */
export function renderPatternSwatchSvgHtml(opts: RenderPatternSwatchOptions): string {
    const w = opts.widthPx ?? 12;
    const h = opts.heightPx ?? 12;
    const cls = opts.className ? ` class="${opts.className}"` : '';
    const fill = opts.usePattern ? `url(#${opts.patternId})` : opts.fallbackFill;
    return `<svg${cls} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><rect width="${w}" height="${h}" rx="2" fill="var(--ed-surface)"/><rect width="${w}" height="${h}" rx="2" fill="${fill}" stroke="var(--ed-border)" stroke-width="1"/></svg>`;
}

/**
 * Renders a full-bleed SVG `<rect>` fill layer inside a compact tile, waffle cell,
 * or progress segment so `+CB` print patterns work identically at wide and `360px`
 * compact viewports (`D09`, `CC-49`).
 */
export function renderPatternOverlaySvgHtml(
    patternId: AcmPatternId,
    fallbackFill: string,
    usePattern: boolean,
    className = 'acm-pat-fill-svg',
): string {
    const fill = usePattern ? `url(#${patternId})` : fallbackFill;
    return `<svg class="${className}" aria-hidden="true" focusable="false" width="100%" height="100%" preserveAspectRatio="none"><rect width="100%" height="100%" fill="${fill}"/></svg>`;
}
