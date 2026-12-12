import type { PaletteColors, PaletteDraft, PaletteMode, PaletteRole } from '../../core/palette-profile';
import { contrastRatio, resolveThemePalette } from '../../core/palette-resolver';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
    const el = document.createElement(tag);
    if (cls) { el.className = cls; }
    if (text) { el.textContent = text; }
    return el;
}

export function row(...children: (Node | string)[]) {
    const el = element('div', 'pe-row');
    el.append(...children);
    return el;
}

export function chip(color: string) {
    const swatch = element('i');
    swatch.style.backgroundColor = color;
    return swatch;
}

export function bands(light: PaletteColors, dark: PaletteColors) {
    const pair = element('span', 'pe-bands');
    pair.ariaHidden = 'true';
    for (const p of [light, dark]) {
        const band = element('span');
        band.style.backgroundColor = p.paper;
        band.append(...[p.highlight, p.meter, p.short, p.week, p.bar].map(chip));
        pair.append(band);
    }
    return pair;
}

export type Scene = 'meter' | 'warning' | 'critical' | 'unknown';
export type Period = 'short' | 'week';
export const scenes = { meter: '正常|Normal', warning: '预警|Warning', critical: '接近上限|Near limit', unknown: '暂无数据|No data' };
export const periods = { short: '5 小时|5 h', week: '每周|Weekly' };
export const modes = { light: '浅色|Light', dark: '深色|Dark' };

export function currentMode(): PaletteMode {
    return /dark|ink/.test(document.body.dataset.acmTheme || '') ? 'dark' : 'light';
}

export function projected(draft: PaletteDraft, side: PaletteMode, period: Period) {
    const { acmTheme, a11yPattern } = document.body.dataset;
    const hc = acmTheme === 'hc-dark' || acmTheme === 'hc-light';
    const theme = hc ? acmTheme : acmTheme === 'paper' || acmTheme === 'ink' ? side === 'light' ? 'paper' : 'ink' : side;
    const pattern = a11yPattern === 'true';
    return { colors: resolveThemePalette(draft, theme, pattern, period), hc, pattern, theme };
}

// Synthetic readings only. Bars show quota left, the outer ring shows quota used.
export function sample(
    t: (s: string) => string, p: PaletteColors, scene: Scene, period: Period, pattern: boolean, expanded = false,
) {
    const box = element('div', 'pe-sample' + (expanded ? ' pe-large' : ''));
    box.style.backgroundColor = p.paper;
    box.style.color = p.ink;
    box.style.setProperty('--pe-line', p.line);
    const pc = { meter: 48, warning: 84, critical: 96, unknown: 0 }[scene];
    const pct = pc ? pc + '%' : '—';
    const quota = period === 'short' ? 16 : 63;
    const number = (n: number) => pc ? (n * 5120).toLocaleString('en-US') : '—';
    const strong = (s: string, color = p.ink) => {
        const b = element('b', '', s);
        b.style.color = contrastRatio(color, p.paper) >= 4.5 ? color : p.ink;
        return b;
    };
    const track = (color: string, n: number, tick: number) => {
        const bar = element('div', 'pe-track pe-fill');
        bar.style.backgroundColor = p.track;
        const fill = chip(color);
        fill.style.width = n + '%';
        bar.append(fill);
        if (expanded && n) {
            const mark = chip(p.ink);
            mark.style.left = tick + '%';
            bar.append(mark);
        }
        return bar;
    };
    const ring = element('div', 'pe-ring', pct);
    ring.role = 'img';
    const used = t('已用|Used');
    const outer = t(periods[period]) + ' ' + used + ' ' + quota + '%';
    ring.ariaLabel = t('内环|Inner') + ' ' + used + ' ' + pct + ' · ' + t('外环|Outer') + ' ' + outer;
    const inner = scene === 'meter' ? p.inner : p[scene];
    for (const [color, n] of [[p.outer, quota], [inner, pc]] as const) {
        const arc = element('i');
        arc.style.background = 'conic-gradient(' + color + ' ' + n + '%, ' + p.track + ' 0)';
        ring.append(arc);
    }
    // Warning/critical are graphical fills. Print themes have separate text colors.
    const status = strong(t(scenes[scene]), { meter: p.ok, warning: p.retry, critical: p.fail, unknown: p.unknown }[scene]);
    const remaining = strong(number(100 - pc), p.highlight);
    const reading = row(expanded || scene === 'meter' ? t('还可用|Left') : status, remaining, t('词元|tokens'));
    reading.classList.add('pe-read');
    const main = element('div', 'pe-fill');
    main.append(reading, track(p[scene], pc, 39));
    const bars = row();
    bars.classList.add('pe-bars');
    if (expanded) {
        for (let i = 0; i < 5; i++) { bars.append(element('span', '', '–')); }
    }
    for (const [n, color] of [[2, p.bar], [1, p.selected]] as const) {
        const bar = chip(color);
        bar.style.height = n * (expanded ? 30 : 14) + 'px';
        if (expanded) { bar.append(element('span', '', String(n))); }
        bars.append(bar);
    }
    const quotas = row();
    quotas.classList.add('pe-quotas');
    for (const key of ['short', 'week'] as const) {
        const n = key === 'short' ? 84 : 37;
        const line = row(t(periods[key]), track(p[key], n, key === 'short' ? 60 : 57), strong(n + '%'));
        line.classList.add('pe-fill');
        quotas.append(line);
    }
    const hero = row(ring, main, bars);
    hero.classList.add('pe-hero');
    if (!expanded) {
        box.append(hero, quotas);
        return box;
    }
    const chart = element('div', 'pe-fill');
    chart.append(strong(t('最近一周|Last week')), row(element('b', 'pe-count', '3'), t('次请求|requests')),
        row(strong(t('失败 1|1 failed'), p.fail), strong(t('重试后成功 1|1 retried'), p.retry)), bars);
    const breakdown = element('div', 'pe-fill');
    breakdown.append(strong(t('剩余配额|Quota left')), quotas);
    const footer = row(ring);
    footer.classList.add('pe-foot');
    const parts = element('div', 'pe-parts pe-fill');
    parts.ariaLabel = t('上下文构成|Context mix');
    parts.role = 'img';
    if (pc) {
        [8, 12, 32, 16, 19, 7, 6].forEach((width, i) => {
            const part = chip(p[('c' + i) as PaletteRole]);
            part.style.width = width + '%';
            if (!i || pattern) {
                part.style.backgroundImage = 'repeating-linear-gradient(' + (i * 30 + 30) + 'deg,transparent 0 3px,' + (i ? p.paper : p.stripe) + ' 3px 4px)';
            }
            parts.append(part);
        });
    } else { parts.append('—'); }
    const hud = chip(scene === 'meter' ? p.ring : p[scene]);
    hud.className = 'pe-dot';
    const details = element('div');
    details.append(row(hud, used + ' ' + pct), outer);
    const mix = element('div', 'pe-fill');
    mix.append(strong(t('上下文构成|Context mix')), parts);
    footer.append(details, mix);
    main.append(row(used + ' ' + number(pc) + ' · ' + pct, element('span', '', t('参考线|Limit') + ' 512,000')));
    const badge = row(t('主会话|Main session'), element('span', '', t('示例数据|Sample data')));
    badge.style.backgroundColor = p.pane;
    badge.style.padding = '6px 9px';
    const columns = row(chart, breakdown);
    columns.classList.add('pe-columns');
    box.append(row(strong(t('会话|Session') + ' #5AB002'), status),
        main, badge, columns, footer);
    return box;
}
