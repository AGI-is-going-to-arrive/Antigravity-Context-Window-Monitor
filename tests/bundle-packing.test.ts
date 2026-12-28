import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const scripts = join(__dirname, '..', 'scripts');
const bundler = import(join(scripts, 'build-bundles.mjs'));
const packager = import(join(scripts, 'package-app-plugin.mjs'));

function runFixture(source: string): string {
    return execFileSync(process.execPath, ['--input-type=commonjs', '-'], {
        input: source,
        encoding: 'utf8',
    });
}

describe('Production static text packing', () => {
    it('uses a single static renderer, keeps host and client locales live and rejects changed bytes', async () => {
        const { buildClientBundles, buildIdeBundle } = await bundler;
        const repoRoot = realpathSync(mkdtempSync(join(tmpdir(), 'acm-renderer-')));
        const src = join(repoRoot, 'src');
        const browser = join(src, 'client', 'browser');
        try {
            mkdirSync(browser, { recursive: true });
            mkdirSync(join(src, 'core'));
            writeFileSync(join(repoRoot, 'package.json'), '{"version":"2.0.0"}');
            for (const file of ['webview-requests-tab', 'webview-sessions-data', 'webview-sessions-view',
                'webview-context-history', 'webview-helpers', 'core/currency', 'core/speed-sample', 'i18n-core']) {
                copyFileSync(join(__dirname, '../src', file + '.ts'), join(src, file + '.ts'));
            }
            const ui = [
                'import { setLanguageInMemory } from "./i18n-core";',
                'import { formatSpeedUnitLabel } from "./webview-requests-tab";',
                'export function label(lang) { setLanguageInMemory(lang); return formatSpeedUnitLabel(); }',
            ].join('\n');
            writeFileSync(join(src, 'labels.ts'), ui);
            writeFileSync(join(browser, 'webview-main.ts'), 'export { label } from "../../labels";');
            writeFileSync(join(browser, 'cdp-overlay-main.ts'), 'export function isInsideUnfocusedPane() { return false; }');
            writeFileSync(join(src, 'extension.ts'), [
                'export { label as getCachedCliUsageDays } from "./labels";',
                'import { WEBVIEW_CLIENT_BUNDLE } from "./client/generated/client-bundles.generated";',
                'export function activate() { return WEBVIEW_CLIENT_BUNDLE; }',
                'export function deactivate() {}',
            ].join('\n'));
            const { stageClientDir } = await buildClientBundles({ repoRoot });
            const { outFile } = await buildIdeBundle({ repoRoot });
            const client = readFileSync(join(stageClientDir, 'webview-client.js'), 'utf8').trimEnd();
            const host = require(outFile);
            expect(host.activate()).toBe(client);
            expect(host.getCachedCliUsageDays('zh')).toBe('词元/秒');
            expect(host.getCachedCliUsageDays('en')).toBe('tok/s');
            expect(runFixture(client + '\nprocess.stdout.write(__ACM_WEBVIEW_FACTORY__.label("zh"))')).toBe('词元/秒');
            const tampered = join(repoRoot, 'modified.cjs');
            writeFileSync(tampered, readFileSync(outFile, 'utf8') + '\n');
            expect(() => require(tampered)).toThrow(/Shared UI checksum mismatch/);
        } finally {
            rmSync(repoRoot, { recursive: true, force: true });
        }
    });

    it('retains the IDE lifecycle and distribution probe without rooting test-only exports', async () => {
        const { buildIdeBundle } = await bundler;
        const repoRoot = mkdtempSync(join(tmpdir(), 'acm-entry-'));
        try {
            mkdirSync(join(repoRoot, 'src'));
            writeFileSync(join(repoRoot, 'package.json'), '{"version":"2.0.0"}');
            writeFileSync(join(repoRoot, 'src', 'extension.ts'), [
                'export function activate() { return runtimeCommand(); }',
                'export function deactivate() { return true; }',
                'export function runtimeCommand() { return 42; }',
                'export function getCachedCliUsageDays() { return [1]; }',
                'export function setIdeAgyUsageRunnerForTesting() { return 0x123456; }',
            ].join('\n'));
            const { outFile, buildId } = await buildIdeBundle({ repoRoot });
            const source = readFileSync(outFile, 'utf8');
            expect(source).not.toContain('setIdeAgyUsageRunnerForTesting');
            const ext = require(outFile);
            expect(ext.activate()).toBe(42);
            expect(ext.deactivate()).toBe(true);
            expect(ext.getCachedCliUsageDays()).toEqual([1]);
            expect(ext.ACM_BUILD_ID).toBe(buildId);
        } finally {
            rmSync(repoRoot, { recursive: true, force: true });
        }
    });

    it('preserves label pairs, their call sites, and the other resource indices', async () => {
        const { packStaticText } = await bundler;
        const source = [
            'const label = (...args) => args;',
            'const other = (en, zh) => zh + " | " + en;',
            'const suffix = "0123456789abcdef";',
            'const values = [label("View", "查看"), other("View", "查看"),',
            '  label("View", "视图"), label("", "空🌏"), label("a\\nb", "甲\\u0001乙"),',
            '  label("0123456789abcdef", "标识"), label("a\\0b", "保留"),',
            '  label("Name", `会话 ${suffix}`), String.raw`会话\\n`,',
            '  { longerField: "plain text", data: [1, 2] }, /view/i.test("VIEW")];',
            'process.stdout.write(JSON.stringify(values));',
        ].join('\n');
        const packed = packStaticText(source);
        expect(packed).toContain('label(...__acmPairs[0])');
        expect(packed).toContain('other(...__acmPairs[0])');
        expect(packed).toContain('"0123456789abcdef"');
        expect(runFixture(packed)).toEqual(runFixture(source));
        expect(packStaticText(source)).toBe(packed);
    });

    it('does not require unrelated resources to encode a single label row', async () => {
        const { packStaticText } = await bundler;
        const source = 'function pick(a,b){return b}process.stdout.write(pick("Open","打开"))';
        expect(runFixture(packStaticText(source))).toBe('打开');
        expect(() => packStaticText('const __acmPairs = [];')).toThrow(/binding collision/);
    });

    it('preserves lone UTF-16 surrogates in repeated literals, templates and labels', async () => {
        const { packStaticText } = await bundler;
        const source = [
            'const label = (...args) => args;',
            'const x = "valid 🌏";',
            'const values = label("high\\ud800", "high\\ud800", "high\\ud800",',
            '  "low\\udfff", `bad\\ud801 head ${x} tail\\udc00`,',
            '  label("Name\\ud812", "名称"), { value: "text\\udffc" });',
            'process.stdout.write(JSON.stringify(values));',
        ].join('\n');
        const packed = packStaticText(source);
        expect(packed).toContain('brotliDecompressSync');
        expect(runFixture(packed)).toEqual(runFixture(source));
    });

    it('preserves host built-ins, constructor arguments and shadowed names', async () => {
        const { packStaticText } = await bundler;
        const source = [
            'const state = { message: "sample value", nested: [1, 2, 3] };',
            'const copy = structuredClone(state); copy.nested.push(4);',
            'const epoch = Date.UTC(2024, 1, 29);',
            'const b = Buffer.allocUnsafe(3).fill(65);',
            'const values = [new Date(epoch).toISOString(), new Date(...[0]).getTime(),',
            '  Object.getPrototypeOf(copy) === Object.prototype, Object.hasOwn(copy, "message"),',
            '  Object.getOwnPropertyDescriptor(copy, "message").value, Object.is(-0, 0),',
            '  Number.isNaN(NaN), isNaN("unknown"), isFinite(42), parseInt("ff", 16),',
            '  Math.pow(Math.PI, 2), Buffer.alloc(3, 65).equals(b), state.nested, copy.nested,',
            '  ((parseFloat) => parseFloat("text"))(s => s + "!")];',
            'new Promise(resolve => resolve(values)).then(v => process.stdout.write(JSON.stringify(v)));',
        ].join('\n');
        const packed = packStaticText(source);
        expect(packed).toContain('brotliDecompressSync');
        expect(runFixture(packed)).toEqual(runFixture(source));
    });

    it('keeps both tiers of repeated keys readable through their public names', async () => {
        const { packStaticText } = await bundler;
        const statements = Array.from({ length: 1800 }, (_, i) =>
            `o.propertyKey${i}=${i};sum+=o?.propertyKey${i};`);
        const source = [
            'const o = {}; let sum = 0;',
            ...statements,
            'process.stdout.write(JSON.stringify([sum,Object.entries(o)]));',
        ].join('\n');
        const packed = packStaticText(source);
        expect(packed).toContain('__acmKeys.k');
        expect(runFixture(packed)).toEqual(runFixture(source));
    });
});

// Deterministic data with a high-entropy table, common JS tokens and
// back-references spanning multiple 32 KiB blocks.
function makeBundleFixture(): Buffer {
    let state = 72;
    function next(): number {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state >>> 24;
    }
    const table = Buffer.from(Array.from({ length: 30000 }, next)).toString('base64');
    const body = Array.from({ length: 2600 }, () =>
        `let v${next()}=data[${next()}]+arr[${next()}]||"会话${next()}";`).join('');
    return Buffer.from(`Buffer.from("${table}","base64");${body}`);
}

function firstEntry(zip: Buffer): Buffer {
    const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
    const payload = zip.subarray(start, start + zip.readUInt32LE(18));
    return zip.readUInt16LE(8) === 8 ? inflateRawSync(payload) : payload;
}

describe('ZIP compression shared by App and VSIX', () => {
    it('rejects a CRC-invalid vsce output at the packaging entry point', async () => {
        const { buildZipBuffer, packageVsixToDist } = await packager;
        const repoRoot = mkdtempSync(join(tmpdir(), 'acm-vsce-'));
        try {
            const binDir = join(repoRoot, 'node_modules', '@vscode', 'vsce');
            mkdirSync(binDir, { recursive: true });
            writeFileSync(join(repoRoot, 'package.json'), '{"name":"fixture","version":"2.0.0"}');
            writeFileSync(join(binDir, 'vsce'),
                'require("node:fs").copyFileSync("fixture.zip", process.argv[process.argv.indexOf("-o") + 1]);');
            const zip = buildZipBuffer([{ name: 'extension/package.json', data: Buffer.from('{}') }]);
            writeFileSync(join(repoRoot, 'fixture.zip'), zip);
            expect(packageVsixToDist({ repoRoot }).entryCount).toBe(1);
            const centralOffset = zip.readUInt32LE(zip.length - 6);
            zip[centralOffset + 16] ^= 1;
            writeFileSync(join(repoRoot, 'fixture.zip'), zip);
            expect(() => packageVsixToDist({ repoRoot })).toThrow(/VSIX.*CRC/);
            // Even matching header CRCs cannot override the actual payload.
            zip[14] ^= 1;
            writeFileSync(join(repoRoot, 'fixture.zip'), zip);
            expect(() => packageVsixToDist({ repoRoot })).toThrow(/VSIX.*CRC/);
        } finally {
            rmSync(repoRoot, { recursive: true, force: true });
        }
    });

    it('beats level 9 on mixed content, preserves bytes and rejects CRC mismatches', async () => {
        const { buildZipBuffer, recompressZipBufferLevel9, inspectZipBuffer } = await packager;
        const data = makeBundleFixture();
        const name = 'extension/dist-stage/ide/extension.js';
        const zip = buildZipBuffer([{ name, data, mode: 0o100755 }]);
        const entry = inspectZipBuffer(zip).entries[0];
        expect(entry).toMatchObject({ name, method: 8, uncompressedSize: data.length, mode: 0o100755 });
        expect(entry.compressedSize).toBeLessThan(deflateRawSync(data, { level: 9 }).length);
        expect(firstEntry(zip).equals(data)).toBe(true);
        expect(firstEntry(recompressZipBufferLevel9(zip)).equals(data)).toBe(true);
        const centralOffset = zip.readUInt32LE(zip.length - 6);
        zip[centralOffset + 16] ^= 1;
        expect(recompressZipBufferLevel9(zip)).toBeNull();
    });

    it('round-trips a static table and script on either side of a block boundary', async () => {
        const { buildZipBuffer } = await packager;
        const fixture = makeBundleFixture();
        const marker = Buffer.from('","base64");');
        for (const offset of [-2, -1, 0, 1, 2]) {
            const data = Buffer.concat([
                fixture.subarray(0, 65536 + offset), marker, fixture.subarray(41000),
            ]);
            // Keep one table marker at the desired position.
            data[fixture.indexOf(marker)] = 65;
            const zip = buildZipBuffer([{ name: 'sidecar-bundle.js', data }]);
            expect(firstEntry(zip).equals(data)).toBe(true);
            expect(zip.readUInt32LE(18)).toBeLessThanOrEqual(deflateRawSync(data, { level: 9 }).length);
        }
    });

    it('round-trips tiny, repetitive and partial final blocks without growing entries', async () => {
        const { buildZipBuffer } = await packager;
        const body = makeBundleFixture().subarray(41000);
        for (const data of [Buffer.alloc(0), Buffer.alloc(70000, 65),
            ...[511, 512, 513, 8192, 24575, 24576, 24577, 32767, 32768, 32769, 32770, 65539]
                .map(n => body.subarray(0, n))]) {
            const zip = buildZipBuffer([{ name: 'sidecar-bundle.js', data }]);
            expect(firstEntry(zip).equals(data)).toBe(true);
            expect(zip.readUInt32LE(18)).toBeLessThanOrEqual(deflateRawSync(data, { level: 9 }).length);
        }
    });

    it('keeps a decoder prologue and misleading Base64 markers byte-exact across adaptive cuts', async () => {
        const { buildZipBuffer } = await packager;
        const fixture = makeBundleFixture();
        const prologue = Buffer.from('const decoder = require("node:zlib");'.repeat(12));
        for (const data of [
            Buffer.concat([prologue, fixture]),
            Buffer.concat([prologue, Buffer.from('Buffer.from("'), fixture.subarray(50000), Buffer.from('","base64")')]),
            Buffer.concat([prologue, fixture.subarray(0, 35000)]),
        ]) {
            const entry = { name: 'sidecar-bundle.js', data, mtime: new Date(2026, 0, 1) };
            const zip = buildZipBuffer([entry]);
            expect(firstEntry(zip).equals(data)).toBe(true);
            expect(zip.readUInt32LE(18)).toBeLessThanOrEqual(deflateRawSync(data, { level: 9 }).length);
            expect(buildZipBuffer([entry]).equals(zip)).toBe(true);
        }
    });
});
