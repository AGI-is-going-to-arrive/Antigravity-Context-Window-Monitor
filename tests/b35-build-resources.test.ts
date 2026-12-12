import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const bundler = import(join(__dirname, '..', 'scripts', 'build-bundles.mjs'));

function output(source: string): Buffer {
    return execFileSync(process.execPath, ['--input-type=commonjs', '-'], { input: source });
}

describe('Static resource layout in both host bundles', () => {
    it('groups exact stylesheet bytes across interleaved resources without changing render output', async () => {
        const { packStaticText } = await bundler;
        const paper = ':root[data-theme="paper"] { --name: "宣纸  松烟"; color: var(--ink); }';
        const hc = '@media (forced-colors: active) { .hc::before { content: "  "; outline: var(--focus); } }';
        const svg = '<svg viewBox="0 0 16 16"><text xml:space="preserve">A  B\n中</text></svg>';
        const source = [
            'const label = (en, zh) => [en, zh];',
            'const foo = "mask";',
            'const render = () => [',
            JSON.stringify(paper) + ',',
            'label("Private view", "隐私视图"), "not shared",',
            '`<pre>  ${foo}\n  ${label("Panel", "面板")[1]}  </pre>`,',
            JSON.stringify(svg) + ',',
            'String.raw`css\\000020  ${foo}`,',
            '"window.document  /* untouched */", "独立中文数据",',
            '{ value: ["frozen  text", 42] }, /mask/gi.test(foo),',
            JSON.stringify(hc) + ',',
            JSON.stringify(paper) + '];',
            'process.stdout.write(JSON.stringify([render(), render()]));',
        ].join('\n');
        const packed = packStaticText(source);
        expect(output(packed)).toEqual(output(source));
        expect(packStaticText(source)).toBe(packed);

        const encoded = /Buffer\.from\("([A-Za-z0-9+/=]+)","base64"\)/.exec(packed);
        expect(encoded).not.toBeNull();
        const entries = brotliDecompressSync(Buffer.from(encoded![1], 'base64')).toString().split('\0');
        expect(entries.filter(text => text === paper)).toHaveLength(1);
        expect(entries.slice(entries.indexOf(paper), entries.indexOf(paper) + 2)).toEqual([paper, hc]);
        expect(entries).toContain(svg);
    });

    it('keeps group-local indices independent across base-36 boundaries and empty groups', async () => {
        const { packStaticText } = await bundler;
        const rows = Array.from({ length: 44 }, (_, i) => [
            `"key_${i}"`, `"long label ${i}"`, `"标题${i}"`, `"<p>${i}</p>"`,
            `"var(--token-${i})"`, `"window.example${i}"`,
            `/example${i}/.source`, `{"exampleValue":${i}}`, '`row' + i + ' ${n}`',
        ].join(','));
        for (const body of [rows.join(','), '["a long entry"]', '/longword/uy.source', '`only ${n}`']) {
            const source = `const n=7;process.stdout.write(JSON.stringify([${body}]));`;
            expect(output(packStaticText(source))).toEqual(output(source));
        }
    });
});
