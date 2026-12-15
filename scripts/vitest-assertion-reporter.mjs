import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { beginReport, filenames, finishReport } from './gate-evidence.mjs';

export default class AssertionReporter {
    onInit(context) {
        const { name, expect } = context.getRootProject().config;
        assert.ok(name === 'unit' || name === 'integration', 'Unknown Vitest project');
        assert.equal(expect.requireAssertions, true, 'Gate requires Vitest assertion enforcement');
        this.output = process.env.ACM_GATE_OUTPUT ?? context.config.outputFile;
        assert.equal(typeof this.output, 'string', 'Pass --outputFile or ACM_GATE_OUTPUT');
        assert.equal(basename(this.output), filenames[name]);
        this.header = beginReport(name);
        this.collected = new Map();
    }

    onTestModuleCollected(module) {
        assert.ok(!this.collected.has(module.moduleId), 'Duplicate module collection');
        this.collected.set(module.moduleId, [...module.children.allTests()].map(test => test.id));
    }

    onTestRunEnd(modules, errors, reason) {
        const suites = modules.map(module => ({
            file: module.relativeModuleId.replaceAll('\\', '/'),
            state: module.state(),
            collected: this.collected.get(module.moduleId),
            cases: [...module.children.allTests()].map(test => ({
                id: test.id,
                name: test.name,
                line: test.location?.line,
                state: test.result().state,
                assertionCalls: test.meta().assertionCalls,
            })),
        }));
        finishReport(this.output, this.header, {
            suites,
            finished: reason === 'passed' && this.collected.size === suites.length,
            unhandled: errors.length,
            numFailedTests: suites.flatMap(suite => suite.cases).filter(test => test.state === 'failed').length,
        });
    }
}
