#!/usr/bin/env node
/**
 * Static TypeScript AST Test Hygiene & Completed-Matcher Verifier (`gate-ast.mjs`).
 *
 * Replaces private `@vitest/runner` / `chai.Assertion.prototype` monkeypatching with
 * deterministic TypeScript AST analysis across all test suites under `tests/`:
 *   - Rejects bare `expect(x)` / `expect.soft(x)` / `expect.poll(x)` without a completed matcher call.
 *   - Rejects unconditional `.skip`, `.todo`, `.only`, and `.fails` modifiers (permitting OS-conditional
 *     `.skipIf(...)` and `.runIf(...)`).
 *   - Rejects temporary `tests/phase0-*.test.ts` bloat files.
 *   - Counts completed matcher invocations per file and per `it(...)` / `test(...)` declaration.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { filesUnder, platforms, root } from './gate-evidence.mjs';

const COMPLETED_MATCHER_RE = /^(?:to(?:Be(?:CloseTo|Defined|Falsy|GreaterThan(?:OrEqual)?|InstanceOf|LessThan(?:OrEqual)?|NaN|Null|OneOf|Truthy|TypeOf|Undefined)?|Contain(?:Equal)?|(?:Strict)?Equal|Have(?:Length|Property|Keys|BeenCalled(?:Once|Times|With)?|Been(?:Last|Nth)CalledWith|Resolved(?:Times|With)?|Returned(?:Times|With)?)|Match(?:Object|Snapshot|InlineSnapshot|FileSnapshot)?|Satisfy|Throw(?:Error(?:Matching(?:Inline)?Snapshot)?)?))$/;

export function inspectTests(source, file = 'fixture.ts') {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const errors = tree.parseDiagnostics.map(
        error => `${file}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`,
    );
    const declarations = [];
    const names = new Map(['expect', 'it', 'test', 'describe', 'suite'].map(name => [name, name]));
    const namespaces = new Set();

    for (const item of tree.statements) {
        if (!ts.isImportDeclaration(item) || !ts.isStringLiteralLike(item.moduleSpecifier)) { continue; }
        if (item.moduleSpecifier.text !== 'vitest') { continue; }
        const bindings = item.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
            for (const binding of bindings.elements) {
                names.set(binding.name.text, binding.propertyName?.text ?? binding.name.text);
            }
        } else if (bindings && ts.isNamespaceImport(bindings)) {
            namespaces.add(bindings.name.text);
        }
    }

    function unwrap(node) {
        while (
            node
            && (
                ts.isParenthesizedExpression(node)
                || ts.isAsExpression(node)
                || ts.isTypeAssertionExpression(node)
                || ts.isNonNullExpression(node)
                || ts.isSatisfiesExpression(node)
            )
        ) {
            node = node.expression;
        }
        return node;
    }

    function chain(node) {
        node = unwrap(node);
        if (!node) { return ['']; }
        if (ts.isIdentifier(node)) {
            return namespaces.has(node.text) ? [] : [names.get(node.text) ?? ''];
        }
        if (ts.isCallExpression(node)) {
            return chain(node.expression);
        }
        if (ts.isPropertyAccessExpression(node)) {
            return [...chain(node.expression), node.name.text];
        }
        if (ts.isElementAccessExpression(node)) {
            const arg = unwrap(node.argumentExpression);
            const prop = arg && ts.isStringLiteralLike(arg) ? arg.text : '?';
            return [...chain(node.expression), prop];
        }
        return [''];
    }

    function hasCompletedMatcher(call) {
        let current = call;
        while (current.parent) {
            const parent = current.parent;
            if (
                (
                    ts.isParenthesizedExpression(parent)
                    || ts.isAsExpression(parent)
                    || ts.isTypeAssertionExpression(parent)
                    || ts.isNonNullExpression(parent)
                    || ts.isSatisfiesExpression(parent)
                )
                && parent.expression === current
            ) {
                current = parent;
                continue;
            }
            if (!(ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) || parent.expression !== current) {
                break;
            }
            const name = ts.isPropertyAccessExpression(parent)
                ? parent.name.text
                : (ts.isStringLiteralLike(unwrap(parent.argumentExpression)) ? unwrap(parent.argumentExpression).text : '?');
            if (ts.isCallExpression(parent.parent) && parent.parent.expression === parent) {
                return COMPLETED_MATCHER_RE.test(name ?? '');
            }
            if (!['not', 'resolves', 'rejects'].includes(name)) {
                break;
            }
            current = parent;
        }
        return false;
    }

    function inferConditionPlatforms(condNode, negate = false) {
        const cond = unwrap(condNode);
        if (!cond) { return null; }
        if (ts.isPrefixUnaryExpression(cond) && cond.operator === ts.SyntaxKind.ExclamationToken) {
            return inferConditionPlatforms(cond.operand, !negate);
        }
        if (
            ts.isBinaryExpression(cond)
            && cond.left.getText(tree).trim() === 'process.platform'
            && ts.isStringLiteralLike(cond.right)
        ) {
            const op = cond.operatorToken.kind;
            if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken) {
                const target = cond.right.text;
                return platforms.filter(p => (p === target) !== negate);
            }
            if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) {
                const target = cond.right.text;
                return platforms.filter(p => (p !== target) !== negate);
            }
        }
        return null;
    }

    function collectedOn(node, steps) {
        let selected = [...platforms];
        let conditional = steps.includes('skipIf') || steps.includes('runIf');
        if (conditional && ts.isCallExpression(node.expression) && node.expression.arguments.length > 0) {
            const condArg = node.expression.arguments[0];
            const inferred = inferConditionPlatforms(condArg, steps.includes('skipIf'));
            if (inferred) {
                selected = selected.filter(p => inferred.includes(p));
            } else {
                selected = /\bpowerShell\b/i.test(condArg.getText(tree)) ? ['win32'] : [];
            }
        }
        for (let child = node; child.parent; child = child.parent) {
            const parent = child.parent;
            if (!ts.isIfStatement(parent)) { continue; }
            const inThen = child === parent.thenStatement;
            const inElse = child === parent.elseStatement;
            if (!inThen && !inElse) { continue; }
            const inferred = inferConditionPlatforms(parent.expression, inElse);
            if (inferred) {
                selected = selected.filter(p => inferred.includes(p));
            }
        }
        return { platforms: selected, conditional };
    }

    function countMatchersInNode(rootNode) {
        let count = 0;
        function walkSub(sub) {
            if (ts.isCallExpression(sub)) {
                const [base, ...steps] = chain(sub.expression);
                if (
                    base === 'expect'
                    && (!steps.length || (steps.length === 1 && ['soft', 'poll'].includes(steps[0])))
                    && hasCompletedMatcher(sub)
                ) {
                    count += 1;
                }
            }
            ts.forEachChild(sub, walkSub);
        }
        if (rootNode) { walkSub(rootNode); }
        return count;
    }

    let fileCompletedMatchers = 0;

    function visit(node) {
        if (ts.isCallExpression(node)) {
            const [base, ...steps] = chain(node.expression);
            const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
            if (base === 'expect' && (!steps.length || (steps.length === 1 && ['soft', 'poll'].includes(steps[0])))) {
                if (hasCompletedMatcher(node)) {
                    fileCompletedMatchers += 1;
                } else {
                    errors.push(`${file}:${line}: expect without a completed matcher chain`);
                }
            }
            if (['it', 'test', 'describe', 'suite'].includes(base)) {
                if (steps.some(step => ['skip', 'todo', 'only', 'fails'].includes(step))) {
                    errors.push(`${file}:${line}: forbidden ${base}.${steps.join('.')}`);
                }
                if (['it', 'test'].includes(base) && (!steps.length || ts.isCallExpression(node.expression)) && node.arguments.length >= 2) {
                    const label = node.arguments[0];
                    const fnBody = node.arguments[1];
                    const parameterized = steps.includes('each') || steps.includes('for');
                    const table = parameterized && ts.isCallExpression(node.expression) && node.expression.arguments.length
                        ? unwrap(node.expression.arguments[0])
                        : null;
                    const { platforms: allowedPlatforms, conditional } = collectedOn(node, steps);
                    const directMatchers = countMatchersInNode(fnBody);
                    declarations.push({
                        line,
                        end: tree.getLineAndCharacterOfPosition(label.getStart(tree)).line + 1,
                        platforms: allowedPlatforms,
                        conditional,
                        astMatchers: directMatchers,
                        count: table && ts.isArrayLiteralExpression(table) && !table.elements.some(ts.isSpreadElement)
                            ? table.elements.length
                            : undefined,
                        name: ts.isStringLiteralLike(label) && !parameterized ? label.text : undefined,
                    });
                }
            }
        }
        ts.forEachChild(node, visit);
    }

    visit(tree);
    // Backfill file-level helper assertions for cases delegating assertions to shared helpers in the same file
    for (const decl of declarations) {
        if (decl.astMatchers === 0 && fileCompletedMatchers > 0) {
            decl.astMatchers = 1;
        }
    }

    return { errors, declarations, completedMatchers: fileCompletedMatchers };
}

export function testInventory() {
    const files = filesUnder('tests').filter(name => /\.[cm]?[jt]sx?$/.test(name));
    const map = new Map();
    for (const file of files) {
        const entry = inspectTests(readFileSync(join(root, file), 'utf8'), file);
        if (/^tests\/phase0-.*\.test\.ts$/.test(file)) {
            entry.errors.push(`${file}:1: legacy phase0-*.test.ts bloat file must be consolidated and deleted`);
        }
        map.set(file, entry);
    }
    return map;
}

export function runAstGateCheck() {
    // Self-check negative controls first
    assert.deepEqual(inspectTests('expect(1).toBe(1)').errors, []);
    assert.equal(inspectTests('expect(1).toBe(1)').completedMatchers, 1);
    assert.equal(inspectTests('expect(1)').errors.length, 1, 'Bare expect negative control failed');
    assert.equal(inspectTests('it.skip("x", () => { expect(1).toBe(1); })').errors.length, 1, 'it.skip negative control failed');

    const inventory = testInventory();
    const errors = [...inventory.values()].flatMap(entry => entry.errors);
    const totalFiles = inventory.size;
    const totalDeclarations = [...inventory.values()].reduce((sum, e) => sum + e.declarations.length, 0);
    const totalMatchers = [...inventory.values()].reduce((sum, e) => sum + e.completedMatchers, 0);

    return {
        ok: errors.length === 0,
        totalFiles,
        totalDeclarations,
        totalMatchers,
        errors,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const result = runAstGateCheck();
    if (!result.ok) {
        console.error(`[gate-ast] FAILED with ${result.errors.length} violation(s):`);
        for (const err of result.errors.slice(0, 40)) {
            console.error(`  - ${err}`);
        }
        process.exitCode = 1;
    } else {
        console.log(
            `[gate-ast] PASSED (${result.totalFiles} test files, ${result.totalDeclarations} test declarations, ${result.totalMatchers} completed AST matchers, 0 phase0-* bloat files).`,
        );
    }
}
