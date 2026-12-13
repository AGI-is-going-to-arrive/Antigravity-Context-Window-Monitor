import {
    defaultPaletteProfile, exportPaletteFile, mutatePalette, palettePresets, paletteView,
    parsePaletteFile, parsePaletteProfile,
    type PaletteDraft, type PaletteItem, type PaletteMode, type PaletteMutation, type PalettePreset,
    type PaletteProfile, type PaletteRole, type PaletteView,
} from '../../core/palette-profile';
import { contrastRatio, rawPalette, resolveThemePalette } from '../../core/palette-resolver';
import {
    bands, chip, currentMode, element, modes, periods, projected, row, sample, scenes,
    type Period, type Scene,
} from './palette-editor-preview';

type Choice = PalettePreset | PaletteItem;
type Options = {
    send(message: { type: 'palette'; requestId: string; expectedRev?: number; change?: PaletteMutation }): void;
    preview(draft: PaletteDraft | null): void;
    language(): 'zh' | 'en' | 'both';
    download(json: string): boolean;
};

const roles = {
    highlight: '主读数|Main reading', accent: '操作|Action', soft: '选中底色|Selection', focus: '焦点轮廓|Focus',
    meter: '上下文占用|Context used', short: '5 小时配额|5 h quota', week: '每周配额|Weekly quota', track: '进度轨道|Track',
    ring: '状态条圆环|HUD ring', inner: '内环|Inner ring', outer: '外环|Outer ring',
    bar: '普通柱|Bar', selected: '选中柱|Selected bar',
    c1: '规则与技能|Rules & skills', c2: '工具与结果|Tools & results', c3: '系统提示|System prompt',
    c4: '回复与思考|Replies & thinking', c5: '子助手|Subagents', c6: '插件与外部工具|Plugins & external tools',
    c0: '暂时无法细分|Other', stripe: '未细分斜纹|Hatching',
    ink: '正文文字|Body text', sub: '次要文字|Secondary text', muted: '辅助文字|Muted text',
    bg: '外层底色|Background', paper: '正文底色|Surface', pane: '详情底色|Details', line: '分隔线|Divider',
} satisfies Partial<Record<PaletteRole, string>>;
type Role = keyof typeof roles;
const dataRoles: Role[] = ['accent', 'highlight', 'meter', 'short', 'week', 'bar', 'selected', 'ring', 'inner', 'outer', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
const groups = [...new Set(palettePresets.map(p => p.group))];
const roleGroups: Partial<Record<Role, string>> = {
    highlight: '读数与操作|Readings & actions', meter: '占用与配额|Usage & quotas', ring: '圆环|Rings',
    bar: '请求趋势|Requests', c1: '上下文构成|Context mix', ink: '文字与表面|Text & surfaces',
};
const custom = '我的方案|My palettes';
const saveAs = '另存为副本|Save a copy';
const apply = '应用|Apply';
const cancel = '取消|Cancel';
const discard = '放弃修改|Discard';
const saveApply = '保存并应用|Save & apply';
const invalid = '请检查名称、重名或容量限制。|Check name, duplicates or capacity.';
const failed = '未收到保存确认，草稿已保留。|No confirmation. Draft kept.';
const conflict = '其他面板已更新。刷新后可另存草稿。|Changed elsewhere. Refresh to save a copy.';
const draftOf = (p: Choice): PaletteDraft => 'no' in p ? { base: p.id, light: {}, dark: {} }
    : { base: p.base, light: { ...p.light }, dark: { ...p.dark } };
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');

export function createPaletteEditor(options: Options) {
    let view = paletteView(defaultPaletteProfile());
    let profile: PaletteProfile | undefined;
    let source: Choice = palettePresets.find(p => p.id === view.base)!;
    let draft = draftOf(source);
    let open = false, advanced = false, listOpen = true, exchange = false, stale = false;
    let side = currentMode(), role: Role = 'meter', other: Role = 'short';
    let scene: Scene = 'meter', period: Period = 'short';
    let simulation: 'auto' | PaletteMode = 'auto';
    let family = '', query = '', message = '', error = '', partial = '';
    let invalidHex = false, importing = false, disposed = false;
    let undo: { draft: PaletteDraft; side: PaletteMode; role: Role }[] = [];
    let pending: { requestId: string; change?: PaletteMutation; expected?: PaletteProfile; timer: number } | undefined;
    let trigger: HTMLElement | undefined;
    let prompt: { title: string; confirm: string; value?: string; run(name: string): void; back?: HTMLElement } | undefined;
    let root: HTMLElement | null = null;
    let language = '';
    let colorFrame: number | undefined;
    let paint = (_controlsOnly = false) => {};
    let refreshList = () => {};
    let focus = (_id: string) => {};
    const t = (pair: string) => {
        const [zh, en] = pair.split('|');
        return !en || language === 'zh' ? zh : language === 'en' ? en : en + ' · ' + zh;
    };
    const find = (id: string, library = profile) => palettePresets.find(p => p.id === id) ?? library?.items.find(p => p.id === id);
    const group = (p: Choice) => 'no' in p ? p.group : 'mine';
    const label = (p?: Choice) => !p ? t(custom) : 'no' in p ? String(p.no).padStart(2, '0') + ' ' +
        t(p.name + '|' + p.id[0].toUpperCase() + p.id.slice(1)) : p.name;
    const modified = () => {
        if (!source.id || invalidHex) { return true; }
        const initial = draftOf(source);
        return (Object.keys(roles) as Role[]).some(k =>
            draft.light[k] !== initial.light[k] || draft.dark[k] !== initial.dark[k]);
    };
    // Only the loaded library is a baseline for local edits. A newer projection
    // can arrive before the first read or overtake an automatic refresh.
    const previewing = () => !!profile && (modified() || source.id !== profile.activeId);
    const busy = () => !!pending || importing;

    function cancelColorFrame(): void {
        if (colorFrame !== undefined) { cancelAnimationFrame(colorFrame); colorFrame = undefined; }
    }
    function load(p: Choice): void {
        cancelColorFrame();
        source = p;
        draft = draftOf(p);
        family = group(p);
        query = partial = message = error = '';
        invalidHex = exchange = false;
        undo = [];
        prompt = undefined;
    }
    function updatePreview(): void {
        cancelColorFrame();
        options.preview(open && previewing() ? { base: draft.base, light: { ...draft.light }, dark: { ...draft.dark } } : null);
    }
    function repaint(): void {
        updatePreview();
        paint();
    }
    function restore(): void {
        open = advanced = stale = false;
        listOpen = true;
        load(find(view.activeId) ?? palettePresets.find(p => p.id === view.base)!);
        options.preview(null);
        build();
        focus('toggle');
    }
    function ask(title: string, confirm: string, run: (name: string) => void, value?: string): void {
        prompt = { title, confirm, run, value, back: trigger ?? document.activeElement as HTMLElement };
        error = message = '';
        paint();
        focus(value === undefined ? 'back' : 'name');
    }
    function guard(run: () => void): void {
        if (modified()) { ask('放弃本次调色？|Discard edits?', discard, run); }
        else { run(); }
    }

    function fail(reason: unknown): void {
        if (pending) { clearTimeout(pending.timer); }
        pending = undefined;
        if (reason === 'conflict' || view.rev > (profile?.rev ?? view.rev)) { stale = true; }
        error = stale ? conflict : reason === 'invalid' ? invalid : profile ? failed : '读取失败，请重试。|Could not load. Retry.';
        paint();
        focus(stale || !profile ? 'reload' : prompt?.value !== undefined ? 'name' : prompt ? 'confirm' : 'apply');
    }

    function request(change?: PaletteMutation): void {
        if (busy() || disposed) { return; }
        const expected = change && profile && !stale ? mutatePalette(profile, change) : undefined;
        if (change && !expected) {
            fail(stale ? 'conflict' : 'invalid');
            return;
        }
        message = error = '';
        const requestId = key();
        pending = { requestId, change, expected, timer: window.setTimeout(() => fail('storage'), 12000) };
        paint();
        try {
            options.send({ type: 'palette', requestId, ...(change ? { expectedRev: profile!.rev, change } : {}) });
        } catch { fail('storage'); }
    }

    function receive(result: unknown, latest = view): PaletteView | undefined {
        if (!pending || !result || typeof result !== 'object') { return; }
        const { type, command, requestId, profile: data, error: reason, ok } = result as Record<string, unknown>;
        if ((type ?? command) !== 'paletteResult' || requestId !== pending.requestId) { return; }
        const next = ok !== false && reason === undefined && parsePaletteProfile(data);
        const { timer, change, expected } = pending;
        // Both profiles have canonical field and role order. Confirm the entire
        // mutation, including the active ID, before releasing the draft.
        if (!next || (expected && JSON.stringify(next) !== JSON.stringify(expected))) { fail(reason); return; }
        const projectedView = paletteView(next);
        // A hidden editor can be behind the last confirmed document revision.
        if (next.rev < latest.rev || (next.rev === latest.rev && JSON.stringify(projectedView) !== JSON.stringify(latest))) {
            fail('conflict');
            return;
        }
        const saved = change?.op === 'save' && !change.apply;
        const selected = find(saved ? change.item.id : next.activeId, next);
        if (!selected) { fail('storage'); return; }
        clearTimeout(timer);
        pending = undefined;
        const detached = !change && stale && (previewing() || prompt?.value !== undefined);
        profile = next;
        view = projectedView;
        stale = false;
        if (detached) {
            // A refresh must never turn a draft based on another revision into an overwrite.
            source = { ...draft, id: '', name: prompt?.value || source.name };
            prompt = undefined;
            message = '已刷新，草稿可另存。|Refreshed. Save the draft as a copy.';
        } else {
            load(selected);
            if (change) {
                message = change.op === 'delete' ? '已删除|Deleted' : saved ?
                    (source.id === view.activeId ? '已重命名|Renamed' : '已保存，尚未应用|Saved, not applied') : '已应用|Applied';
                advanced = false;
                listOpen = true;
            }
        }
        error = '';
        build();
        repaint();
        if (document.body.dataset.activeTab === 'settings') {
            focus(detached ? 'save' : change ? 'selected' : 'group');
        }
        return view;
    }

    function sync(confirmed: PaletteView): void {
        if (disposed || confirmed === view || confirmed.rev < view.rev) { return; }
        const preserve = previewing() || prompt || importing;
        view = confirmed;
        if (!root || pending) { return; }
        if (open && profile && profile.rev < view.rev && !stale) {
            if (preserve) { stale = true; error = conflict; }
            else { request(); }
        }
        paint();
    }

    function choose(p: Choice): void {
        if (source.id === p.id && !modified()) { return; }
        guard(() => {
            const [groupBefore, filterBefore] = [family, query];
            load(p);
            family = groupBefore;
            query = filterBefore;
            refreshList();
            repaint();
            focus('selected');
        });
    }

    function record(): void {
        undo.push({ draft, side, role });
        if (undo.length > 48) { undo.shift(); }
        draft = { base: draft.base, light: { ...draft.light }, dark: { ...draft.dark } };
        invalidHex = false;
        message = '';
    }
    function put(k: Role, value: string | undefined, mode = side): void {
        delete draft[mode][k];
        if (value && (k === 'outer' || value !== rawPalette(draft, mode, period)[k])) { draft[mode][k] = value; }
    }
    function setColor(value: string, picking = false): void {
        if (rawPalette(draft, side, period)[role] === value) {
            if (invalidHex) { invalidHex = false; paint(); }
            return;
        }
        record();
        put(role, value);
        // Native pickers can send many values before a frame. Keep edits and
        // controls synchronous, but project only the latest draft onto the page.
        if (picking) {
            colorFrame ??= requestAnimationFrame(repaint);
            paint(true);
        } else { repaint(); }
    }

    function copy(applying: boolean, rename = false): void {
        const caption = rename ? '重命名|Rename' : applying ? saveApply : saveAs;
        ask(caption, rename || applying ? caption : '保存|Save', name => {
            request({ op: 'save', item: { ...draft, id: rename ? source.id : 'u-' + key(), name }, apply: applying });
        }, rename || !source.id ? source.name : source.name.slice(0, 26) + t(' 副本| copy').split(' · ')[0]);
    }
    function saveChange(applying: boolean): void {
        if (applying && !modified()) { request({ op: 'apply', id: source.id }); }
        else if ('no' in source || !source.id) { copy(applying); }
        else {
            const action = applying ? saveApply : '保存|Save';
            ask('覆盖方案？|Replace palette?', action, () => request({
                op: 'save', item: { ...source, ...draft }, apply: applying,
            }));
        }
    }

    async function readFile(file?: File): Promise<void> {
        if (!file || busy()) { return; }
        importing = true;
        error = message = '';
        paint();
        try {
            const imported = file.size <= 8192 && parsePaletteFile(
                new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()));
            if (!imported) { throw Error(); }
            if (disposed) { return; }
            importing = false;
            guard(() => {
                load({ ...imported, id: '' });
                advanced = true;
                listOpen = false;
                message = '已导入草稿，尚未保存。|Draft imported, unsaved.';
                build();
                repaint();
                focus('role');
            });
        } catch {
            error = '请选择有效的单套 UTF-8 JSON（≤8 KiB）。|Choose one valid UTF-8 palette JSON (≤8 KiB).';
        } finally {
            importing = false;
            if (!disposed) { paint(); }
        }
    }

    function build(): void {
        if (!root || disposed) { return; }
        const host = root;
        const btn = (id: string, title: string, run: () => void, cls = '') => {
            const b = element('button', cls, t(title));
            b.type = 'button';
            b.dataset.pe = id;
            // A pointer click on WebKit need not focus a button.
            b.onclick = () => {
                trigger = b;
                try { run(); } finally { trigger = undefined; }
            };
            return b;
        };
        const select = (id: string, title: string, values: Record<string, string>, value: string, change: (v: string) => void) => {
            const el = element('select');
            el.dataset.pe = id;
            el.ariaLabel = t(title);
            let section: HTMLOptGroupElement | undefined;
            for (const [k, v] of Object.entries(values)) {
                const start = values === roles && roleGroups[k as Role];
                if (start) {
                    section = element('optgroup');
                    section.label = t(start);
                    el.append(section);
                }
                (section ?? el).append(new Option(t(v), k));
            }
            el.value = value;
            el.onchange = () => change(el.value);
            return el;
        };
        const input = (type: string, id: string, title: string) => {
            const el = element('input');
            el.type = type;
            el.autocomplete = 'off';
            el.spellcheck = false;
            el.ariaLabel = t(title);
            el.dataset.pe = id;
            return el;
        };
        const pressed = (b: HTMLElement, yes: boolean) => b.setAttribute('aria-pressed', String(yes));
        const expand = (b: HTMLElement, panel: HTMLElement, id: string, yes: boolean) => {
            panel.id = id;
            b.setAttribute('aria-controls', id);
            b.setAttribute('aria-expanded', String(yes));
            panel.hidden = !yes;
        };
        focus = id => {
            const el = host.querySelector<HTMLElement>(id === 'selected' ? '[role=radio][tabindex="0"]' : '[data-pe="' + id + '"]');
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({ block: 'nearest' });
        };
        const status = element('div', 'pe-note');
        status.role = 'status';
        const alert = element('div', 'pe-error');
        alert.role = 'alert';
        const title = btn('toggle', '配色方案|Palette', () => {
            if (open) { guard(restore); }
            else {
                open = true;
                side = currentMode();
                scene = 'meter';
                profile = undefined;
                build();
                request();
            }
        }, 'pe-link');
        const current = element('b', 'pe-fill');
        const swatch = element('span');
        const refresh = btn('reload', '刷新|Refresh', () => request());
        const heading = row(title, current, swatch);
        const body = element('div', 'pe-body');
        host.toggleAttribute('data-open', open);
        expand(title, body, 'paletteWorkspace', open);
        host.replaceChildren(heading, element('div', 'pe-note', t('点选配色预览，再点“应用”。明暗在“主题”中单独设置。|Pick a palette to preview, then select Apply. Set light or dark separately under Theme.')), body);
        const update = () => {
            title.disabled = busy() || !!prompt;
            current.textContent = t('已应用|Applied') + ' · ' + label(profile?.rev === view.rev ? find(view.activeId) :
                palettePresets.find(p => p.id === view.activeId));
            swatch.replaceChildren(bands(rawPalette(view, 'light'), rawPalette(view, 'dark')));
            status.textContent = busy() ? t('处理中…|Working…') : t(message);
            alert.textContent = t(error);
            refresh.hidden = busy() || (!stale && !!profile);
        };
        if (!open || !profile) {
            host.onkeydown = null;
            refreshList = () => {};
            body.append(status, alert, refresh);
            paint = update;
            paint();
            return;
        }

        const panel = element('div', 'pe-controls');
        const tools = element('fieldset');
        const chooser = element('div');
        const editor = element('div');
        const preview = element('div', 'pe-preview');
        const actions = element('div', 'pe-actions');
        const picked = element('b', 'pe-fill');
        const listButton = btn('choose', '选择配色|Choose', () => { listOpen = !listOpen; paint(); }, 'pe-link');
        const defaults = btn('default', '↶ 默认 02|↶ Default 02', () => guard(() => {
            load(find(defaultPaletteProfile().activeId)!);
            listOpen = true;
            build();
            repaint();
            focus('selected');
        }), 'pe-link');
        const list = element('div', 'pe-list');
        list.role = 'radiogroup';
        list.ariaLabel = t('选择配色|Choose a palette');
        const search = input('search', 'search', '搜索所有配色|Search all palettes');
        search.placeholder = t('编号或名称|Number or name');
        search.value = query;
        const groupNames = ['Basics', 'Fresh', 'Cool', 'Warm', 'Muted', 'Vivid'];
        const groupsMenu = Object.fromEntries(groups.map((g, i) => [g, t(g + '|' + groupNames[i]) + ' · ' +
            palettePresets.filter(p => p.group === g).length]));
        const filter = select('group', '配色分组|Palette group', {
            all: t('全部配色|All palettes') + ' · ' + palettePresets.length, ...groupsMenu,
            mine: t(custom) + ' · ' + profile.items.length,
        }, family, value => {
            family = value;
            query = search.value = '';
            refreshList();
        });
        const empty = row(element('span', 'pe-fill'), btn('clear', '清除搜索|Clear search', () => {
            if (!query.trim()) { advanced = true; listOpen = false; paint(); focus('role'); }
            else { query = search.value = ''; refreshList(); search.focus(); }
        }, 'pe-link'));
        refreshList = () => {
            const q = query.trim().toLowerCase();
            const choices = [...palettePresets, ...profile!.items].filter(p => q ?
                [label(p), p.name, group(p), groupsMenu[group(p)], 'no' in p ? p.id : ''].some(v => v?.toLowerCase().includes(q))
                : family === 'all' ? 'no' in p : group(p) === family);
            const target = choices.find(p => p.id === source.id) ?? choices[0];
            list.replaceChildren(...choices.map(p => {
                const b = btn('pick', '', () => choose(p), 'pe-choice');
                const colors = draftOf(p);
                const checked = p.id === source.id;
                b.setAttribute('role', 'radio');
                b.dataset.paletteId = p.id;
                b.setAttribute('aria-checked', String(checked));
                b.tabIndex = p === target ? 0 : -1;
                b.append(element('span', 'pe-fill', label(p)), bands(rawPalette(colors, 'light'), rawPalette(colors, 'dark')),
                    element('span', 'pe-check', checked ? '✓' : ''));
                return b;
            }));
            empty.hidden = choices.length > 0;
            host.toggleAttribute('data-long', listOpen && choices.length > 12);
            empty.firstElementChild!.textContent = t(q ? '没有匹配的配色|No matches' : '暂无自定义方案|No saved palettes');
            empty.lastElementChild!.textContent = t(q ? '清除搜索|Clear search' : '从当前配色编辑|Edit current');
        };
        search.oninput = () => { query = search.value; refreshList(); };
        list.onkeydown = e => {
            const buttons = Array.from(list.children) as HTMLButtonElement[];
            const index = buttons.indexOf(e.target as HTMLButtonElement);
            const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 1, ArrowUp: -1, Home: -index, End: buttons.length - index - 1 };
            if (index < 0 || !Object.hasOwn(step, e.key)) { return; }
            e.preventDefault();
            buttons[(index + step[e.key as keyof typeof step] + buttons.length) % buttons.length].click();
        };
        const filters = row(filter, search);
        filters.classList.add('pe-split');
        chooser.append(filters, list, empty);
        refreshList();

        const changeSide = (next: PaletteMode) => {
            side = next;
            invalidHex = false;
            paint();
        };
        const edit = btn('edit', '专业编辑|Advanced', () => {
            advanced = !advanced;
            listOpen = !advanced;
            if (!advanced) { side = currentMode(); }
            paint();
            focus(advanced ? 'role' : 'choose');
        }, 'pe-link');
        const safety = element('span', 'pe-note');
        const light = btn('light', '编辑浅色|Edit light', () => changeSide('light'));
        const dark = btn('dark', '编辑深色|Edit dark', () => changeSide('dark'));
        const undoButton = btn('undo', '↶ 撤销|↶ Undo', () => {
            if (invalidHex) { invalidHex = false; }
            else if (undo.length) { ({ draft, side, role } = undo.pop()!); }
            repaint();
        }, 'pe-link');
        const roleMenu = select('role', '编辑颜色|Edit color', roles, role, value => {
            role = value as Role;
            invalidHex = false;
            paint();
        });
        roleMenu.className = 'pe-fill';
        const swap = btn('exchange', '⇄ 互换|⇄ Swap', () => {
            exchange = !exchange;
            if (exchange && role === other) { other = role === 'short' ? 'week' : 'short'; }
            paint();
            if (exchange) { focus('other'); }
        });
        const picker = input('color', 'picker', '选择颜色|Pick color');
        const hex = input('text', 'hex', 'HEX 色值|HEX value');
        hex.className = 'pe-fill';
        hex.onfocus = () => hex.scrollIntoView({ block: 'nearest' });
        hex.setAttribute('aria-describedby', 'paletteRatio');
        picker.oninput = () => setColor(picker.value.toUpperCase(), true);
        picker.onchange = () => {
            setColor(picker.value.toUpperCase());
            if (colorFrame !== undefined) { repaint(); }
        };
        hex.oninput = () => {
            partial = hex.value;
            const value = partial.trim().toUpperCase().replace(/^#?/, '#');
            if (!/^#[0-9A-F]{6}$/.test(value)) { invalidHex = true; paint(); }
            else { setColor(value); }
        };
        hex.onblur = () => { if (!invalidHex) { hex.value = rawPalette(draft, side, period)[role]; } };
        const reset = btn('one', '还原此项|Reset color', () => {
            record();
            put(role, draftOf(source)[side][role]);
            repaint();
        }, 'pe-link');
        const chips = element('div', 'pe-chips');
        chips.role = 'group';
        chips.ariaLabel = t('推荐色样|Suggested colors');
        for (const i of [0, 4, 9, 18, 2, 26, 10, 16, 14, 13, 20, 34]) {
            const b = btn('chip', '', () => setColor(b.value));
            b.append(chip(''));
            chips.append(b);
            b.dataset.index = String(i);
        }
        const ratio = element('div', 'pe-note');
        ratio.id = 'paletteRatio';
        ratio.role = 'status';
        const use = btn('correct', '采用生效色|Use shown color', () => setColor(projected(draft, side, period).colors[role]), 'pe-link');
        const exchangeBox = element('div', 'pe-well');
        const swapMenu = select('other', '互换目标|Swap with', roles, other, value => { other = value as Role; paint(); });
        swapMenu.className = 'pe-fill';
        const pair = btn('swap', '确认互换|Swap colors', () => {
            const raw = rawPalette(draft, side, period);
            record();
            put(role, raw[other]);
            put(other, raw[role]);
            repaint();
        });
        const both = btn('both', '互换浅深数据色|Swap light & dark data colors', () => {
            const { light: a, dark: b } = draft;
            const l = rawPalette(draft, 'light', period), d = rawPalette(draft, 'dark', period);
            record();
            for (const k of dataRoles) {
                const linked = k === 'ring' || k === 'inner' || k === 'outer';
                put(k, linked ? b[k] : d[k], 'light');
                put(k, linked ? a[k] : l[k], 'dark');
            }
            repaint();
        }, 'pe-link');
        const changes = element('div', 'pe-note');
        exchangeBox.append(row(swapMenu, pair), changes, both);
        const all = btn('reset', '整套还原|Reset both', () => {
            record();
            draft = draftOf(source);
            repaint();
        }, 'pe-link');
        const hcLabel = '高对比预览|High contrast preview';
        const hcMenu = select('hc', hcLabel, {
            auto: '跟随系统|Follow system', light: '模拟高对比浅色|Simulate light high contrast', dark: '模拟高对比深色|Simulate dark high contrast',
        }, simulation, value => {
            simulation = value === 'light' || value === 'dark' ? value : 'auto';
            paint();
        });
        const hcTitle = element('label', '', t(hcLabel));
        hcTitle.htmlFor = hcMenu.id = 'paletteHighContrast';
        hcMenu.setAttribute('aria-describedby', 'palettePreviewStatus');
        editor.append(row(light, dark, undoButton), row(roleMenu, swap), row(picker, hex, reset), chips,
            ratio, use, exchangeBox, row(all, element('span', 'pe-note', t('状态与告警色受保护|Status and alert colors are locked'))),
            row(hcTitle, hcMenu));

        const rename = btn('rename', '重命名|Rename', () => copy(false, true), 'pe-link');
        const remove = btn('delete', '删除方案|Delete', () => ask('删除此方案？|Delete this palette?', '删除|Delete',
            () => request({ op: 'delete', id: source.id })), 'pe-link pe-error');
        const duplicate = btn('copy', saveAs, () => copy(false), 'pe-link');
        const save = btn('save', '保存|Save', () => saveChange(false), 'pe-link');
        const file = input('file', 'file', '导入方案|Import palette');
        file.hidden = true;
        file.accept = '.json,application/json';
        file.onchange = () => {
            const selected = file.files?.length === 1 ? file.files[0] : undefined;
            file.value = '';
            void readFile(selected);
        };
        const exportButton = btn('export', '导出|Export', () => {
            let ok = false;
            try {
                ok = options.download(exportPaletteFile({ ...draft, name: source.name, id: source.id }));
            } catch { /* host unavailable */ }
            message = ok ? '已请求导出|Export requested' : '';
            error = ok ? '' : '无法导出|Export unavailable';
            paint();
        }, 'pe-link');
        const mine = element('div', 'pe-note');
        tools.append(row(listButton, picked, defaults), chooser, row(edit, safety), editor,
            row(save, duplicate, rename, remove, btn('import', '导入|Import', () => file.click(), 'pe-link'), file, exportButton), mine);

        const question = element('div', 'pe-well');
        const name = input('text', 'name', '方案名称|Palette name');
        name.maxLength = 32;
        name.oninput = () => {
            if (prompt) { prompt.value = name.value; }
            if (!stale) { error = ''; alert.textContent = ''; }
        };
        const closePrompt = () => {
            const back = prompt?.back;
            prompt = undefined;
            if (!stale) { error = ''; }
            paint();
            if (back?.isConnected && back !== document.body) {
                back.focus({ preventScroll: true });
                back.scrollIntoView({ block: 'nearest' });
            } else { focus('edit'); }
        };
        const back = btn('back', '返回|Back', closePrompt);
        const confirm = btn('confirm', '', () => prompt?.run(prompt.value ?? ''), 'pe-primary');
        name.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); confirm.click(); } };
        const caption = element('b');
        const hint = element('div', 'pe-note', t('1–32 字，字母、数字、空格、_ 或 -|1–32 letters, numbers, spaces, _ or -'));
        question.append(caption, name, hint, row(back, confirm));
        const state = element('span', 'pe-fill');
        state.role = 'status';
        const cancelButton = btn('cancel', cancel, () => guard(restore));
        const applyButton = btn('apply', apply, () => saveChange(true), 'pe-primary');
        actions.append(row(state, cancelButton, applyButton));

        const sceneMenu = select('scene', '上下文状态|Context status', scenes, scene, v => { scene = v as Scene; paint(); });
        const zoom = element('dialog', 'pe-zoom');
        zoom.ariaLabel = t('配色预览|Palette preview');
        const comparison = element('div', 'pe-compare');
        const close = btn('close', '关闭|Close', () => zoom.close());
        const zoomTitle = element('b', 'pe-fill');
        zoom.append(row(zoomTitle, close), comparison);
        const enlarge = btn('zoom', '放大|Expand', () => {
            zoom.showModal();
            paint();
        }, 'pe-link');
        enlarge.setAttribute('aria-haspopup', 'dialog');
        const ground = element('span', 'pe-fill');
        const stage = element('div');
        const short = btn('short', periods.short, () => { period = 'short'; paint(); });
        const week = btn('week', periods.week, () => { period = 'week'; paint(); });
        const periodRow = row(element('span', 'pe-fill', t('双环外环周期|Outer ring')), short, week);
        periodRow.classList.add('pe-period');
        const horizon = select('period', '双环外环周期|Outer ring', periods, period, v => { period = v as Period; paint(); });
        close.before(horizon);
        const top = row(element('b', '', t('实时预览|Live preview')), ground, sceneMenu, enlarge);
        const notice = element('div', 'pe-note');
        notice.id = 'palettePreviewStatus';
        notice.dataset.pe = 'hcStatus';
        notice.role = 'status';
        preview.append(top, notice, stage, periodRow);
        panel.append(tools, question, alert, refresh, status, actions);
        body.append(preview, panel, zoom);
        host.onkeydown = e => {
            if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || zoom.open || !open) { return; }
            e.stopPropagation();
            e.preventDefault();
            if (busy()) { return; }
            if (prompt) { closePrompt(); }
            else if (exchange) { exchange = false; paint(); focus('exchange'); }
            else if (e.target === search && query) { query = search.value = ''; refreshList(); }
            else { guard(restore); }
        };

        paint = (controlsOnly = false) => {
            if (!controlsOnly) {
                if (colorFrame !== undefined) { updatePreview(); }
                update();
            }
            tools.disabled = busy();
            tools.inert = !!prompt;
            const modifiedNow = modified(), live = source.id === view.activeId;
            const personal = 'base' in source && !!source.id;
            const raw = rawPalette(draft, side, period);
            const { colors, theme, hc, pattern } = projected(draft, side, period);
            const value = raw[role], shown = colors[role];
            const corrected = value !== shown;
            const lock = busy() || stale || invalidHex;
            picked.textContent = label(source) + (modifiedNow ? ' · ' + t('已修改|Edited') : '');
            expand(listButton, chooser, 'paletteChoices', listOpen);
            host.toggleAttribute('data-long', listOpen && list.childElementCount > 12);
            expand(edit, editor, 'paletteAdvanced', advanced);
            expand(swap, exchangeBox, 'paletteSwap', exchange);
            pressed(light, side === 'light');
            pressed(dark, side === 'dark');
            pressed(short, period === 'short');
            pressed(week, period === 'week');
            horizon.value = period;
            undoButton.disabled = !undo.length && !invalidHex;
            swapMenu.value = other;
            roleMenu.value = role;
            pair.disabled = other === role || invalidHex;
            both.disabled = invalidHex;
            changes.replaceChildren(t(roles[role]) + ' ' + value + ' ⇄ ' + raw[other] + ' ' + t(roles[other]));
            picker.value = value;
            if (document.activeElement !== hex) { hex.value = invalidHex ? partial : value; }
            hex.setAttribute('aria-invalid', String(invalidHex));
            for (const el of Array.from(chips.children) as HTMLButtonElement[]) {
                const shade = palettePresets[Number(el.dataset.index)][side][role];
                el.value = shade;
                el.ariaLabel = t('使用|Use') + ' ' + shade;
                pressed(el, shade === value);
                (el.firstChild as HTMLElement).style.backgroundColor = shade;
            }
            safety.textContent = t(invalidHex ? '色值无效|Invalid HEX' : '✓ 对比度保护|Auto contrast');
            const against = (['bg', 'paper', 'pane', 'soft'] as Role[]).includes(role) ? 'ink' :
                (['meter', 'short', 'week', 'ring', 'inner', 'outer'] as Role[]).includes(role) ? 'track' :
                    role === 'stripe' ? 'c0' : 'paper';
            const contrast = (p: typeof colors) => contrastRatio(p[role], p[against]).toFixed(3) + '∶1';
            ratio.replaceChildren(t(roles[role]) + ' / ' + t(roles[against]) + ' · ',
                t('原值|Raw') + ' ', chip(value), ' ' + value + ' ' + contrast(raw) + ' → ',
                t('生效|Shown') + ' ', chip(shown), ' ' + shown + ' ' + contrast(colors));
            if (invalidHex) { ratio.prepend(t('请用 #RRGGBB，保留上次预览。|Use #RRGGBB. Last preview kept.')); }
            use.hidden = !corrected || hc || theme === 'paper' || theme === 'ink' || pattern && /^c[1-6]$/.test(role);
            use.disabled = invalidHex;
            rename.hidden = remove.hidden = !personal;
            rename.disabled = remove.disabled = lock || modifiedNow;
            remove.disabled ||= live;
            save.hidden = personal && live;
            save.disabled = lock || !modifiedNow && personal;
            save.textContent = t(personal ? '保存|Save' : '保存为我的方案|Save to my palettes');
            duplicate.hidden = !personal;
            duplicate.disabled = lock;
            exportButton.disabled = invalidHex;
            mine.textContent = t(custom) + ' ' + profile!.items.length + '/32' + (personal && live ?
                ' · ' + t('删除前请先应用其他方案|Switch palettes before deleting') : '');
            question.hidden = !prompt;
            if (prompt) {
                caption.textContent = t(prompt.title) + ' · ' + label(source);
                name.hidden = hint.hidden = prompt.value === undefined;
                if (name.value !== (prompt.value ?? '')) { name.value = prompt.value ?? ''; }
                confirm.textContent = t(prompt.confirm);
                confirm.disabled = busy() || stale && prompt.confirm !== discard;
                name.disabled = back.disabled = busy();
            }
            actions.hidden = !!prompt;
            cancelButton.disabled = busy();
            applyButton.disabled = lock || !previewing();
            applyButton.textContent = t(modifiedNow ? saveApply : apply);
            state.textContent = t(invalidHex ? '色值无效|Invalid HEX' : previewing() ? '预览中 · 未应用|Preview · not applied' : '已应用|Applied');
            if (controlsOnly) { return; }
            // Keep simulation out of draft colors, contrast correction and the document preview.
            if (!advanced) { simulation = 'auto'; }
            hcMenu.disabled = hc;
            hcMenu.value = hc ? 'auto' : simulation;
            const contrastMode = hc ? currentMode() : simulation;
            const sampleColors = !hc && contrastMode !== 'auto' ? resolveThemePalette(draft,
                contrastMode === 'dark' ? 'hc-dark' : 'hc-light', pattern, period) : colors;
            const editing = t(side === 'light' ? '正在编辑浅色稿|Editing light draft' : '正在编辑深色稿|Editing dark draft');
            const high = contrastMode !== 'auto';
            ground.textContent = high ? t(modes[contrastMode]) : t(modes[side]) +
                (theme === 'paper' ? ' · ' + t('宣纸|Paper') : theme === 'ink' ? ' · ' + t('松烟|Ink') : '');
            const note = high
                ? (hc ? t('系统高对比优先|System high contrast') + ' · ' + t(modes[contrastMode])
                    : t(contrastMode === 'light' ? '模拟高对比浅色|Simulated light high contrast' : '模拟高对比深色|Simulated dark high contrast')) +
                    (advanced ? ' · ' + editing : '')
                : advanced && side !== currentMode() ? t('面板|Panel') + ' ' + t(modes[currentMode()]) + ' · ' + editing : '';
            if (notice.textContent !== note) { notice.textContent = note; }
            stage.replaceChildren(sample(t, sampleColors, scene, period, pattern, host.clientWidth >= 816));
            if (advanced) {
                const active = row(chip(shown), element('span', 'pe-fill', t(modes[side]) + ' · ' + t(roles[role])), shown);
                stage.append(active);
            }
            if (zoom.open) {
                zoomTitle.textContent = high ? note : t('浅深对照|Light & dark');
                if (high) {
                    comparison.replaceChildren(sample(t, sampleColors, scene, period, pattern, true));
                } else {
                    comparison.replaceChildren(...(['light', 'dark'] as const).map(mode => {
                        const full = sample(t, projected(draft, mode, period).colors, scene, period, pattern, true);
                        full.prepend(element('b', '', t(modes[mode])));
                        return full;
                    }));
                }
            }
        };
        paint();
    }

    const observer = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(() => {
        if (!advanced) { side = currentMode(); }
        mount();
        paint();
    });
    let wide = false, frame = 0;
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
        const next = (root?.clientWidth ?? 0) >= 816;
        if (next !== wide) {
            wide = next;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => paint());
        }
    });
    function mount(): void {
        const node = document.getElementById('paletteEditor');
        if (!node || disposed) { return; }
        const lang = options.language();
        const compact = document.body.dataset.viewLang;
        const next = lang === 'both' && (compact === 'zh' || compact === 'en') ? compact : lang;
        if (node !== root || language !== next) {
            language = next;
            root = node;
            size?.disconnect();
            size?.observe(node);
            observer?.observe(document.body, { attributes: true, attributeFilter: ['data-acm-theme', 'data-a11y-pattern', 'data-view-lang', 'data-lang'] });
            build();
        }
    }

    return {
        mount, sync, receive,
        // A language change may replace the whole document, including unfinished input.
        get hasDraft() { return open && (previewing() || !!prompt || importing || !!pending?.change); },
        dispose() {
            disposed = true;
            cancelColorFrame();
            if (pending) { clearTimeout(pending.timer); }
            pending = undefined;
            observer?.disconnect();
            size?.disconnect();
            if (frame) { cancelAnimationFrame(frame); }
            if (root) { root.onkeydown = null; root.replaceChildren(); }
            root = null;
        },
    };
}
