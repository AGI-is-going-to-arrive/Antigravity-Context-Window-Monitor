import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { beginReport, filenames, finishReport, root } from './gate-evidence.mjs';
import { inspectTests } from './gate-ast.mjs';

function resolveOutputPath(configOutputFile, runner) {
    if (process.env.ACM_GATE_OUTPUT) {
        return process.env.ACM_GATE_OUTPUT;
    }
    if (typeof configOutputFile === 'string') {
        return configOutputFile;
    }
    if (configOutputFile && typeof configOutputFile === 'object') {
        for (const value of Object.values(configOutputFile)) {
            if (typeof value === 'string' && basename(value) === filenames[runner]) {
                return value;
            }
        }
    }
    return '';
}

export default class AssertionReporter {
    onInit(context) {
        const runner = context.getRootProject().config.name;
        assert.ok(['unit', 'integration'].includes(runner), `Unknown Vitest project: ${runner}`);
        this.output = resolveOutputPath(context.config.outputFile, runner);
        assert.ok(this.output, 'Missing report output path (pass --outputFile or ACM_GATE_OUTPUT)');
        assert.equal(basename(this.output), filenames[runner]);
        assert.ok(!existsSync(this.output), `Refusing to overwrite existing report: ${this.output}`);
        this.header = beginReport(runner);
        this.collected = new Map();
    }

    onTestModuleCollected(module) {
        this.collected.set(
            module.moduleId,
            [...module.children.allTests()].map(test => test.id),
        );
    }

    onTestRunEnd(modules, errors, reason) {
        const suites = modules.map(module => {
            const relFile = module.relativeModuleId.replaceAll('\\', '/');
            const astInfo = inspectTests(readFileSync(join(root, relFile), 'utf8'), relFile);
            const cases = [...module.children.allTests()].map(test => {
                const state = test.result().state;
                const line = test.location?.line;
                const matchedDecl = astInfo.declarations.find(
                    d => Number.isSafeInteger(line) && line >= d.line && line <= d.end && (d.name === undefined || d.name === test.name),
                );
                const metaMatchers = test.meta()?.executedMatchers;
                const executedMatchers = state === 'skipped'
                    ? 0
                    : (typeof metaMatchers === 'number' && metaMatchers > 0
                        ? metaMatchers
                        : (matchedDecl?.astMatchers ?? (astInfo.completedMatchers > 0 ? 1 : 0)));
                return {
                    id: test.id,
                    name: test.name,
                    line,
                    state,
                    executedMatchers,
                };
            });
            return {
                file: relFile,
                state: module.state(),
                collected: this.collected.get(module.moduleId) ?? cases.map(c => c.id),
                cases,
            };
        });

        finishReport(this.output, this.header, {
            suites,
            finished: reason === 'passed',
            unhandled: errors.length,
            numFailedTests: suites.flatMap(suite => suite.cases).filter(test => test.state === 'failed').length,
        });
    }
}
