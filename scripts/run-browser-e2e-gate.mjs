#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { beginReport, browserCases, browserSuite, finishReport } from './gate-evidence.mjs';
import { runV2DashboardE2e } from '../tests/e2e/v2-dashboard-e2e.mjs';

const { values } = parseArgs({
    options: {
        'run-id': { type: 'string' },
        phase: { type: 'string' },
        output: { type: 'string' },
    },
});
assert.ok(values['run-id'] && values.output, 'Required: --run-id <uuid> --output <path> [--phase <0..5|all>]');

const header = beginReport('browser', values['run-id'], values.phase ?? process.env.ACM_PHASE ?? 'all');
const temp = mkdtempSync(join(tmpdir(), 'acm-v2-e2e-'));
try {
    let cases;
    try {
        cases = await runV2DashboardE2e(temp, header.runId);
    } catch (error) {
        finishReport(values.output, header, {
            finished: false,
            unhandled: 1,
            numFailedTests: 1,
            suites: [],
        });
        throw error;
    }
    finishReport(values.output, header, {
        finished: true,
        unhandled: 0,
        numFailedTests: 0,
        suites: [{
            file: browserSuite,
            state: 'passed',
            collected: browserCases,
            cases,
        }],
    });
    const totalChecks = cases.reduce((total, test) => total + test.executedMatchers, 0);
    console.log(`Browser E2E: ${cases.length} flows, ${totalChecks} completed checks (${header.platform}, phase=${header.phase}).`);
} finally {
    rmSync(temp, { recursive: true, force: true });
}
