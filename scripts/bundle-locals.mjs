// Post-esbuild, strict CommonJS only. Reusing a small alphabet in nearby
// scopes helps DEFLATE match repeated expressions. No printing or rewriting
// expressions: only replace identifier tokens and verify every binding.
import ts from 'typescript';

const reserved = new Set(('arguments eval require module exports __filename __dirname undefined NaN Infinity '
    + 'break case catch class const continue debugger default delete do else enum export extends false finally '
    + 'for function if implements import in instanceof interface let new null package private protected public '
    + 'return static super switch this throw true try typeof var void while with yield async await of using').split(' '));

function isKey(id) {
    const p = id.parent;
    return (p.name === id && (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p)
        || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isGetAccessor(p)
        || ts.isSetAccessor(p) || ts.isMetaProperty(p)))
        || (ts.isBindingElement(p) && p.propertyName === id)
        || (ts.isLabeledStatement(p) && p.label === id) || ts.isBreakOrContinueStatement(p);
}

function infersName(value) {
    while (value && ts.isParenthesizedExpression(value)) { value = value.expression; }
    return value && (ts.isFunctionLike(value) || ts.isClassLike(value));
}

function isFixedUse(id) {
    let target = id;
    while (ts.isParenthesizedExpression(target.parent)) { target = target.parent; }
    const p = target.parent;
    return ts.isShorthandPropertyAssignment(p)
        || (ts.isBindingElement(p) && ts.isObjectBindingPattern(p.parent) && !p.propertyName)
        || (ts.isBinaryExpression(p) && p.left === target && infersName(p.right))
        || (p.name === id && infersName(p.initializer));
}

// Use an in-memory, single-file program. Never resolve modules or read ambient
// types, tsconfig, or the developer's filesystem when inspecting a bundle.
function checkerFor(source) {
    const file = source.fileName;
    const program = ts.createProgram([file], {
        allowJs: true, noResolve: true, noLib: true, noEmit: true, target: ts.ScriptTarget.Latest,
    }, {
        getSourceFile: name => name === file ? source : undefined,
        getCurrentDirectory: () => '', getDefaultLibFileName: () => '',
        getCanonicalFileName: name => name, getNewLine: () => '\n', useCaseSensitiveFileNames: () => true,
        fileExists: name => name === file, readFile: name => name === file ? source.text : undefined,
        writeFile() { throw new Error('Unexpected emit during host binding verification'); },
    });
    if (program.getSyntacticDiagnostics().length) { return; }
    return program.getTypeChecker();
}

// Check the raw host as well: property names such as toString can become
// table indices during packing. Inferred function/class names are always
// pinned, even when no explicit .name read exists in this compilation unit.
export function canCompactHost(source, checker) {
    // Definite source reads disable the pass entirely. Unresolved flows
    // are handled by pinning the possible callable sources below.
    function knownCallable(expr, seen = new Set()) {
        while (ts.isParenthesizedExpression(expr)) { expr = expr.expression; }
        if (infersName(expr)) { return true; }
        if (!ts.isIdentifier(expr) && !ts.isPropertyAccessExpression(expr)) { return false; }
        checker ??= checkerFor(source);
        if (!checker) { return true; }
        const declaration = checker.getSymbolAtLocation(expr)?.valueDeclaration;
        if (!declaration || seen.has(declaration)) { return false; }
        seen.add(declaration);
        return infersName(declaration) || (declaration.initializer && knownCallable(declaration.initializer, seen));
    }
    function inspect(node) {
        if (ts.isWithStatement(node) || ts.isClassStaticBlockDeclaration(node)
            || ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
            || (ts.isIdentifier(node) && (node.text === 'eval' || node.text === 'Function'))) { return true; }
        if ((ts.isPropertyAccessExpression(node) && node.name.text === 'toString')
            || (ts.isElementAccessExpression(node) && node.argumentExpression.text === 'toString')) {
            if (knownCallable(node.expression) || !ts.isCallExpression(node.parent)) { return true; }
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'String'
            && node.arguments.length && knownCallable(node.arguments[0])) { return true; }
        return ts.forEachChild(node, inspect);
    }
    return !inspect(source);
}

// Only compact inline callbacks to methods whose calls all resolve to the
// standard Array or ReadonlyArray declarations in this host's TS inputs.
// A single unknown receiver or non-library declaration rules out that name.
export function arrayConsumers(files) {
    if (!files.length) { return new Set(); }
    const program = ts.createProgram(files, {
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, strict: true,
        skipLibCheck: true, noEmit: true, esModuleInterop: true, lib: ['lib.es2022.d.ts'],
    });
    const checker = program.getTypeChecker();
    const methods = new Set([
        'map', 'filter', 'sort', 'find', 'some', 'every', 'flatMap', 'reduce', 'findIndex',
    ]);
    const seen = new Set();
    function typesOf(value) {
        const type = checker.getTypeAtLocation(value);
        return type.isUnion() ? type.types : [type];
    }
    function mayBeCallable(value) {
        return typesOf(value).some(t =>
            t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter)
            || t.getCallSignatures().length || t.getConstructSignatures().length);
    }
    function literalKey(expr) {
        if (ts.isStringLiteralLike(expr)) { return expr.text; }
        const type = checker.getTypeAtLocation(expr);
        return type.isStringLiteral() ? type.value : undefined;
    }
    function memberKey(expr) {
        if (ts.isPropertyAccessExpression(expr)) { return expr.name.text; }
        if (ts.isElementAccessExpression(expr)) { return literalKey(expr.argumentExpression); }
    }
    function excludeKeys(expr) {
        for (const type of typesOf(expr)) {
            if (type.isStringLiteral()) { methods.delete(type.value); }
        }
    }
    // An instance can keep its lib.d.ts signature after a property write.
    // Invalidate that method even when a later call resolves to Array.
    function checkMutation(call, key) {
        const [target, name] = call.arguments;
        const object = call.expression.expression;
        if (!name || !ts.isIdentifier(object)) { return; }
        const receiver = object.text;
        if (receiver !== 'Object' && receiver !== 'Reflect') { return; }
        if (key === 'defineProperty' || (receiver === 'Reflect' && key === 'set')) {
            excludeKeys(name);
        } else if (receiver === 'Object' && (key === 'assign' || key === 'defineProperties')) {
            if (!typesOf(target).some(t => checker.isArrayType(t) || checker.isTupleType(t))) { return; }
            // Covers shorthand, named source objects, spreads and descriptors.
            for (const source of call.arguments.slice(1)) {
                for (const type of typesOf(source)) {
                    for (const prop of checker.getPropertiesOfType(type)) { methods.delete(prop.getName()); }
                }
            }
        }
    }
    function visit(node) {
        if (!methods.size) { return; }
        // A local implementation, reassignment or unresolved call makes
        // the entire spelling ineligible, including any pooled aliases.
        if (ts.isMethodDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) {
            const key = ts.isComputedPropertyName(node.name) ? literalKey(node.name.expression) : node.name.text;
            if (methods.has(key) && (!node.initializer || mayBeCallable(node.initializer))) { methods.delete(key); }
        }
        if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
            && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
            const { left, right } = node;
            if (ts.isPropertyAccessExpression(left) && methods.has(left.name.text) && mayBeCallable(right)) {
                methods.delete(left.name.text);
            } else if (ts.isElementAccessExpression(left) && mayBeCallable(right)) {
                // Preserve the conservative spelling check as well as following constant keys.
                methods.delete(left.argumentExpression.text);
                excludeKeys(left.argumentExpression);
            }
        }
        if (ts.isCallExpression(node) && node.arguments.length) {
            const callee = node.expression;
            const key = memberKey(callee);
            if (key !== undefined) { checkMutation(node, key); }
            else if (ts.isElementAccessExpression(callee)
                && node.arguments.some(arg => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) {
                // An unresolved computed call can hide an override after folding.
                methods.clear();
            }
            if (methods.has(key)) {
                const decl = checker.getResolvedSignature(node)?.declaration;
                if (decl && decl.name?.text === key && program.isSourceFileDefaultLibrary(decl.getSourceFile())
                    && (decl.parent.name?.text === 'Array' || decl.parent.name?.text === 'ReadonlyArray')) {
                    seen.add(key);
                } else {
                    methods.delete(key);
                }
            }
        }
        ts.forEachChild(node, visit);
    }
    for (const file of files) {
        const unit = program.getSourceFile(file);
        if (!unit) { return new Set(); }
        visit(unit);
    }
    return new Set([...methods].filter(name => seen.has(name)));
}

// Treat a callable used as data as opaque, including references it closes
// over. This also covers flows through parameters, mutable aliases, arrays,
// destructuring and computed keys without trying to reconstruct their values.
function protectSources(source, checker, frames, ids, options) {
    const escaping = new Set();
    for (const { node, symbol } of ids) {
        const parent = node.parent;
        if (!symbol || (parent.name === node && (ts.isFunctionDeclaration(parent) || ts.isVariableDeclaration(parent)))) {
            continue;
        }
        if (!ts.isCallExpression(parent) || parent.expression !== node) { escaping.add(symbol); }
    }

    const consumers = options?.consumers ?? new Set();
    // Match the symbol bound to each proven method in the table's hot
    // destructuring declaration. Identifier text alone can be shadowed.
    const methodKeys = new Set();
    const header = source.statements[1];
    if (consumers.size && options.keys?.size && header && ts.isVariableStatement(header)) {
        for (const declaration of header.declarationList.declarations) {
            if (!ts.isArrayBindingPattern(declaration.name)) { continue; }
            if (declaration.name.elements.length !== options.keys.size
                || declaration.initializer?.text !== header.declarationList.declarations[0].name.text) { continue; }
            for (const method of consumers) {
                const index = options.keys.get(method);
                if (index === undefined) { continue; }
                const key = declaration.name.elements[index]?.name;
                const symbol = key && checker.getSymbolAtLocation(key);
                if (symbol) { methodKeys.add(symbol); }
            }
        }
    }
    function invoked(node) {
        // A named expression can hand out its own identity from inside.
        if (ts.isFunctionExpression(node) && node.name) { return false; }
        const call = node.parent;
        if (ts.isCallExpression(call)) {
            if (call.expression === node) { return true; }
            if (call.arguments[0] === node) {
                const callee = call.expression;
                if (ts.isPropertyAccessExpression(callee)) { return consumers.has(callee.name.text); }
                if (ts.isElementAccessExpression(callee) && ts.isIdentifier(callee.argumentExpression)) {
                    return methodKeys.has(checker.getSymbolAtLocation(callee.argumentExpression));
                }
            }
        }
        const owner = ts.isFunctionDeclaration(node) ? node : call;
        if (ts.isFunctionDeclaration(node) || (ts.isVariableDeclaration(owner) && owner.initializer === node)) {
            const symbol = owner.name && ts.isIdentifier(owner.name) && checker.getSymbolAtLocation(owner.name);
            return symbol?.declarations?.length === 1 && symbol.declarations[0] === owner && !escaping.has(symbol);
        }
        return false;
    }
    for (const frame of frames) {
        const node = frame.node;
        frame.opaque = frame.parent?.opaque || ts.isClassLike(node) || (ts.isFunctionLike(node) && !invoked(node));
    }
}

function analyze(text, limit, options) {
    const source = ts.createSourceFile('host.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const checker = checkerFor(source);
    if (!checker || (limit && !canCompactHost(source, checker))) { return; }
    const shape = [], ids = [], links = [], frames = [], edits = [];
    const positions = new Map();
    const bindings = new Map();
    function enter(parent, node) {
        const frame = { parent, node, locals: [], blocked: new Set() };
        frames.push(frame);
        return frame;
    }
    const root = enter(null, source);
    function walk(node, scope) {
        positions.set(node, shape.length);
        shape.push(node.kind);
        if (ts.isFunctionLike(node) || ts.isClassLike(node) || ts.isCatchClause(node)
            || ts.isBlock(node) || ts.isForStatement(node) || ts.isForInStatement(node)
            || ts.isForOfStatement(node) || ts.isCaseBlock(node)) {
            scope = enter(scope, node);
        }
        if (ts.isIdentifier(node) && (isKey(node) || ts.isShorthandPropertyAssignment(node.parent)
            || (ts.isBindingElement(node.parent) && ts.isObjectBindingPattern(node.parent.parent)
                && !node.parent.propertyName))) {
            shape.push(node.text);
        }
        if (ts.isIdentifier(node) && !isKey(node)) {
            const p = node.parent;
            const symbol = ts.isShorthandPropertyAssignment(p)
                ? checker.getShorthandAssignmentValueSymbol(p) : checker.getSymbolAtLocation(node);
            ids.push({ node, scope, symbol });
            if (scope !== root && node.end <= limit && p.name === node && symbol?.declarations?.length === 1
                && symbol.declarations[0] === p && !reserved.has(node.text) && !node.text.startsWith('__acm')
                && (ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p))) {
                let owner = p;
                while (ts.isBindingElement(owner)) { owner = owner.parent.parent; }
                // Never move var hoists, including the special catch/var case.
                if (ts.isVariableDeclaration(owner) && (!ts.isVariableDeclarationList(owner.parent)
                    || !(owner.parent.flags & ts.NodeFlags.BlockScoped))) { return; }
                const binding = { scope, name: node.text, out: node.text, fixed: false };
                bindings.set(symbol, binding);
                scope.locals.push(binding);
            }
        }
        ts.forEachChild(node, child => {
            // TS resolves computed names in the enclosing environment. Also
            // reserve their references in the method to avoid shadowing them.
            const outer = ts.isFunctionLike(node) && node.name === child && !ts.isComputedPropertyName(child);
            walk(child, outer ? scope.parent : scope);
        });
    }
    // Packed hosts always pin escaped functions. For unpacked inputs,
    // also recognize computed source reads when the key is unknown.
    function observesSource(node) {
        if (ts.isTemplateExpression(node) || (ts.isBinaryExpression(node)
            && node.operatorToken.kind === ts.SyntaxKind.PlusToken
            && (ts.isStringLiteralLike(node.left) || ts.isStringLiteralLike(node.right)))) { return true; }
        if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node))
            && ['String', 'toString', 'toLocaleString', 'toPrimitive'].includes(node.text)) { return true; }
        if (ts.isElementAccessExpression(node)) {
            const target = checker.getTypeAtLocation(node.expression);
            if (target.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown) || target.isUnion()
                || target.getCallSignatures().length || target.getConstructSignatures().length) { return true; }
        }
        return ts.forEachChild(node, observesSource);
    }
    walk(source, root);
    if (limit && (options || ts.forEachChild(source, observesSource))) {
        protectSources(source, checker, frames, ids, options);
    }
    const frequency = new Map();

    for (const { node, scope, symbol } of ids) {
        const declarations = symbol?.declarations;
        // Preorder positions are independent of identifier byte length.
        links.push(declarations?.length && declarations.every(d => positions.has(d))
            ? declarations.map(d => positions.get(d)).join(',') : ':' + node.text);
        if (!limit) { continue; }
        const binding = bindings.get(symbol);
        if (binding && (scope.opaque || isFixedUse(node))) { binding.fixed = true; }
        if (binding && /^[a-zA-Z$_]$/.test(node.text)) {
            frequency.set(node.text, (frequency.get(node.text) || 0) + 1);
        }
        // Propagate captures up to (but excluding) the defining scope.
        // Unresolved names and all non-candidates block their original spelling.
        const key = binding || node.text;
        for (let s = scope; s && s !== binding?.scope; s = s.parent) {
            if (s.blocked.has(key)) { break; }
            s.blocked.add(key);
        }
    }

    if (!limit) { return { shape, links }; }
    // A captured variable must not acquire the spelling of a pinned local
    // below it. Direct body declarations must also avoid parameter names.
    for (const { node, parent, locals, blocked } of frames) {
        for (const b of locals) {
            if (!b.fixed) { continue; }
            for (const ref of blocked) {
                if (typeof ref !== 'string') { ref.scope.blocked.add(b.name); }
            }
            if (ts.isBlock(node) && (ts.isFunctionLike(parent.node) || ts.isCatchClause(parent.node))) {
                parent.blocked.add(b.name);
            }
        }
    }
    // Follow esbuild's most common local letters, independent of the Base64 table.
    const first = [...new Set([...frequency.keys(), ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_'])]
        .sort((a, b) => (frequency.get(b) || 0) - (frequency.get(a) || 0));
    for (const scope of frames) {
        const taken = new Set();
        for (const key of scope.blocked) { taken.add(typeof key === 'string' ? key : key.out); }
        for (const b of scope.locals) { if (b.fixed) { taken.add(b.name); } }
        const parent = scope.parent;
        if (parent && ts.isBlock(scope.node) && (ts.isFunctionLike(parent.node) || ts.isCatchClause(parent.node))) {
            for (const b of parent.locals) { taken.add(b.out); }
            for (const key of parent.blocked) { taken.add(typeof key === 'string' ? key : key.out); }
        }
        let i = 0;
        for (const b of scope.locals) {
            if (b.fixed) { continue; }
            let name;
            do {
                let n = i++;
                name = first[n % first.length];
                n = Math.floor(n / first.length);
                if (n) { name += (n - 1).toString(36); }
            } while (reserved.has(name) || taken.has(name));
            b.out = name;
        }
    }
    for (const { node, symbol } of ids) {
        const binding = bindings.get(symbol);
        if (binding && binding.out !== node.text) {
            edits.push({ start: node.getStart(source), end: node.end, value: binding.out });
        }
    }
    // Include the outermost protected text ranges in the edit audit. This
    // catches an edit to any captured occurrence, not just its declaration.
    const ranges = frames.filter(frame => frame.opaque && !frame.parent?.opaque)
        .map(({ node }) => [node.getStart(source), node.end]);
    return { shape, links, edits, ranges };
}

export function compactHostLocals(core, suffix = '', options) {
    if (!core.startsWith('"use strict";')) { return core; }
    const before = analyze(core + suffix, core.length, options);
    if (!before?.edits.length) { return core; }
    const chunks = [], reverse = [];
    let offset = 0, shift = 0, range = 0;
    for (const { start, end, value } of before.edits) {
        while (range < before.ranges.length && before.ranges[range][1] <= start) { range++; }
        if (range < before.ranges.length && before.ranges[range][0] < end) {
            throw Error('Edit inside observable function source');
        }
        if (start < offset || end > core.length) { throw Error('Invalid host identifier span'); }
        chunks.push(core.slice(offset, start), value);
        reverse.push({ start: start + shift, end: start + shift + value.length, value: core.slice(start, end) });
        shift += value.length - (end - start);
        offset = end;
    }
    const result = chunks.join('') + core.slice(offset);
    const after = analyze(result + suffix, 0);
    if (!after || ['shape', 'links'].some(k => before[k].length !== after[k].length
        || before[k].some((v, i) => v !== after[k][i]))) {
        throw Error('Host binding verification failed');
    }
    offset = 0;
    const restored = [];
    for (const { start, end, value } of reverse) {
        restored.push(result.slice(offset, start), value);
        offset = end;
    }
    if (restored.join('') + result.slice(offset) !== core) { throw Error('Host identifier round-trip mismatch'); }
    return result;
}
