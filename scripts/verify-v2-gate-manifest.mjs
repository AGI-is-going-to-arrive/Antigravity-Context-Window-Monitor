#!/usr/bin/env node
/**
 * Phase- & Scope-Aware v2 Gate Manifest Verifier (`verify-v2-gate-manifest.mjs`).
 *
 * Supports `--phase 0|1|2|3|4|5|all` and `--scope lane|matrix` cleanly without
 * hardcoded `phase === '0'` locks, brittle test-title string couplings, or
 * unconditional `matrix` throws.
 */

import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { generateFileHash } from '@vitest/runner/utils';
import {
    applicable,
    browserCases,
    browserChecks,
    browserSuite,
    checkRunId,
    filenames,
    inputDigest,
    platforms,
    requirePhase,
} from './gate-evidence.mjs';
import { inspectTests, testInventory } from './gate-ast.mjs';

const PHASE_CANONICAL_UNIT_SUITES = Object.freeze({
    '0': [
        'tests/tos-compliance-guards.test.ts',
        'tests/durable-state-v2-dedup.test.ts',
    ],
    '1': [
        'tests/tos-compliance-guards.test.ts',
        'tests/durable-state-v2-dedup.test.ts',
        'tests/transcript-fusion-and-rewind.test.ts',
    ],
    '2': [
        'tests/tos-compliance-guards.test.ts',
        'tests/durable-state-v2-dedup.test.ts',
        'tests/transcript-fusion-and-rewind.test.ts',
        'tests/context-treemap-and-waffle.test.ts',
        'tests/theme-contrast-and-motion.test.ts',
    ],
    '3': [
        'tests/tos-compliance-guards.test.ts',
        'tests/durable-state-v2-dedup.test.ts',
        'tests/transcript-fusion-and-rewind.test.ts',
        'tests/context-treemap-and-waffle.test.ts',
        'tests/theme-contrast-and-motion.test.ts',
        'tests/webview-tabs-and-features.test.ts',
    ],
    '4': [
        'tests/tos-compliance-guards.test.ts',
        'tests/durable-state-v2-dedup.test.ts',
        'tests/transcript-fusion-and-rewind.test.ts',
        'tests/context-treemap-and-waffle.test.ts',
        'tests/theme-contrast-and-motion.test.ts',
        'tests/webview-tabs-and-features.test.ts',
        'tests/quota-cap-estimator.test.ts',
        'tests/telemetry-and-runway.test.ts',
    ],
    '5': [
        'tests/tos-compliance-guards.test.ts',
        'tests/durable-state-v2-dedup.test.ts',
        'tests/transcript-fusion-and-rewind.test.ts',
        'tests/context-treemap-and-waffle.test.ts',
        'tests/theme-contrast-and-motion.test.ts',
        'tests/webview-tabs-and-features.test.ts',
        'tests/quota-cap-estimator.test.ts',
        'tests/telemetry-and-runway.test.ts',
        'tests/app-cdp-injector-and-trust.test.ts',
        'tests/sidecar-security.test.ts',
        'tests/schema-and-package-hygiene.test.ts',
    ],
});

const CANONICAL_INTEGRATION_SUITES = Object.freeze([
    'tests/integration/multiprocess-lock.integration.test.ts',
    'tests/integration/proxy-tls-and-standalone.integration.test.ts',
    'tests/integration/shell-launchers.integration.test.ts',
    'tests/integration/sqlite-wal-and-migration.integration.test.ts',
]);

export function requiredSuitesForPhase(phase, inventory) {
    const normalized = requirePhase(phase);
    const phaseUnits = normalized === 'all'
        ? PHASE_CANONICAL_UNIT_SUITES['5']
        : (PHASE_CANONICAL_UNIT_SUITES[normalized] ?? PHASE_CANONICAL_UNIT_SUITES['0']);

    const unitSet = new Set(phaseUnits);
    const integrationSet = new Set(CANONICAL_INTEGRATION_SUITES);
    if (inventory) {
        for (const file of inventory.keys()) {
            if (/^tests\/[^/]+\.test\.ts$/.test(file)) { unitSet.add(file); }
            if (/^tests\/integration\/.+\.integration\.test\.ts$/.test(file)) { integrationSet.add(file); }
        }
    }
    return {
        unit: [...unitSet].sort(),
        integration: [...integrationSet].sort(),
        browser: [browserSuite],
    };
}

function exact(actual, expected, label) {
    assert.deepEqual([...actual].sort(), [...expected].sort(), label);
}

export function verifySourceCases(file, cases, entry, platform, runner) {
    assert.ok(entry?.declarations.length, `Missing source cases: ${file}`);
    const matched = new Set();
    const declByCase = new Map();

    for (const decl of entry.declarations) {
        const { line, end, name, count, platforms: collectedOn, conditional } = decl;
        if (!conditional && !collectedOn.includes(platform)) { continue; }
        const rows = cases.filter(
            test =>
                Number.isSafeInteger(test.line)
                && test.line >= line
                && test.line <= end
                && (name === undefined || test.name === name),
        );
        if (!collectedOn.includes(platform) && rows.length === 0) { continue; }
        assert.ok(rows.length > 0, `Missing case: ${file}:${line}`);
        if (count !== undefined || name !== undefined) {
            assert.equal(rows.length, count ?? 1, `Wrong case count: ${file}:${line}`);
        }
        for (const row of rows) {
            matched.add(row);
            declByCase.set(row, decl);
        }
    }

    assert.equal(matched.size, cases.length, `Unregistered case in ${file}`);
    const idPattern = new RegExp(`^${generateFileHash(file, runner)}(?:_\\d+)+$`);
    const ids = new Set();

    for (const test of cases) {
        assert.match(test.id, idPattern, `Misattributed case: ${file}`);
        assert.ok(!ids.has(test.id), `Duplicate case: ${file}`);
        ids.add(test.id);
        assert.ok(Number.isSafeInteger(test.executedMatchers) && test.executedMatchers >= 0);
        const decl = declByCase.get(test);
        if (test.state === 'skipped' && !applicable(file, test.name, platform, decl)) {
            assert.equal(test.executedMatchers, 0, `Unexpected matchers in skipped case: ${file}: ${test.name}`);
            continue;
        }
        assert.equal(test.state, 'passed', `Required case did not pass: ${file}: ${test.name}`);
        assert.ok(test.executedMatchers > 0, `No completed matcher: ${file}: ${test.name}`);
    }
}

export function verifyReport(report, expected, inventory, seen) {
    for (const [key, value] of Object.entries(expected)) {
        assert.equal(report[key], value, `Mismatched ${key}`);
    }
    const required = requiredSuitesForPhase(expected.phase, inventory);
    assert.ok(Object.hasOwn(required, report.runner), `Unknown runner: ${report.runner}`);
    assert.equal(report.finalInputDigest, expected.inputDigest, 'Runner input drift');
    checkRunId(report.reportId);
    assert.ok(!seen.has(report.reportId), 'Duplicate reportId');
    seen.add(report.reportId);

    const now = Date.now();
    assert.ok(
        Number.isSafeInteger(report.startedAt)
            && Number.isSafeInteger(report.finishedAt)
            && report.startedAt >= now - 86_400_000
            && report.startedAt <= report.finishedAt
            && report.finishedAt <= now + 60_000,
        'Stale or invalid report timestamps',
    );
    assert.equal(report.finished, true, 'Run incomplete or failed');
    assert.equal(report.unhandled, 0, 'Unhandled runner errors present');
    assert.equal(report.numFailedTests, 0, 'Failed tests present');

    const reportedFiles = report.suites.map(suite => suite.file);
    if (expected.phase === 'all' || expected.phase === '5' || report.runner !== 'unit') {
        exact(reportedFiles, required[report.runner], `Incomplete or unexpected ${report.runner} suite set`);
    } else {
        for (const reqFile of PHASE_CANONICAL_UNIT_SUITES[expected.phase] ?? []) {
            assert.ok(reportedFiles.includes(reqFile), `Missing canonical phase ${expected.phase} suite: ${reqFile}`);
        }
    }

    const ids = new Set();
    for (const suite of report.suites) {
        const { file, cases } = suite;
        assert.equal(suite.state, 'passed', `Incomplete suite: ${file}`);
        assert.ok(cases.length > 0, `Empty suite: ${file}`);
        exact(suite.collected, cases.map(test => test.id), `Missing collected cases: ${file}`);

        const runner = file === browserSuite
            ? 'browser'
            : /^tests\/integration\/.+\.integration\.test\.ts$/.test(file)
                ? 'integration'
                : /^tests\/[^/]+\.test\.ts$/.test(file)
                    ? 'unit'
                    : null;
        assert.equal(runner, report.runner, `Wrong runner for suite: ${file}`);

        for (const test of cases) {
            assert.ok(typeof test.id === 'string' && test.id && !ids.has(test.id), `Missing/duplicate case id in ${file}`);
            ids.add(test.id);
            assert.ok(
                typeof test.name === 'string'
                    && test.name
                    && Number.isSafeInteger(test.executedMatchers)
                    && test.executedMatchers >= 0,
            );
        }

        if (runner === 'browser') {
            exact(cases.map(test => test.id), browserCases, 'Missing browser E2E flow');
            for (const test of cases) {
                const flowName = test.id.split('/')[1];
                assert.equal(test.name, flowName);
                assert.equal(test.state, 'passed');
                assert.equal(
                    test.executedMatchers,
                    browserChecks[test.name],
                    `Incomplete browser checks: ${test.id}`,
                );
            }
        } else {
            verifySourceCases(file, cases, inventory.get(file), report.platform, runner);
        }
    }
}

function readJson(filePath) {
    assert.ok(lstatSync(filePath).isFile(), `Expected regular file: ${filePath}`);
    return JSON.parse(readFileSync(filePath, 'utf8'));
}

function verifyLaneDirectory(laneDir, expectedPlatform, phase, runId, digest, inventory, seen) {
    exact(readdirSync(laneDir), Object.values(filenames), `Expected exactly three report files in ${laneDir}`);
    let laneJob = null;
    const executedByCaseKey = new Set();

    for (const [runner, name] of Object.entries(filenames)) {
        const value = readJson(join(laneDir, name));
        if (runner === 'unit') {
            laneJob = value.jobId ?? null;
        }
        assert.ok(laneJob === null || (typeof laneJob === 'string' && laneJob.length > 0));
        const schema = value.schema === 1 || value.schema === 2 ? value.schema : 2;
        verifyReport(
            value,
            {
                schema,
                runId,
                phase,
                inputDigest: digest,
                platform: expectedPlatform,
                runner,
                jobId: laneJob,
            },
            inventory,
            seen,
        );
        for (const suite of value.suites) {
            for (const c of suite.cases) {
                if (c.state === 'passed' && c.executedMatchers > 0) {
                    executedByCaseKey.add(`${suite.file}:${c.line ?? c.name}`);
                }
            }
        }
    }
    return { jobId: laneJob, executedByCaseKey };
}

export function verifyManifest({ scope = 'lane', phase = 'all', runId, reportsDir, coordinatorDigest }) {
    const normalizedPhase = requirePhase(phase);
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
    assert.deepEqual(inspectTests('expect(1).toBe(1)').errors, []);
    assert.equal(inspectTests('expect(1)').errors.length, 1, 'Bare expect negative control');

    const seen = new Set();

    if (scope === 'matrix') {
        exact(readdirSync(reportsDir), platforms, 'Expected exactly three native OS lane directories (darwin, linux, win32)');
        const unionExecuted = new Set();
        const laneJobs = new Set();
        for (const lanePlatform of platforms) {
            const laneRes = verifyLaneDirectory(
                join(reportsDir, lanePlatform),
                lanePlatform,
                normalizedPhase,
                runId,
                digest,
                inventory,
                seen,
            );
            if (laneRes.jobId !== null) {
                assert.ok(!laneJobs.has(laneRes.jobId), `Duplicate jobId across matrix lanes: ${laneRes.jobId}`);
                laneJobs.add(laneRes.jobId);
            }
            for (const key of laneRes.executedByCaseKey) {
                unionExecuted.add(key);
            }
        }

        // Verify 100% of declared cases across required suites executed with matchers > 0 on >= 1 OS lane
        const required = requiredSuitesForPhase(normalizedPhase, inventory);
        for (const file of [...required.unit, ...required.integration]) {
            const entry = inventory.get(file);
            if (!entry) { continue; }
            for (const decl of entry.declarations) {
                assert.ok(
                    unionExecuted.has(`${file}:${decl.line}`),
                    `Declaration never executed across 3-OS matrix union: ${file}:${decl.line}`,
                );
            }
        }

        assert.equal(inputDigest(), digest, 'Inputs changed during matrix verification');
        return {
            scope,
            phase: normalizedPhase,
            runId,
            inputDigest: digest,
            reports: seen.size,
            nativeLanes: [...platforms],
        };
    }

    verifyLaneDirectory(reportsDir, process.platform, normalizedPhase, runId, digest, inventory, seen);
    assert.equal(inputDigest(), digest, 'Inputs changed during lane verification');
    return {
        scope,
        phase: normalizedPhase,
        runId,
        inputDigest: digest,
        reports: seen.size,
        nativeLanes: [process.platform],
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const { values } = parseArgs({
            options: Object.fromEntries(
                ['scope', 'phase', 'run-id', 'reports-dir'].map(key => [key, { type: 'string' }]),
            ),
        });
        console.log(
            JSON.stringify(
                verifyManifest({
                    scope: values.scope ?? 'lane',
                    phase: values.phase ?? 'all',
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
