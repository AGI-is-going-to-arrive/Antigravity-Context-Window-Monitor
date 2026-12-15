#!/usr/bin/env node
// Static hygiene and source inventory only. Vitest owns runtime assertions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { filesUnder, platforms, root } from './gate-evidence.mjs';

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
                return /^to[A-Z]/.test(name) && name !== 'toString';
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
        const conditional = steps.includes('skipIf') || steps.includes('runIf');
        if (conditional && ts.isCallExpression(node.expression) && node.expression.arguments.length > 0) {
            const condArg = node.expression.arguments[0];
            const inferred = inferConditionPlatforms(condArg, steps.includes('skipIf'));
            if (inferred) {
                selected = selected.filter(p => inferred.includes(p));
            } else if (file === 'tests/integration/shell-launchers.integration.test.ts'
                && steps.includes('runIf') && ts.isIdentifier(condArg) && condArg.text === 'powerShell') {
                // POSIX runners can lack PowerShell. A complete Windows run must exercise it.
                selected = ['win32'];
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

    function visit(node) {
        if (ts.isCallExpression(node)) {
            const [base, ...steps] = chain(node.expression);
            const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
            if (base === 'expect' && (!steps.length || (steps.length === 1 && ['soft', 'poll'].includes(steps[0])))) {
                if (!hasCompletedMatcher(node)) {
                    errors.push(`${file}:${line}: expect without a completed matcher chain`);
                }
            }
            if (['it', 'test', 'describe', 'suite'].includes(base)) {
                if (steps.some(step => ['skip', 'todo', 'only', 'fails'].includes(step))) {
                    errors.push(`${file}:${line}: forbidden ${base}.${steps.join('.')}`);
                }
                const direct = steps.every(step => ['concurrent', 'sequential'].includes(step));
                if (['it', 'test'].includes(base) && (direct || ts.isCallExpression(node.expression)) && node.arguments.length >= 2) {
                    const label = node.arguments[0];
                    const parameterized = steps.includes('each') || steps.includes('for');
                    const table = parameterized && ts.isCallExpression(node.expression) && node.expression.arguments.length
                        ? unwrap(node.expression.arguments[0])
                        : null;
                    const { platforms: allowedPlatforms, conditional } = collectedOn(node, steps);
                    declarations.push({
                        line,
                        end: tree.getLineAndCharacterOfPosition(label.getStart(tree)).line + 1,
                        platforms: allowedPlatforms,
                        conditional,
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
    return { errors, declarations };
}

export function testInventory() {
    const entries = new Map();
    for (const file of filesUnder('tests').filter(name => /\.[cm]?[jt]sx?$/.test(name))) {
        const entry = inspectTests(readFileSync(join(root, file), 'utf8'), file);
        const runner = /^tests\/[^/]+\.test\.ts$/.test(file) ? 'unit'
            : /^tests\/integration\/.+\.integration\.test\.ts$/.test(file) ? 'integration' : null;
        if (runner && !entry.declarations.length) {
            entry.errors.push(`${file}: no test declarations`);
        } else if (!runner && /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file)) {
            entry.errors.push(`${file}: test file excluded by both Vitest projects`);
        }
        entries.set(file, { ...entry, runner });
    }
    return entries;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    assert.deepEqual(inspectTests('expect(1).toBe(1)').errors, []);
    assert.equal(inspectTests('expect(1)').errors.length, 1);
    assert.equal(inspectTests('it.skip("x", () => {})').errors.length, 1);
    const entries = [...testInventory().values()];
    const errors = entries.flatMap(entry => entry.errors);
    if (errors.length) {
        console.error(errors.join('\n'));
        process.exitCode = 1;
    } else {
        console.log(`[gate-ast] Checked ${entries.filter(entry => entry.runner).length} test files for static errors.`);
    }
}
