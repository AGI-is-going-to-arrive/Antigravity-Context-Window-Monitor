import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { defaultPaletteProfile, palettePresets, paletteView } from '../src/core/palette-profile';
import { paletteCss, resolvePalette } from '../src/core/palette-resolver';

const scripts = join(__dirname, '..', 'scripts');
const locals = import(join(scripts, 'bundle-locals.mjs'));
const dictionary = import(join(scripts, 'bundle-dictionary.mjs'));
const bundler = import(join(scripts, 'build-bundles.mjs'));
const strict = '"use strict";';

describe('Host local binding compaction', () => {
    it('preserves captures, inferred names, public keys and non-local bindings in strict CJS', async () => {
        const { compactHostLocals } = await locals;
        const core = strict + [
            'const externalValue = 5;',
            'function probe(longInput) {',
            '  const __acmFixed = externalValue + longInput;',
            '  function inner(next = longInput, read = () => longInput) {',
            '    var longInput = 13; return [next, read(), longInput];',
            '  }',
            '  const object = { [longInput](longInput) { return longInput + __acmFixed; } };',
            '  class Record { #value = longInput; [longInput](longInput) { return longInput + this.#value; } }',
            '  const closures = [];',
            '  loop: for (let index = 0; index < 4; ++index) {',
            '    if (index === 2) continue loop;',
            '    closures.push(() => index + longInput);',
            '  }',
            '  const { value: [alias, {keep}] } = {value:[1,{keep:2}]};',
            '  let assigned; ({assigned} = {assigned:3});',
            '  const callable = () => keep; const Named = class {};',
            '  let alternate; alternate ||= function() {};',
            '  function defaults(callback = () => 1) { return callback.name; }',
            '  try { throw 9; } catch (err) { var err = 7;',
            '    return [inner(), object[longInput](1), new Record()[longInput](2),',
            '      closures.map(fn => fn()), {keep, assigned, label:alias}, err,',
            '      callable.name, Named.name, alternate.name, defaults(),',
            '      [typeof require, typeof module, exports === module.exports, typeof __dirname]];',
            '  }',
            '}',
            'module.exports.probe = probe;',
        ].join('\n');
        const tail = '\nprocess.stdout.write(JSON.stringify([externalValue, module.exports.probe(4)]));';
        const execute = (source: string) => execFileSync(process.execPath, ['--input-type=commonjs', '-'],
            { input: source + tail, encoding: 'utf8' });
        const changed = compactHostLocals(core, tail);
        expect(changed).not.toBe(core);
        expect(changed).toContain('const externalValue = 5;');
        expect(changed).toContain('__acmFixed');
        expect(execute(changed)).toBe(execute(core));
        expect(compactHostLocals(core, tail)).toBe(changed);
    });

    it('leaves dynamic scope, static blocks and directly observed function source untouched', async () => {
        const { compactHostLocals } = await locals;
        for (const body of [
            'return eval("captured")',
            'return Function("return 1")()',
            'class Example { static { var counter = captured } } return Example',
            'const fn = () => captured; const alias = fn; return alias["toString"]()',
            'const fn = () => captured; return String(fn)',
            'return Function.prototype.toString.call(probe)',
        ]) {
            const code = strict + 'function probe(captured){' + body + '}';
            expect(compactHostLocals(code)).toBe(code);
        }
        const sloppy = 'function probe(captured){with (captured) {return value}}';
        expect(compactHostLocals(sloppy)).toBe(sloppy);
    });

    it('preserves observable source when a callback passes through another binding', async () => {
        const { compactHostLocals } = await locals;
        const bodies = [
            'function inspect(fn){return fn.toString()} return inspect(() => captured)',
            'const list = [() => captured]; return list[0].toString()',
            'const {fn} = {fn: () => captured}; return fn.toString()',
            'const fn = () => captured, key = "toString"; return fn[key]()',
            'const list = [() => captured]; return String(list[0])',
        ];
        const inputs = bodies.map(body => strict + 'function probe(captured){' + body + '} probe(17)');
        const execute = (code: string): string => runInNewContext(code);
        expect(inputs.map(code => execute(compactHostLocals(code)))).toEqual(inputs.map(execute));
    });

    it.each([
        ['the native method', ''],
        ['a computed arrow assignment', 'list[key] = fn => { seen = String(fn); return []; };'],
        ['a computed function assignment', 'list[key] = map;'],
        ['Object.assign shorthand', 'Object.assign(list, { map });'],
        ['Object.defineProperty', 'Object.defineProperty(list, "map", { value: map });'],
    ])('preserves map callback behavior with %s', async (_label, override) => {
        const { arrayConsumers, compactHostLocals } = await locals;
        const root = mkdtempSync(join(tmpdir(), 'acm-array-callback-'));
        const file = join(root, 'host.ts');
        const callback = 'item => item + captured';
        try {
            // An exported function would already be pinned. Exercise a directly called local.
            const source = strict + [
                'function probe(captured = 5) {',
                '  const list = [1, 2], key = "map"; let seen = "";',
                '  function map() { seen = String(arguments[0]); return []; }',
                override,
                '  const sum = list.map(' + callback + ').reduce((a, b) => a + b, 0);',
                '  return seen || sum;',
                '} probe();',
            ].join('\n');
            writeFileSync(file, source);
            const consumers = arrayConsumers([file]);
            const output = compactHostLocals(source, '', { consumers });
            expect(runInNewContext(output)).toBe(override ? callback : 13);
            expect([...consumers].sort()).toEqual(override ? ['reduce'] : ['map', 'reduce']);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});

// A repeatable mix of reusable words and poorly compressible sequences forces
// both decoder paths without depending on any checked-in distribution files.
function corpus(han: boolean): string[] {
    let state = 25;
    function next() {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state >>> 8;
    }
    const words = Array.from({ length: 400 }, () =>
        Array.from({ length: 12 }, () => String.fromCharCode(97 + next() % 26)).join(''));
    return Array.from({ length: 1000 }, (_, i) =>
        Array.from({ length: 5 }, () => words[next() % words.length]).join(' ')
        + (han ? ' 中展' + String.fromCharCode(0x4e00 + i % 100) + ' a 中文' : ''));
}

function decode(expression: string): string[] {
    const input = 'const rows=' + expression + ';process.stdout.write(JSON.stringify(rows))';
    return JSON.parse(execFileSync(process.execPath, ['--input-type=commonjs', '-'],
        { input, encoding: 'utf8', stdio: 'pipe' }));
}

describe('Emitted host static table decoder', () => {
    it('restores every row, including empty dictionary slots and verbatim ranges with and without Han runs', async () => {
        const { staticTableExpressions } = await dictionary;
        for (const han of [false, true]) {
            const rows = ['\u0080\u0081\u0082·×🌏\x01', '', ...corpus(han),
                '<p>\u0084原样</p>', ':root{--font:"\u0085中文";}', ''];
            const start = rows.length - 3;
            const { encodedExpression, originalExpression } = staticTableExpressions(rows, start, start + 2);
            expect(encodedExpression).toBeTypeOf('string');
            const payload = /Buffer\.from\("([^"]+)","base64"\)/.exec(encodedExpression)![1];
            const bytes = brotliDecompressSync(Buffer.from(payload, 'base64'));
            const [header, runs, body] = bytes.toString().split('\x03');
            expect(header.startsWith('   ')).toBe(true);
            expect(Boolean(runs)).toBe(han);
            expect(body.split('\0').slice(start, start + 2)).toEqual(rows.slice(start, start + 2));
            expect(encodedExpression).toContain('maxOutputLength:' + bytes.length);
            expect(encodedExpression).toContain(createHash('sha256').update(bytes).digest('hex'));
            expect(decode(originalExpression)).toEqual(rows);
            expect(decode(encodedExpression)).toEqual(rows);
        }
    });

    it('uses plain rows when delimiters collide, the first row is verbatim, or coding cannot pay off', async () => {
        const { staticTableExpressions } = await dictionary;
        const rows = corpus(true);
        const reserved = Array.from({ length: 0x2000 - 128 }, (_, i) => String.fromCharCode(128 + i)).join('');
        for (const [data, start, end] of [
            [['a', 'b'], 0, 0],
            [rows, 0, 1],
            [['<p>原样</p>', 'var(--only-css)'], 0, 2],
            [[reserved, ...rows], 0, 0],
            ...['\x02', '\x03', '\x04'].map(c => [[...rows, c], rows.length, rows.length + 1] as const),
        ] as const) {
            const result = staticTableExpressions(data, start, end);
            expect(result.encodedExpression).toBeUndefined();
            expect(decode(result.originalExpression)).toEqual(data);
        }
    });

    it('rejects a recompressed mutation, truncation and excessive decompressed length before returning data', async () => {
        const { staticTableExpressions } = await dictionary;
        const expression: string = staticTableExpressions(corpus(true), 0, 0).encodedExpression;
        const payload = /Buffer\.from\("([^"]+)","base64"\)/.exec(expression)![1];
        const compressed = Buffer.from(payload, 'base64');
        const bytes = brotliDecompressSync(compressed);
        const modified = Buffer.from(bytes);
        modified[0] = modified[0] === 97 ? 98 : 97;
        const withPayload = (data: Buffer) => decode(expression.replace(payload, data.toString('base64')));
        expect(() => withPayload(brotliCompressSync(modified))).toThrow(/Static table checksum mismatch/);
        expect(() => withPayload(compressed.subarray(0, -1))).toThrow(/unexpected end|decompress/i);
        const longer = Buffer.concat([bytes, Buffer.from('!')]);
        expect(() => withPayload(brotliCompressSync(longer))).toThrow(/ERR_BUFFER_TOO_LARGE|maxOutputLength/);
    });
});

function hash(input: string | Buffer): string {
    return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

const staticCss = ':root { --name: "Paper  宣纸 \u0084"; color: var(--ink); }';
const staticHtml = '<pre>  A &amp; B\n  中文🌏</pre><svg><text xml:space="preserve">中  EN</text></svg>';

function rendererFixture(repoRoot: string, text: string) {
    const src = join(repoRoot, 'src');
    const browser = join(src, 'client', 'browser');
    const entry = join(repoRoot, 'app-plugin', 'sidecars', 'context_monitor');
    for (const dir of [browser, join(src, 'app'), join(src, 'core'), entry]) mkdirSync(dir, { recursive: true });
    writeFileSync(join(repoRoot, 'package.json'), '{"version":"2.0.0"}');
    writeFileSync(join(entry, 'main.mjs'), '// fixture launcher\n');
    for (const name of ['webview-requests-tab', 'webview-sessions-data', 'webview-sessions-view',
        'webview-context-history', 'webview-helpers', 'core/currency', 'core/speed-sample', 'i18n-core',
        'core/palette-profile', 'core/palette-resolver']) {
        copyFileSync(join(__dirname, '../src', name + '.ts'), join(src, name + '.ts'));
    }
    writeFileSync(join(src, 'probe.ts'), [
        'import {defaultPaletteProfile, palettePresets, paletteView} from "./core/palette-profile";',
        'import {resolvePalette, paletteCss} from "./core/palette-resolver";',
        'export function probe(){const view=paletteView(defaultPaletteProfile());',
        'return [view,palettePresets,resolvePalette(view,"light"),resolvePalette(view,"dark"),paletteCss(view)]}',
    ].join('\n'));
    writeFileSync(join(browser, 'webview-main.ts'), 'export {probe} from "../../probe";');
    const cdp = join(browser, 'cdp-overlay-main.ts');
    writeFileSync(cdp, 'export function isInsideUnfocusedPane(){return false}');
    writeFileSync(join(src, 'host.ts'), [
        'export {probe} from "./probe";',
        'export {WEBVIEW_CLIENT_BUNDLE as client, CDP_OVERLAY_CLIENT_BUNDLE as overlay}',
        'from "./client/generated/client-bundles.generated";',
        'export const text=' + JSON.stringify(text) + ';',
        'export const styles=' + JSON.stringify(staticCss) + ';',
        'export const markup=' + JSON.stringify(staticHtml) + ';',
    ].join('\n'));
    writeFileSync(join(src, 'extension.ts'), [
        'import {client,text,probe,styles,markup} from "./host";',
        'export function activate(){return [probe(),client,text,styles,markup,""]}',
        'export function deactivate(){} export function getCachedCliUsageDays(){return []}',
    ].join('\n'));
    writeFileSync(join(src, 'app', 'sidecar-server.ts'), [
        'import {client,text,probe,overlay,styles,markup} from "../host";',
        'export function createSidecarHandler(){return [probe(),client,text,overlay,styles,markup,""]}',
        'export function startStandaloneServer(){}',
    ].join('\n'));
    writeFileSync(join(src, 'app', 'sidecar-runtime.ts'), 'export function createSidecarRuntimeProvider(){}');
    return { cdp, entry: join(entry, 'main.mjs'), resolver: join(src, 'core', 'palette-resolver.ts') };
}

describe('Production CJS and the shared palette renderer', () => {
    it('binds the exact decoded clients, shared suffix and final bytes to both host IDs', async () => {
        const { buildClientBundles, buildIdeBundle, buildAppSidecarBundle } = await bundler;
        const repoRoot = realpathSync(mkdtempSync(join(tmpdir(), 'acm-palette-host-')));
        try {
            const text = corpus(true).join('\n');
            const { cdp, entry, resolver } = rendererFixture(repoRoot, text);
            const clients = await buildClientBundles({ repoRoot });
            const app = await buildAppSidecarBundle({ repoRoot });
            const ide = await buildIdeBundle({ repoRoot });
            const webview = readFileSync(join(clients.stageClientDir, 'webview-client.js'), 'utf8').slice(0, -1);
            const overlay = readFileSync(join(clients.stageClientDir, 'cdp-overlay-client.js'), 'utf8').slice(0, -1);
            expect(hash(webview)).toBe(clients.webviewBuildId);
            expect(hash(overlay)).toBe(clients.cdpBuildId);
            const offset = webview.indexOf('\nfunction __acmSharedUi(');
            expect(offset).toBeGreaterThan(0);
            const shared = webview.slice(offset);
            const view = paletteView(defaultPaletteProfile());
            expect(view.base).toBe('pop');
            expect(palettePresets).toHaveLength(36);
            const expected = [view, palettePresets, resolvePalette(view, 'light'), resolvePalette(view, 'dark'), paletteCss(view)];
            expect(runInNewContext(webview + '\n__ACM_WEBVIEW_FACTORY__.probe()')).toEqual(expected);

            const sidecar = readFileSync(app.bundleFile, 'utf8');
            const extension = readFileSync(ide.outFile, 'utf8');
            const idLine = '\nif(typeof module!=="undefined"&&module.exports){module.exports.ACM_BUILD_ID="'
                + ide.buildId + '";module.exports.ACM_VERSION="' + ide.version + '";}\n';
            expect(extension.split(idLine)).toHaveLength(2);
            expect(hash(extension.replace(idLine, ''))).toBe(ide.buildId);
            expect(hash(hash(readFileSync(entry)) + sidecar)).toBe(app.buildId);
            const server = require(app.serverShimFile);
            const runtime = require(app.runtimeShimFile);
            const host = require(ide.outFile);
            expect(runtime.ACM_REAL_PROVIDER).toBe(true);
            expect(runtime.createSidecarRuntimeProvider).toBeTypeOf('function');
            for (const shim of [server, runtime]) {
                expect(shim).toMatchObject({ ACM_BUILD_ID: app.buildId, ACM_VERSION: app.version });
            }
            expect(host).toMatchObject({ ACM_BUILD_ID: ide.buildId, ACM_VERSION: ide.version });
            expect(server.createSidecarHandler()).toEqual([expected, webview, text, overlay, staticCss, staticHtml, '']);
            expect(host.activate()).toEqual([expected, webview, text, staticCss, staticHtml, '']);
            for (const [label, code] of [['app', sidecar], ['ide', extension]]) {
                expect(code.endsWith(shared)).toBe(true);
                expect(code.split('\nfunction __acmSharedUi(')).toHaveLength(2);
                const payload = /Buffer\.from\("([^"]+)","base64"\)/.exec(code)![1];
                const bytes = brotliDecompressSync(Buffer.from(payload, 'base64'));
                expect(code).toContain(createHash('sha256').update(bytes).digest('hex'));
                const encodedRows = bytes.toString().split('\x03')[2].split('\0');
                expect(encodedRows.includes(staticCss)).toBe(false);
                expect(encodedRows.includes(staticHtml)).toBe(false);
                bytes[0] = bytes[0] === 97 ? 98 : 97;
                const badTable = join(repoRoot, label + '-table.cjs');
                writeFileSync(badTable, code.replace(payload, brotliCompressSync(bytes).toString('base64')));
                expect(() => require(badTable)).toThrow(/Static table checksum mismatch/);
                const badTail = join(repoRoot, label + '-tail.cjs');
                writeFileSync(badTail, code + '\n');
                expect(() => require(badTail)).toThrow(/Shared UI checksum mismatch/);
            }

            expect((await buildAppSidecarBundle({ repoRoot })).buildId).toBe(app.buildId);
            expect((await buildIdeBundle({ repoRoot })).buildId).toBe(ide.buildId);
            appendFileSync(resolver, '\nexport const extraPaletteFixture = "changed";');
            await expect(buildIdeBundle({ repoRoot })).rejects.toThrow(/Shared UI and generated WebView differ/);
            appendFileSync(cdp, '\nexport {palettePresets} from "../../core/palette-profile";');
            await expect(buildClientBundles({ repoRoot })).rejects.toThrow(/CDP must consume the projected palette only/);
        } finally {
            rmSync(repoRoot, { recursive: true, force: true });
        }
    });
});
