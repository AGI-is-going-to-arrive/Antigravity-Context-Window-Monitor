// Build-time word coding for the existing Brotli string pool. Preserve row
// order and NUL boundaries, including verbatim HTML and CSS at their indices.
import { createHash } from 'node:crypto';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

function compress(bytes) {
    return brotliCompressSync(bytes, {
        params: {
            [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
            [constants.BROTLI_PARAM_QUALITY]: 11,
            [constants.BROTLI_PARAM_LGWIN]: 24,
            [constants.BROTLI_PARAM_LGBLOCK]: 16,
        },
    });
}

function encode(rows, original, start, end, hanBudget) {
    // U+0001 is already used by template parts. Never prefix a verbatim row.
    if ((start === 0 && end !== 0) || /[\x02-\x04]/.test(original)) { return; }

    const words = new Map();
    const chars = new Map();
    const runs = [];
    const word = /[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g;
    const verbatim = i => i >= start && i < end;
    const filtered = rows.map((row, i) => {
        if (verbatim(i)) { return row; }
        for (const [key] of row.matchAll(word)) {
            if (key.length >= 3) { words.set(key, (words.get(key) || 0) + 1); }
        }
        return row.replace(/[\u4e00-\u9fff]+/g, run => {
            for (const char of run) { chars.set(char, (chars.get(char) || 0) + 1); }
            runs.push(run);
            return '\x02';
        });
    });
    // Most available code units below U+0800 cost just two UTF-8 bytes.
    const gain = ([key, count]) => (key.length - 2) * (count - 1);
    const popular = [...words].filter(([, count]) => count > 1)
        .sort((a, b) => gain(b) - gain(a)).slice(0, 1900 - hanBudget).map(([key]) => key).sort();
    const frequent = [...chars.keys()].sort((a, b) => chars.get(b) - chars.get(a)).slice(0, hanBudget).sort();
    // Index by code unit. Give common tokens unused single-byte controls
    // first. Skip NUL, the four separators, tab and LF. Reserve original
    // characters across all rows, including the verbatim HTML/CSS range.
    const tokens = popular.concat(frequent);
    if (!tokens.length) { return; }
    const reserved = new Set(original.match(/[\x05-\x08\x0b-\x1f\x80-\u1fff]/g));
    const dictionary = Array(128).fill('');
    const codes = new Map();
    const short = [];
    for (let n = 5; n < 32; n++) {
        if (n !== 9 && n !== 10 && !reserved.has(String.fromCharCode(n))) { short.push(n); }
    }
    const count = token => words.get(token) ?? chars.get(token);
    const common = tokens.slice().sort((a, b) => count(b) - count(a))
        .slice(0, short.length);
    for (const [i, token] of common.entries()) {
        codes.set(token, String.fromCharCode(short[i]));
        dictionary[short[i]] = token;
    }
    for (const token of tokens) {
        if (codes.has(token)) { continue; }
        while (reserved.has(String.fromCharCode(dictionary.length))) { dictionary.push(''); }
        if (dictionary.length > 0x1fff) { return; }
        codes.set(token, String.fromCharCode(dictionary.length));
        dictionary.push(token);
    }
    const substitute = key => codes.get(key) || key;
    const han = runs.join('\x04').replace(/[\u4e00-\u9fff]/g, substitute);
    const body = filtered.map((row, i) => verbatim(i) ? row : row.replace(word, substitute)).join('\0');
    return Buffer.from([dictionary.join(' '), han, body].join('\x03'));
}

// This exact function is checked below and emitted as ordinary JS before
// minification. Only data enters the compressed payload.
function decode(bytes, digest, hash) {
    if (hash('sha256').update(bytes).digest('hex') !== digest) {
        throw Error('Static table checksum mismatch');
    }
    const [header, han, body] = bytes.toString('utf8').split('\x03');
    const tokens = header.split(' ');
    const runs = han ? han.split('\x04') : [];
    let i = 0;
    const text = body.replace(/\x02/g, () => runs[i++]);
    if (i !== runs.length) { throw Error('Invalid static table'); }
    return text.replace(/[\x05-\x08\x0b-\x1f\x80-\u1fff]/g, c => tokens[c.charCodeAt(0)] || c).split('\0');
}

export function staticTableExpressions(rows, verbatimStart, verbatimEnd) {
    const original = rows.join('\0');
    const plain = compress(Buffer.from(original));
    // The mix of identifiers and prose varies across hosts. Pick the
    // smallest stream at build time. Each bundle still has one dictionary.
    let encoded, packed;
    for (const hanBudget of [256, 288, 352]) {
        const candidate = encode(rows, original, verbatimStart, verbatimEnd, hanBudget);
        if (!candidate) { continue; }
        const compressed = compress(candidate);
        if (!packed || compressed.length < packed.length) {
            encoded = candidate;
            packed = compressed;
        }
    }
    const input = data => 'require("node:zlib").brotliDecompressSync(Buffer.from("' + data.toString('base64') + '","base64")';
    const originalExpression = input(plain) + ').toString("utf8").split("\\0")';
    // Charge the complete unminified helper and its call overhead.
    if (!packed || packed.length + decode.toString().length + 256 >= plain.length) {
        return { originalExpression };
    }
    const digest = createHash('sha256').update(encoded).digest('hex');
    const bytes = brotliDecompressSync(packed, { maxOutputLength: encoded.length });
    const restored = decode(bytes, digest, createHash);
    const direct = bytes.toString().split('\0');
    if (restored.length !== rows.length || direct.length !== rows.length
        || rows.some((row, i) => row !== restored[i] || (i >= verbatimStart && i < verbatimEnd && direct[i] !== row))) {
        throw new Error('Static table round-trip mismatch');
    }
    const encodedExpression = '(' + decode.toString() + ')(' + input(packed) + ',{maxOutputLength:' + encoded.length
        + '}),"' + digest + '",require("node:crypto").createHash)';
    return { originalExpression, encodedExpression };
}
