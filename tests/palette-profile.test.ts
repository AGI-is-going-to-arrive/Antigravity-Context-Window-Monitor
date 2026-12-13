import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    defaultPaletteProfile, exportPaletteFile, mutatePalette, normalizePaletteView, paletteEditableRoles,
    palettePresets, paletteRawColors, paletteView, parsePaletteFile, parsePaletteProfile, parsePaletteView,
    type PaletteItem, type PaletteProfile, type PaletteRole,
} from '../src/core/palette-profile';

const originalRoles = [
    'accent', 'bar', 'bg', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'critical', 'fail', 'focus', 'highlight',
    'ink', 'line', 'meter', 'muted', 'ok', 'pane', 'paper', 'retry', 'selected', 'short', 'soft', 'stripe', 'sub',
    'track', 'unknown', 'warning', 'week',
] as const;
const locked = ['ok', 'retry', 'fail', 'warning', 'critical', 'unknown'] as const;
const draft = { name: '海 Blue_2-三', base: 'neon', light: { meter: '#AABBCC' }, dark: { c2: '#010203' } };
const item: PaletteItem = { id: 'u-12345678', ...draft };
const file = { v: 1, ...draft };
const json = JSON.stringify(file);
const initial = defaultPaletteProfile();
const view = { rev: 0, activeId: 'pop', base: 'pop', light: {}, dark: {} };

it('matches the numbered catalogue and both calibrated 36 × 31 originals, before display correction', () => {
    // SHA-256 of the ordered UTF-8 JSON arrays from the approved B catalogue (2026-12-13).
    // Metadata uses [two-digit number, slug, name, family]. Each colour row uses originalRoles order.
    const digest = (rows: unknown[]) => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
    expect(palettePresets).toHaveLength(36);
    expect(digest(palettePresets.map(p => [String(p.no).padStart(2, '0'), p.id, p.name, p.group])))
        .toBe('4df490e4b4e4beea0ebcc7977266210b033125650973a9a570ddfb79902d2a06');
    const hashes = {
        light: '64995b353f20abb10619f26a0d832515d9c9882db871282cb729c3fc2a411653',
        dark: 'd57be9d734823447ba6da51ee927dfad82e0f35fe9e0ac7a343b19164c96e793',
    };
    expect(Object.isFrozen(palettePresets)).toBe(true);
    for (const mode of ['light', 'dark'] as const) {
        expect(digest(palettePresets.map(p => originalRoles.map(role => p[mode][role])))).toBe(hashes[mode]);
        for (const p of palettePresets) {
            expect(Object.isFrozen(p) && Object.isFrozen(p[mode]), p.id).toBe(true);
            const raw = paletteRawColors({ base: p.id, light: {}, dark: {} }, mode);
            expect(raw).toEqual(p[mode]);
            expect(raw).not.toBe(p[mode]);
            expect(raw).toMatchObject({ inner: raw.meter, ring: raw.meter, outer: raw.short });
        }
    }
});

describe('single palette transfer', () => {
    it('exports only one named draft, normalizes hexadecimal case and replays without identity or preferences', () => {
        const local = { ...item, rev: 42, account: 'private', history: [], themeMode: 'ink', items: [item] };
        const text = exportPaletteFile(local);
        expect(JSON.parse(text)).toEqual(file);
        expect(parsePaletteFile(text)).toEqual(draft);
        expect(parsePaletteFile(json.replace('#AABBCC', '#aAbBcC').replace('海', '\\u6d77'))).toEqual(draft);
        const restored = { ...parsePaletteFile(text)!, id: 'u-87654321' };
        expect(exportPaletteFile(restored)).toBe(text);
        expect(mutatePalette(initial, { op: 'save', item: restored, apply: true })?.items).toEqual([restored]);
        expect(() => exportPaletteFile({ ...item, name: '../private' })).toThrow();
    });

    it('caps the original UTF-8 bytes including whitespace and rejects malformed or ambiguous JSON', () => {
        const atLimit = json + ' '.repeat(8192 - Buffer.byteLength(json));
        expect(parsePaletteFile(atLimit)).toEqual(draft);
        for (const text of [
            atLimit + ' ', '\uFEFF' + json, '', 'null', '{}', '[' + json + ']', json.slice(0, -1), json + json,
            json.replace('"v":1', '"v":2,"v":1'), json.replace('"name":', '"name":"old","name":'),
            json.replace('"meter":', '"meter":"#123456","meter":'),
            json.replace('"c2":', '"\\u00632":"#112233","c2":'), json.replace('"v":1', '"v":1.0'),
            json.replace('"dark":', '"dark":{},"dark":'), '['.repeat(4000) + ']'.repeat(4000),
        ]) {
            expect(parsePaletteFile(text), text.slice(0, 100)).toBeUndefined();
        }
    });

    it('rejects missing fields, metadata, hazardous names and non-literal or malformed colours', () => {
        const reject = (value: unknown) => expect(parsePaletteFile(JSON.stringify(value))).toBeUndefined();
        for (const key of Object.keys(file)) { reject({ ...file, [key]: undefined }); }
        for (const key of ['id', 'items', 'rev', 'activeId', 'path', 'email', 'themeMode', 'script', 'diagnostics',
            '__proto__', 'prototype', 'constructor']) {
            reject({ ...file, [key]: 'extra' });
            reject({ ...file, dark: { [key]: '#123456' } });
        }
        for (const v of [0, 2, '1', null, true]) { reject({ ...file, v }); }
        for (const base of ['missing', 'NEON', 'constructor', item.id, null]) { reject({ ...file, base }); }
        for (const light of [null, 0, false, [], { unknownRole: '#ABCDEF' }]) { reject({ ...file, light }); }
        expect(parsePaletteFile(JSON.stringify({ ...file, name: '青'.repeat(32) }))).toBeDefined();
        for (const name of ['', ' ', '_-', ' A', 'A ', 'A'.repeat(33), 'a\nB', 'x\u202Etxt', 'a\u200Db', '\uD800',
            'x/y', 'C:\\foo', '../x', 'a@b.c', '<script>', 'javascript:alert(1)', '__proto__', 'ＣＯＮＳＴＲＵＣＴＯＲ']) {
            reject({ ...file, name });
        }
        for (const meter of ['#fff', '#11223344', 'AABBCC', '#1122G3', '#123456\n', ' #000000', '#ＡＢＣＤＥＦ',
            'url(x)', '#112233;display:none', null, 123456, { hex: '#112233' }]) {
            reject({ ...file, light: { meter } });
        }
    });

    it('locks the six semantic roles across file, library, mutation and preview boundaries', () => {
        const roles: PaletteRole[] = [...originalRoles, 'ring', 'inner', 'outer'];
        expect([...paletteEditableRoles].sort()).toEqual(roles.filter(r => !locked.some(k => k === r)).sort());
        for (const role of locked) {
            const attack = { ...item, light: { [role]: '#123456' } };
            expect(parsePaletteFile(JSON.stringify({ ...file, light: attack.light }))).toBeUndefined();
            expect(() => exportPaletteFile(attack)).toThrow();
            expect(parsePaletteProfile({ ...initial, items: [attack] })).toBeUndefined();
            expect(mutatePalette(initial, { op: 'save', item: attack, apply: true })).toBeUndefined();
            expect(normalizePaletteView({ ...view, activeId: item.id, light: attack.light })).toEqual(view);
            expect(paletteRawColors(attack, 'light')[role]).toBe(palettePresets[34].light[role]);
        }
    });
});

describe('palette library and active view', () => {
    it('defaults to 02 Pop and drops invalid or over-scoped views in full', () => {
        expect(initial).toEqual({ v: 1, rev: 0, activeId: 'pop', items: [] });
        expect(palettePresets[1]).toMatchObject({ id: 'pop', no: 2, name: '白底彩色' });
        expect(paletteView(initial)).toEqual(view);
        expect(parsePaletteView(view)).toEqual(view);
        for (const value of [null, undefined, [], {}, initial, { ...view, base: 'missing' },
            { ...view, activeId: 'silver' }, { ...view, light: item.light }, { ...view, activeId: item.id, name: item.name },
            { ...view, activeId: item.id, dark: { c2: '#BAD' } }]) {
            expect(parsePaletteView(value)).toBeUndefined();
            expect(normalizePaletteView(value)).toEqual(view);
        }
        for (const rev of [-1, 0.1, NaN, Infinity, '0', Number.MAX_SAFE_INTEGER + 1]) {
            expect(parsePaletteProfile({ ...initial, rev })).toBeUndefined();
            expect(normalizePaletteView({ ...view, rev, activeId: item.id })).toEqual(view);
        }
        expect(mutatePalette({ ...initial, rev: Number.MAX_SAFE_INTEGER }, { op: 'apply', id: 'silver' })).toBeUndefined();
    });

    it('stores only differences, keeping linked roles distinct when switching quota periods', () => {
        const { meter, bg, short } = palettePresets[34].light;
        const light = { bg, meter: '#aabbcc', ring: '#AABBCC', inner: meter, outer: short };
        const parsed = parsePaletteFile(JSON.stringify({ ...file, light }))!;
        expect(parsed.light).toEqual({ meter: '#AABBCC', inner: meter, outer: short });
        expect(paletteRawColors(parsed, 'light', 'week')).toMatchObject({ ring: '#AABBCC', inner: meter, outer: short });
        expect(paletteRawColors(item, 'light', 'week').outer).toBe(palettePresets[34].light.week);
        expect(paletteRawColors(parsed, 'dark').meter).toBe(palettePresets[34].dark.meter);
    });

    it('increments rev once per mutation without touching the confirmed profile or leaking the library', () => {
        const saved = mutatePalette(initial, { op: 'save', item, apply: false })!;
        expect(saved).toEqual({ ...initial, rev: 1, items: [item] });
        const active = mutatePalette(saved, { op: 'apply', id: item.id })!;
        const current = { rev: 2, activeId: item.id, base: item.base, light: item.light, dark: item.dark };
        const preview = paletteView(active);
        expect(preview).toEqual(current);
        expect(normalizePaletteView(preview)).toEqual(current);
        preview.light.meter = '#FFFFFF';
        const renamed = { ...item, name: 'Quartz' };
        const edited = { ...renamed, dark: { bar: '#121212' } };
        for (const invalid of [
            { op: 'delete', id: item.id }, { op: 'delete', id: 'silver' }, { op: 'apply', id: 'missing' },
            { op: 'save', item: edited, apply: true }, { op: 'save', item: { ...item, dark: {} }, apply: false },
            { op: 'apply', id: 'silver', extra: true }, { op: 'save', item, apply: 1 },
        ]) { expect(mutatePalette(active, invalid)).toBeUndefined(); }
        const named = mutatePalette(active, { op: 'save', item: renamed, apply: false })!;
        expect(named).toEqual({ ...active, rev: 3, items: [renamed] });
        const updated = mutatePalette(named, { op: 'save', item: edited, apply: true })!;
        expect(paletteView(updated)).toEqual({ ...current, rev: 4, dark: edited.dark });
        const switched = mutatePalette(updated, { op: 'apply', id: 'silver' })!;
        expect(paletteView(switched)).toEqual({ ...view, rev: 5, activeId: 'silver', base: 'silver' });
        expect(mutatePalette(switched, { op: 'delete', id: item.id })).toEqual({ ...initial, rev: 6, activeId: 'silver' });
        expect(active).toEqual({ v: 1, rev: 2, activeId: item.id, items: [item] });
        expect(saved).toEqual({ v: 1, rev: 1, activeId: 'pop', items: [item] });
    });

    it('rejects prototype chains, hidden data, getters and sparse lists without invoking user code', () => {
        const accessor = { get meter(): string { throw new Error('read getter'); } };
        const inherited = Object.create({ meter: '#000000' });
        const hidden = Object.defineProperty({}, 'path', { value: 'private' });
        for (const light of [accessor, inherited, hidden, { [Symbol('extra')]: true }, JSON.parse('{"__proto__":{}}')]) {
            expect(parsePaletteProfile({ ...initial, items: [{ ...item, light }] })).toBeUndefined();
            expect(mutatePalette(initial, { op: 'save', item: { ...item, light }, apply: true })).toBeUndefined();
        }
        for (const value of [null, [], { ...initial, v: 2 }, { ...initial, items: Array(1) },
            { ...initial, activeId: item.id }, Object.create(initial), { ...initial, items: Object.assign([item], { extra: 1 }) }]) {
            expect(parsePaletteProfile(value)).toBeUndefined();
        }
    });

    it('protects built-ins, unique identities and normalized names at the 32-item boundary', () => {
        const colors = Object.fromEntries(paletteEditableRoles.map(k => [k, '#112233']));
        const items = Array.from({ length: 32 }, (_, i) => ({
            ...item, id: 'u-' + String(i).padStart(40, '0'), name: '蓝'.repeat(30) + String(i).padStart(2, '0'),
            light: colors, dark: colors,
        }));
        const full: PaletteProfile = { ...initial, items };
        expect(Buffer.byteLength(JSON.stringify(full))).toBeLessThanOrEqual(65536);
        expect(parsePaletteProfile(full)?.items).toHaveLength(32);
        expect(parsePaletteProfile({ ...full, items: [...items, item] })).toBeUndefined();
        expect(mutatePalette(full, { op: 'save', item, apply: true })).toBeUndefined();
        for (const id of ['neon', 'u-1234567', 'u-' + 'a'.repeat(41), 'u-1234567A', '__proto__']) {
            expect(mutatePalette(initial, { op: 'save', item: { ...item, id }, apply: true })).toBeUndefined();
        }
        const one = { ...initial, items: [item] };
        expect(parsePaletteProfile({ ...initial, items: [item, { ...item, name: 'Other' }] })).toBeUndefined();
        for (const name of ['NEON', '霓虹', '35 霓虹', '海  Ｂlue_2-三']) {
            expect(mutatePalette(one, { op: 'save', item: { ...item, id: 'u-abcdefgh', name }, apply: false })).toBeUndefined();
        }
    });
});
