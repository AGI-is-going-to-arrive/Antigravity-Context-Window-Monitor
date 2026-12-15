import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const platforms = ['darwin', 'linux', 'win32'];
// Older reports could substitute static matcher estimates for runtime counts.
export const reportSchema = 3;
export const filenames = {
    unit: 'vitest-unit.json',
    integration: 'vitest-integration.json',
    browser: 'browser-e2e.json',
};
export const browserChecks = {
    navigation: 10,
    themes_and_drawers: 8,
    narrow_aux_and_m470: 6,
    keyboard: 6,
};
export const browserCases = ['en', 'zh'].flatMap(lang =>
    Object.keys(browserChecks).map(flow => `${lang}/${flow}`),
);
export const browserSuite = 'tests/e2e/v2-dashboard-e2e.mjs';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function walk(base, relativePath) {
    const abs = join(base, relativePath);
    if (!existsSync(abs)) { return []; }
    const info = lstatSync(abs);
    if (info.isFile()) { return [relativePath]; }
    assert.ok(info.isDirectory(), `Non-regular input: ${relativePath}`);
    return readdirSync(abs)
        .sort()
        .filter(name => name !== '.DS_Store')
        .flatMap(name => walk(base, `${relativePath}/${name}`));
}

export const filesUnder = relativePath => walk(root, relativePath);

export function sourceDigest(base, inputs) {
    const hash = createHash('sha256');
    for (const name of inputs.flatMap(name => walk(base, name)).sort()) {
        hash.update(`${name}\0${sha256(readFileSync(join(base, name)))}\n`);
    }
    return hash.digest('hex');
}

export function inputDigest() {
    const fixed = [
        'src', 'tests', '__mocks__', 'scripts', 'assets', 'app-plugin',
        'package.json', 'package-lock.json', 'AGENTS.md', 'README.md',
        'readme_CN.md', 'CHANGELOG.md', 'tsconfig.json', 'tsconfig.client.json',
        'tsconfig.tests.json', '.gitattributes', '.vscodeignore', 'docs', 'LICENSE', 'DESIGN.md', 'PRODUCT.md',
    ];
    const configs = readdirSync(root).filter(name => /^vitest.*\.mts$/.test(name) || name === '.github');
    return sourceDigest(root, [...fixed, ...configs]);
}

export function checkRunId(id) {
    assert.match(
        id ?? '',
        /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
        'Expected a fresh UUID v4 run ID',
    );
}

export function beginReport(runner, runId = process.env.ACM_GATE_RUN_ID) {
    checkRunId(runId);
    if (process.env.ACM_GATE_RUN_ID) {
        assert.equal(runId, process.env.ACM_GATE_RUN_ID, 'Runner must inherit ACM_GATE_RUN_ID');
    }
    assert.ok(Object.hasOwn(filenames, runner), 'Unknown runner');
    assert.ok(platforms.includes(process.platform), `Unsupported platform: ${process.platform}`);
    const digest = inputDigest();
    if (process.env.ACM_GATE_INPUT_DIGEST) {
        assert.equal(digest, process.env.ACM_GATE_INPUT_DIGEST, 'Coordinator input digest mismatch');
    }
    return {
        schema: reportSchema,
        runner,
        runId,
        inputDigest: digest,
        platform: process.platform,
        jobId: process.env.ACM_GATE_JOB_ID ?? null,
        reportId: randomUUID(),
        startedAt: Date.now(),
    };
}

export function finishReport(outputPath, header, result) {
    assert.equal(basename(outputPath), filenames[header.runner]);
    const finalDigest = inputDigest();
    const report = {
        ...result,
        ...header,
        finished: Boolean(result.finished) && finalDigest === header.inputDigest,
        finalInputDigest: finalDigest,
        finishedAt: Date.now(),
    };
    writeFileSync(resolve(outputPath), JSON.stringify(report) + '\n', { flag: 'wx', mode: 0o600 });
    assert.equal(finalDigest, header.inputDigest, 'Inputs changed during execution; evidence rejected');
    return report;
}
