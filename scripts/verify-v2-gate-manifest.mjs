#!/usr/bin/env node
import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
    browserCases,
    browserChecks,
    browserSuite,
    checkRunId,
    filenames,
    inputDigest,
    platforms,
    reportSchema,
} from './gate-evidence.mjs';
import { testInventory } from './gate-ast.mjs';

function exact(actual, expected, label) {
    assert.deepEqual([...actual].sort(), [...expected].sort(), label);
}

function requiredSuites(inventory, runner) {
    if (runner === 'browser') { return [browserSuite]; }
    const files = [...inventory].filter(([, entry]) => entry.runner === runner).map(([file]) => file);
    assert.ok(files.length > 0, `Empty ${runner} inventory`);
    return files;
}

// Source locations establish coverage and allowed OS skips. They never supply
// assertion counts, which are recorded by the Vitest setup hook.
export function verifySourceCases(file, cases, entry, platform) {
    assert.ok(entry?.declarations.length, `Missing source cases: ${file}`);
    const unmatched = new Set(cases);
    for (const decl of entry.declarations) {
        const { line, end, name, count } = decl;
        const required = decl.platforms.includes(platform);
        const rows = cases.filter(test =>
            Number.isSafeInteger(test.line) && test.line >= line && test.line <= end
            && (name === undefined || test.name === name));
        if (!required && !decl.conditional && !rows.length) { continue; }
        assert.ok(rows.length, `Missing case: ${file}:${line}`);
        if (count !== undefined || name !== undefined) {
            assert.equal(rows.length, count ?? 1, `Wrong case count: ${file}:${line}`);
        }
        for (const test of rows) {
            const label = `${file}:${line} ${test.name}`;
            assert.ok(unmatched.delete(test), `Ambiguous declaration: ${label}`);
            if (test.state === 'skipped' && !required) {
                assert.ok(test.assertionCalls === undefined || test.assertionCalls === 0, `Skipped after assertions: ${label}`);
                continue;
            }
            assert.equal(test.state, 'passed', `Required case did not pass: ${label}`);
            assert.ok(Number.isSafeInteger(test.assertionCalls) && test.assertionCalls > 0,
                `Missing runtime assertion evidence: ${label}`);
        }
    }
    assert.equal(unmatched.size, 0, `Unregistered case in ${file}`);
}

export function verifyReport(report, expected, inventory, seen) {
    assert.equal(report.schema, reportSchema, 'Obsolete or unknown evidence schema');
    for (const [key, value] of Object.entries(expected)) {
        assert.equal(report[key], value, `Mismatched ${key}`);
    }
    assert.ok(Object.hasOwn(filenames, report.runner), 'Unknown runner');
    assert.equal(report.finalInputDigest, expected.inputDigest, 'Runner input drift');
    checkRunId(report.reportId);
    assert.ok(!seen.has(report.reportId), 'Duplicate reportId');
    seen.add(report.reportId);

    const now = Date.now();
    assert.ok(Number.isSafeInteger(report.startedAt) && Number.isSafeInteger(report.finishedAt)
        && report.startedAt >= now - 86_400_000 && report.startedAt <= report.finishedAt
        && report.finishedAt <= now + 60_000, 'Stale or invalid report timestamps');
    assert.equal(report.finished, true, 'Run incomplete or failed');
    assert.equal(report.unhandled, 0, 'Unhandled runner errors present');
    assert.equal(report.numFailedTests, 0, 'Failed tests present');

    exact(report.suites.map(suite => suite.file), requiredSuites(inventory, report.runner),
        `Incomplete or unexpected ${report.runner} suite set`);
    const ids = new Set();
    for (const { file, state, cases, collected } of report.suites) {
        assert.equal(state, 'passed', `Incomplete suite: ${file}`);
        assert.ok(cases.length > 0, `Empty suite: ${file}`);
        exact(collected, cases.map(test => test.id), `Missing collected cases: ${file}`);
        for (const test of cases) {
            assert.ok(typeof test.id === 'string' && test.id && !ids.has(test.id), `Missing/duplicate case id in ${file}`);
            assert.ok(typeof test.name === 'string' && test.name, `Missing name in ${file}`);
            ids.add(test.id);
        }
        if (report.runner === 'browser') {
            exact(cases.map(test => test.id), browserCases, 'Missing browser E2E flow');
            for (const test of cases) {
                assert.equal(test.name, test.id.split('/')[1]);
                assert.equal(test.state, 'passed');
                assert.equal(test.executedMatchers, browserChecks[test.name], `Incomplete browser checks: ${test.id}`);
            }
        } else {
            verifySourceCases(file, cases, inventory.get(file), report.platform);
        }
    }
}

function readJson(filePath) {
    assert.ok(lstatSync(filePath).isFile(), `Expected regular file: ${filePath}`);
    return JSON.parse(readFileSync(filePath, 'utf8'));
}

export function verifyManifest({ scope = 'lane', runId, reportsDir, coordinatorDigest }) {
    checkRunId(runId);
    assert.ok(scope === 'lane' || scope === 'matrix', `Unknown scope: ${scope}`);
    assert.ok(reportsDir && lstatSync(reportsDir).isDirectory(), 'Expected valid reports directory');
    const digest = inputDigest();
    if (coordinatorDigest !== undefined) {
        assert.equal(digest, coordinatorDigest, 'Coordinator input digest mismatch');
    }
    const inventory = testInventory();
    const errors = [...inventory.values()].flatMap(entry => entry.errors);
    assert.equal(errors.length, 0, errors.slice(0, 8).join('\n'));

    const seen = new Set();
    const jobs = new Set();
    const covered = new Set();
    const nativeLanes = scope === 'matrix' ? platforms : [process.platform];
    if (scope === 'matrix') {
        exact(readdirSync(reportsDir), platforms, 'Expected native OS directories for darwin, linux and win32');
    }
    for (const platform of nativeLanes) {
        const dir = scope === 'matrix' ? join(reportsDir, platform) : reportsDir;
        assert.ok(lstatSync(dir).isDirectory(), `Expected directory: ${dir}`);
        exact(readdirSync(dir), Object.values(filenames), `Expected exactly three reports in ${dir}`);
        let jobId;
        for (const [runner, name] of Object.entries(filenames)) {
            const report = readJson(join(dir, name));
            if (runner === 'unit') {
                jobId = report.jobId;
                if (jobId !== null) {
                    assert.ok(typeof jobId === 'string' && jobId.trim() && !jobs.has(jobId), 'Invalid or duplicate jobId');
                    jobs.add(jobId);
                }
            }
            verifyReport(report, { runId, inputDigest: digest, platform, runner, jobId }, inventory, seen);
            for (const suite of report.suites) {
                for (const test of suite.cases) {
                    if (test.state === 'passed') { covered.add(`${suite.file}:${test.line}`); }
                }
            }
        }
    }
    if (scope === 'matrix') {
        for (const [file, entry] of inventory) {
            if (!entry.runner) { continue; }
            for (const decl of entry.declarations) {
                let line = decl.line;
                while (line <= decl.end && !covered.has(`${file}:${line}`)) { line++; }
                assert.ok(line <= decl.end, `Declaration never executed across platforms: ${file}:${decl.line}`);
            }
        }
    }
    assert.equal(inputDigest(), digest, 'Inputs changed during verification');
    return { scope, runId, inputDigest: digest, reports: seen.size, nativeLanes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const { values } = parseArgs({
            options: Object.fromEntries(
                ['scope', 'run-id', 'reports-dir'].map(key => [key, { type: 'string' }]),
            ),
        });
        console.log(
            JSON.stringify(
                verifyManifest({
                    scope: values.scope ?? 'lane',
                    runId: values['run-id'],
                    reportsDir: values['reports-dir'],
                    coordinatorDigest: process.env.ACM_GATE_INPUT_DIGEST,
                }),
            ),
        );
    } catch (error) {
        console.error(`Gate rejected: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
    }
}
